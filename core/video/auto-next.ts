/**
 * 自动连播下一节。
 *
 * 触发：媒体 ended 事件（主）+ timeupdate 临近结尾（兜底，部分站点不派发 ended）
 * 找控件优先级：平台选择器 → 课程目录「当前项的下一个」→ 通用文本匹配
 * 安全阀：3s 内不重复点击；找不到时回调一次（由上层提示，避免刷屏）
 */
import type { VideoPlatformDef } from './types';

const NEXT_TEXT = /下一(节|章|讲|课|个|集|步)?|Next|继续学习/i;
const TRIGGER_COOLDOWN_MS = 3000;
const NEAR_END_SECONDS = 0.8;

/** 元素是否可点（隐藏/禁用/占位元素一律排除） */
export function isClickable(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;
  if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;

  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;

  // 有布局引擎时排除零尺寸元素；jsdom 无布局（全部为 0）时跳过此判断
  const rect = el.getBoundingClientRect?.();
  if (rect && rect.width === 0 && rect.height === 0) {
    const hasText = (el.textContent ?? '').trim().length > 0;
    const hasChildElement = el.children.length > 0;
    const view = el.ownerDocument.defaultView;
    const layoutAvailable = typeof view?.innerWidth === 'number' && view.innerWidth > 0;
    if (layoutAvailable && !hasText && !hasChildElement) return false;
  }
  return true;
}

/** 在容器内找可点的下一节控件 */
function findInScope(scope: ParentNode, selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    for (const el of scope.querySelectorAll(selector)) {
      if (isClickable(el)) return el;
    }
  }
  return null;
}

/** 课程目录：当前高亮项的下一个兄弟节点内的链接/按钮 */
function findInChapterList(scope: ParentNode, selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const items = [...scope.querySelectorAll(selector)];
    if (items.length === 0) continue;
    const activeIndex = items.findIndex(
      (item) =>
        item.classList.contains('on') ||
        item.classList.contains('active') ||
        item.classList.contains('current') ||
        item.getAttribute('aria-current') === 'true' ||
        item.getAttribute('aria-selected') === 'true',
    );
    if (activeIndex < 0 || activeIndex + 1 >= items.length) continue;
    const next = items[activeIndex + 1]!;
    const inner = next.querySelector('a, button, [role="button"]');
    const target = inner ?? next;
    if (isClickable(target)) return target;
  }
  return null;
}

/** 通用文本兜底 */
function findByText(scope: ParentNode): HTMLElement | null {
  const candidates = scope.querySelectorAll('a, button, [role="button"], [class*="next"], [class*="Next"]');
  for (const el of candidates) {
    if (!isClickable(el)) continue;
    const text = `${el.textContent ?? ''} ${el.getAttribute('title') ?? ''} ${el.getAttribute('aria-label') ?? ''}`;
    if (NEXT_TEXT.test(text)) return el;
  }
  return null;
}

/** 综合解析「下一节」控件 */
export function findNextControl(platform: VideoPlatformDef, root: ParentNode = document): HTMLElement | null {
  return (
    findInScope(root, platform.nextButton ?? []) ??
    findInChapterList(root, platform.chapterList ?? []) ??
    findByText(root)
  );
}

/** 是否已播完（ended 或距结尾不足阈值） */
export function isMediaEnded(media: HTMLMediaElement, threshold = NEAR_END_SECONDS): boolean {
  if (media.ended) return true;
  if (!Number.isFinite(media.duration) || media.duration <= 0) return false;
  return media.duration - media.currentTime <= threshold;
}

export interface AutoNextOptions {
  platform: VideoPlatformDef;
  /** 根节点（默认 document；可传播放器容器缩小范围） */
  root?: () => ParentNode;
  /** 成功点击下一节 */
  onTriggered?: (control: HTMLElement) => void;
  /** 已播完但找不到控件 */
  onNotFound?: () => void;
}

export interface AutoNextHandle {
  dispose(): void;
  /** 手动触发一次（调试/按钮） */
  trigger(media?: HTMLMediaElement | null): boolean;
}

export function installAutoNext(options: AutoNextOptions): AutoNextHandle {
  let lastTriggerAt = 0;
  let disposed = false;
  let lastNotFoundAt = 0;
  let lastTimeUpdateCheck = 0;

  const tryTrigger = (_media: HTMLMediaElement | null): boolean => {
    if (disposed) return false;
    const now = Date.now();
    if (now - lastTriggerAt < TRIGGER_COOLDOWN_MS) return false;

    const scope = options.root?.() ?? document;
    const control = findNextControl(options.platform, scope);
    if (!control) {
      // 5s 内只提示一次
      if (now - lastNotFoundAt > 5000) {
        lastNotFoundAt = now;
        options.onNotFound?.();
      }
      return false;
    }

    lastTriggerAt = now;
    control.click();
    options.onTriggered?.(control);
    return true;
  };

  // 媒体事件不冒泡，用捕获阶段在 document 上统一监听（覆盖 iframe 内文档的同源场景）
  const onEnded = (event: Event) => {
    const target = event.target;
    if (target instanceof HTMLMediaElement) tryTrigger(target);
  };

  const onTimeUpdate = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLMediaElement)) return;
    const now = Date.now();
    if (now - lastTimeUpdateCheck < 1000) return; // timeupdate 频繁，节流
    lastTimeUpdateCheck = now;
    if (target.paused) return;
    if (isMediaEnded(target)) tryTrigger(target);
  };

  document.addEventListener('ended', onEnded, true);
  document.addEventListener('timeupdate', onTimeUpdate, true);

  return {
    trigger: (media = null) => tryTrigger(media),
    dispose() {
      disposed = true;
      document.removeEventListener('ended', onEnded, true);
      document.removeEventListener('timeupdate', onTimeUpdate, true);
    },
  };
}
