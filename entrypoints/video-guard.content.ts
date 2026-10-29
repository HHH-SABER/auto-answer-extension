/**
 * 后台保活补丁（MAIN world）。
 *
 * 为什么必须是 MAIN world：站点的播放器脚本运行在页面主世界，只有同一世界的原型补丁
 * 才能影响它对 document.visibilityState / HTMLMediaElement.pause 的判断。
 *
 * 边界（重要）：
 * - 只在 documentElement.dataset.aaKeepPlaying === '1' 时生效
 * - 用户手势（navigator.userActivation.isActive）触发的暂停一律放行
 * - 已播完（ended）或元素已脱离 DOM 的暂停一律放行
 * - 浏览器原生的标签页节流无法绕过，但媒体解码不受影响，声音与画面继续
 */

export default defineContentScript({
  matches: [
    '*://*.yuketang.cn/*',
    '*://*.yuketang.com/*',
    '*://*.rainclassroom.cn/*',
    '*://*.rainclassroom.com/*',
    '*://*.xuetangx.com/*',
    '*://*.zhihuishu.com/*',
    '*://*.icourse163.org/*',
    '*://*.chaoxing.com/*',
    '*://*.imooc.com/*',
    '*://*.study.163.com/*',
    '*://*.bilibili.com/*',
  ],
  // 由 background 运行时注册（需要 world: 'MAIN'，Chrome 111+）
  registration: 'runtime',
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installKeepPlayingGuard();
  },
});

interface GuardState {
  enabled: boolean;
}

function isUserGestureActive(): boolean {
  try {
    return navigator.userActivation?.isActive === true;
  } catch {
    return false;
  }
}

function installKeepPlayingGuard(): void {
  const state: GuardState = {
    enabled: document.documentElement?.dataset?.aaKeepPlaying === '1',
  };

  // isolated 侧通过自定义事件同步开关（MAIN world 无 chrome API）
  window.addEventListener('aa:keep-playing-change', (event) => {
    const detail = (event as CustomEvent<{ enabled?: boolean }>).detail;
    state.enabled = detail?.enabled === true;
  });

  // ---------- 1. 可见性伪造 ----------
  const proto = Document.prototype as Document & {
    visibilityState: DocumentVisibilityState;
    hidden: boolean;
  };
  const originalVisibility = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
  const originalHidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
  const originalHasFocus = Document.prototype.hasFocus;

  try {
    if (originalVisibility?.get) {
      Object.defineProperty(Document.prototype, 'visibilityState', {
        configurable: true,
        get(this: Document) {
          return state.enabled ? 'visible' : originalVisibility.get!.call(this);
        },
      });
    }
    if (originalHidden?.get) {
      Object.defineProperty(Document.prototype, 'hidden', {
        configurable: true,
        get(this: Document) {
          return state.enabled ? false : originalHidden.get!.call(this);
        },
      });
    }
    Document.prototype.hasFocus = function hasFocus(this: Document) {
      return state.enabled ? true : originalHasFocus.call(this);
    };
  } catch (err) {
    console.warn('[video-guard] 可见性补丁失败:', err);
  }

  // ---------- 2. 拦截站点自动暂停 ----------
  const originalPause = HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.pause = function patchedPause(this: HTMLMediaElement) {
    if (!state.enabled) return originalPause.call(this);
    if (this.ended || !this.isConnected) return originalPause.call(this);
    if (isUserGestureActive()) return originalPause.call(this);
    // 站点脚本在后台/路由切换时自动暂停 → 拦截（保持播放）
    console.debug('[video-guard] 已拦截一次自动暂停');
    return undefined;
  };

  // ---------- 3. 吞掉站点注册的可见性/卸载监听 ----------
  const swallow = (event: Event) => {
    if (!state.enabled) return;
    event.stopImmediatePropagation();
  };
  document.addEventListener('visibilitychange', swallow, true);
  window.addEventListener('blur', swallow, true);
  window.addEventListener('pagehide', swallow, true);

  // 卸载时还原原型（页面销毁前尽量恢复，避免影响其他脚本）
  window.addEventListener('unload', () => {
    HTMLMediaElement.prototype.pause = originalPause;
    if (originalVisibility) Object.defineProperty(Document.prototype, 'visibilityState', originalVisibility);
    if (originalHidden) Object.defineProperty(Document.prototype, 'hidden', originalHidden);
    Document.prototype.hasFocus = originalHasFocus;
  });

  console.debug('[video-guard] MAIN world 保活补丁已就绪, enabled =', state.enabled);
}
