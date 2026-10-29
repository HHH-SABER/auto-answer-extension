/**
 * 播放速率控制 + 反重置（speed fightback）。
 *
 * 借鉴 igrigorik/videospeed：站点（尤其 B 站/慕课网）在加载元数据、切章节、路由切换后
 * 会把 playbackRate 重置为 1×，因此不能只设一次，需要监听 ratechange 持续纠正。
 *
 * 边界：用户在站点自带倍速菜单里改速时（userActivation 活跃）必须让位，避免和用户抢。
 */
import type { VideoPlatformDef } from './types';

export const RATE_MIN = 0.1;
export const RATE_MAX = 16;
export const RATE_PRESETS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;

export function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(rate * 100) / 100));
}

/** 用户手势是否处于激活期（用于判断「这次改速是用户主动的」） */
export function isUserGestureActive(): boolean {
  try {
    return navigator.userActivation?.isActive === true;
  } catch {
    return false;
  }
}

/**
 * 收集页面内所有媒体元素（含 open shadow root）。
 * 说明：closed shadow root 无法访问，属平台硬限制。
 */
export function collectMedia(root: ParentNode = document, depth = 0): HTMLMediaElement[] {
  const out = new Set<HTMLMediaElement>();

  const walk = (node: ParentNode, level: number) => {
    node.querySelectorAll('video, audio').forEach((el) => out.add(el as HTMLMediaElement));
    if (level >= 3) return; // 防御：极深层嵌套（避免大页面扫描开销）
    node.querySelectorAll('*').forEach((el) => {
      const shadow = (el as HTMLElement).shadowRoot;
      if (shadow) walk(shadow as unknown as ParentNode, level + 1);
    });
  };

  walk(root, depth);
  return [...out];
}

/**
 * 是否为「可控制的播放器媒体」。
 * 排除以下媒体，避免在考试/文档页误挂视频控制条：
 * - srcObject（摄像头/WebRTC 监考预览流，没有可调速的播放进度）
 * - duration === Infinity（直播流，倍速控制无意义且常为监控/直播组件）
 * - 没有任何播放源（src / currentSrc / <source>）
 */
export function isPlayableMedia(el: HTMLMediaElement): boolean {
  if (el.srcObject) return false;
  if (el.duration === Infinity) return false;
  return !!(el.currentSrc || el.getAttribute('src') || el.querySelector('source[src]'));
}

/** 在播放器根节点范围内找主视频（多个时取时长最长/可见的那个） */
export function pickPrimaryMedia(platform: VideoPlatformDef, root: ParentNode = document): HTMLMediaElement | null {
  const scopes: ParentNode[] = [];
  for (const selector of platform.playerRoot ?? []) {
    root.querySelectorAll(selector).forEach((el) => scopes.push(el as ParentNode));
  }
  const candidates = (scopes.length > 0 ? scopes.flatMap((scope) => collectMedia(scope)) : collectMedia(root)).filter(
    isPlayableMedia,
  );
  if (candidates.length === 0) return null;

  const scored = candidates.map((el) => {
    let score = 0;
    if (Number.isFinite(el.duration)) score += el.duration;
    if (!el.paused) score += 1000;
    if (el.offsetWidth > 0 && el.offsetHeight > 0) score += 500;
    return { el, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.el ?? null;
}

export interface RateControllerOptions {
  /** 当前期望倍速（初始值） */
  initialRate: number;
  /** 用户在站点 UI 主动改速时回调（用于同步插件自身状态） */
  onUserRateChange?: (rate: number) => void;
}

export interface RateController {
  /** 立即对全部媒体施加当前倍速 */
  apply(): void;
  /** 修改期望倍速并立即施加 */
  setRate(rate: number): void;
  /** 当前期望倍速 */
  getRate(): number;
  /** 媒体元素数量（调试/测试用） */
  mediaCount(): number;
  dispose(): void;
}

export function createRateController(options: RateControllerOptions): RateController {
  let desired = clampRate(options.initialRate);
  const bound = new WeakMap<HTMLMediaElement, (event: Event) => void>();
  let observer: MutationObserver | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const applyTo = (el: HTMLMediaElement) => {
    // readyState 0 的元素设置可能被站点在 metadata 后覆盖，交由 ratechange 监听兜底
    if (Math.abs(el.playbackRate - desired) > 0.001) {
      try {
        el.playbackRate = desired;
        el.defaultPlaybackRate = desired;
      } catch {
        // 受保护媒体可能拒绝，忽略
      }
    }
    if (!bound.has(el)) {
      const handler = () => {
        const current = el.playbackRate;
        if (Math.abs(current - desired) < 0.01) return;
        if (isUserGestureActive()) {
          // 用户主动改速：采纳并同步状态，不抢
          desired = clampRate(current);
          options.onUserRateChange?.(desired);
          return;
        }
        try {
          el.playbackRate = desired;
        } catch {
          // 忽略
        }
      };
      bound.set(el, handler);
      el.addEventListener('ratechange', handler);
    }
  };

  const apply = () => {
    for (const el of collectMedia()) applyTo(el);
  };

  const rescan = () => {
    if (disposed) return;
    apply();
  };

  const startObserver = () => {
    if (observer || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(rescan, 300);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  };

  startObserver();
  apply();

  return {
    apply,
    setRate(rate: number) {
      desired = clampRate(rate);
      apply();
    },
    getRate: () => desired,
    mediaCount: () => collectMedia().length,
    dispose() {
      disposed = true;
      observer?.disconnect();
      observer = null;
      if (debounceTimer) clearTimeout(debounceTimer);
      for (const el of collectMedia()) {
        const handler = bound.get(el);
        if (handler) el.removeEventListener('ratechange', handler);
      }
    },
  };
}
