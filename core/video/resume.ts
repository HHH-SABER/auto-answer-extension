/**
 * 跨页面进度续播。
 *
 * 现实约束：整页导航会销毁文档，媒体解码随之中止，任何扩展都无法让原 <video> 继续播放；
 * Picture-in-Picture 同样绑定原文档，导航后即关闭。因此这里采用「进度续播」：
 *   pagehide 前把 {urlKey, time, rate} 写入 storage.session → 新页面 loadedmetadata 后 seek + 恢复倍速。
 * SPA 路由切换（B 站换 P、慕课网切章节）不销毁文档，由 rate-controller / keep-alive 保证不中断。
 */
import { browser } from 'wxt/browser';

const KEY = 'videoResume';
/** 进度有效期：30 分钟内重新打开才续播 */
export const RESUME_TTL_MS = 30 * 60 * 1000;
/** 小于该进度不记录（避免刚打开就跳转时误续播到开头之后） */
export const RESUME_MIN_SECONDS = 5;

export interface ResumeEntry {
  /** 归一化后的页面标识（origin + pathname） */
  key: string;
  /** 播放位置（秒） */
  time: number;
  /** 播放速率 */
  rate: number;
  /** 写入时间戳 */
  ts: number;
}

type ResumeMap = Record<string, ResumeEntry>;

/** 归一化 URL：忽略 query 与 hash（课程章节常把参数放在 query 上） */
export function resumeKey(url: string = location.href): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url;
  }
}

function prune(map: ResumeMap, now = Date.now()): ResumeMap {
  const out: ResumeMap = {};
  for (const [key, entry] of Object.entries(map)) {
    if (entry && typeof entry.ts === 'number' && now - entry.ts <= RESUME_TTL_MS) out[key] = entry;
  }
  return out;
}

async function readMap(): Promise<ResumeMap> {
  try {
    const data = (await browser.storage.session.get(KEY)) as Record<string, unknown>;
    return (data[KEY] as ResumeMap) ?? {};
  } catch {
    return {};
  }
}

async function writeMap(map: ResumeMap): Promise<void> {
  try {
    await browser.storage.session.set({ [KEY]: map });
  } catch {
    // 存储失败不影响播放
  }
}

/** 保存进度（同一 key 覆盖） */
export async function saveResume(key: string, time: number, rate: number): Promise<void> {
  if (!Number.isFinite(time) || time < RESUME_MIN_SECONDS) return;
  const map = prune(await readMap());
  map[key] = { key, time, rate, ts: Date.now() };
  await writeMap(map);
}

/** 读取进度（过期返回 null） */
export async function loadResume(key: string): Promise<ResumeEntry | null> {
  const map = prune(await readMap());
  return map[key] ?? null;
}

export async function clearResume(key: string): Promise<void> {
  const map = prune(await readMap());
  delete map[key];
  await writeMap(map);
}

export type ResumeOutcome = 'applied' | 'blocked' | 'skipped';

/** 把进度应用到媒体元素；被自动播放策略拦截时返回 blocked，由 UI 提示用户点击 */
export async function applyResume(media: HTMLMediaElement, entry: ResumeEntry): Promise<ResumeOutcome> {
  if (!Number.isFinite(entry.time) || entry.time < RESUME_MIN_SECONDS) return 'skipped';
  try {
    if (Number.isFinite(media.duration) && entry.time >= media.duration - 1) return 'skipped';
    if (Math.abs(media.currentTime - entry.time) > 1) media.currentTime = entry.time;
    if (entry.rate > 0) media.playbackRate = entry.rate;
    await media.play();
    return 'applied';
  } catch {
    return 'blocked';
  }
}

export interface ResumeSaverOptions {
  getMedia: () => HTMLMediaElement | null;
  getRate: () => number;
  /** 保存间隔（毫秒），默认 5s */
  intervalMs?: number;
}

export interface ResumeSaverHandle {
  dispose(): void;
}

/** 周期保存 + 卸载前保存，保证页面被销毁后仍能续播 */
export function installResumeSaver(options: ResumeSaverOptions): ResumeSaverHandle {
  const intervalMs = options.intervalMs ?? 5000;
  let lastSaved = 0;
  let disposed = false;

  const persist = () => {
    if (disposed) return;
    const media = options.getMedia();
    if (!media || media.paused) return;
    void saveResume(resumeKey(), media.currentTime, options.getRate());
  };

  const timer = setInterval(() => {
    const now = Date.now();
    if (now - lastSaved < intervalMs) return;
    lastSaved = now;
    persist();
  }, intervalMs);

  // pagehide 比 beforeunload 更可靠（移动端/bfcache 场景也会触发）
  const onPageHide = () => persist();
  window.addEventListener('pagehide', onPageHide, { capture: true });

  return {
    dispose() {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener('pagehide', onPageHide, { capture: true });
    },
  };
}
