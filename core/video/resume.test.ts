// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RESUME_MIN_SECONDS,
  RESUME_TTL_MS,
  applyResume,
  clearResume,
  installResumeSaver,
  loadResume,
  resumeKey,
  saveResume,
} from './resume';

const sessionStore = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  return {
    data,
    get: vi.fn(async (keys: string | string[]) => {
      const list = typeof keys === 'string' ? [keys] : keys;
      const out: Record<string, unknown> = {};
      for (const k of list) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    }),
    set: vi.fn(async (obj: Record<string, unknown>) => {
      Object.assign(data, structuredClone(obj));
    }),
  };
});

vi.mock('wxt/browser', () => ({ browser: { storage: { session: sessionStore } } }));

function fakeMedia(init: { currentTime?: number; duration?: number; paused?: boolean } = {}) {
  const media = {
    currentTime: init.currentTime ?? 0,
    duration: init.duration ?? 100,
    playbackRate: 1,
    paused: init.paused ?? true,
    play: vi.fn(async () => undefined),
  };
  return media as unknown as HTMLMediaElement & { play: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  for (const k of Object.keys(sessionStore.data)) delete sessionStore.data[k];
  sessionStore.get.mockClear();
  sessionStore.set.mockClear();
});

describe('resumeKey', () => {
  it('忽略 query 与 hash', () => {
    expect(resumeKey('https://www.imooc.com/learn/123?chapter=2#video')).toBe('https://www.imooc.com/learn/123');
  });

  it('非法 URL 原样返回', () => {
    expect(resumeKey('not-a-url')).toBe('not-a-url');
  });
});

describe('进度存取', () => {
  it('保存后可读回', async () => {
    await saveResume('https://a.com/course', 42, 1.5);
    const entry = await loadResume('https://a.com/course');
    expect(entry?.time).toBe(42);
    expect(entry?.rate).toBe(1.5);
  });

  it('小于最小进度不保存', async () => {
    await saveResume('https://a.com/course', RESUME_MIN_SECONDS - 1, 1);
    expect(await loadResume('https://a.com/course')).toBeNull();
  });

  it('过期条目被清理', async () => {
    await saveResume('https://a.com/course', 30, 1);
    const map = sessionStore.data.videoResume as Record<string, { ts: number }>;
    map['https://a.com/course']!.ts = Date.now() - RESUME_TTL_MS - 1;
    expect(await loadResume('https://a.com/course')).toBeNull();
  });

  it('clearResume 删除指定条目', async () => {
    await saveResume('https://a.com/1', 20, 1);
    await saveResume('https://a.com/2', 30, 1);
    await clearResume('https://a.com/1');
    expect(await loadResume('https://a.com/1')).toBeNull();
    expect(await loadResume('https://a.com/2')).not.toBeNull();
  });
});

describe('applyResume', () => {
  it('seek 到记录位置并恢复倍速', async () => {
    const media = fakeMedia();
    const outcome = await applyResume(media, { key: 'k', time: 42, rate: 1.75, ts: Date.now() });
    expect(outcome).toBe('applied');
    expect(media.currentTime).toBe(42);
    expect(media.playbackRate).toBe(1.75);
    expect(media.play).toHaveBeenCalled();
  });

  it('自动播放被拦截时返回 blocked', async () => {
    const media = fakeMedia();
    media.play.mockRejectedValueOnce(new Error('NotAllowedError'));
    expect(await applyResume(media, { key: 'k', time: 42, rate: 1, ts: Date.now() })).toBe('blocked');
  });

  it('进度超过时长视为无效', async () => {
    const media = fakeMedia({ duration: 30 });
    expect(await applyResume(media, { key: 'k', time: 40, rate: 1, ts: Date.now() })).toBe('skipped');
  });
});

describe('installResumeSaver', () => {
  it('pagehide 时保存当前进度', async () => {
    const media = fakeMedia({ currentTime: 55, paused: false });
    const saver = installResumeSaver({ getMedia: () => media, getRate: () => 2 });

    window.dispatchEvent(new Event('pagehide'));
    // pagehide 监听是同步触发、保存是异步的，等一个微任务
    await Promise.resolve();
    await Promise.resolve();

    const map = sessionStore.data.videoResume as Record<string, { time: number; rate: number }>;
    expect(Object.values(map)[0]?.time).toBe(55);
    expect(Object.values(map)[0]?.rate).toBe(2);
    saver.dispose();
  });

  it('暂停状态不保存', async () => {
    const media = fakeMedia({ currentTime: 55, paused: true });
    const saver = installResumeSaver({ getMedia: () => media, getRate: () => 1 });
    window.dispatchEvent(new Event('pagehide'));
    await Promise.resolve();
    expect(sessionStore.data.videoResume).toBeUndefined();
    saver.dispose();
  });
});
