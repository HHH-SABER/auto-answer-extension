/**
 * 视频控制编排：倍速（反重置）+ 页面内控制条 + 自动连播 + 后台保活挂载点。
 *
 * 由 content.ts 在页面初始化后调用一次；未启用或页面无媒体时静默跳过。
 */
import { browser } from 'wxt/browser';
import { getSettings } from '../settings';
import type { Settings } from '../types';
import { resolveVideoPlatform } from './platforms';
import {
  clampRate,
  createRateController,
  pickPrimaryMedia,
  type RateController,
} from './rate';
import { createVideoOverlay, type OverlayPosition, type VideoOverlay } from './overlay';
import { installAutoNext, type AutoNextHandle } from './auto-next';
import { applyResume, installResumeSaver, loadResume, resumeKey, type ResumeSaverHandle } from './resume';
import type { VideoControlConfig } from './types';

const SITE_RATES_KEY = 'videoSiteRates';
const OVERLAY_POS_KEY = 'videoOverlayPos';
const MOUNT_FLAG = '__aaVideoControlMounted';

export function toVideoConfig(settings: Settings): VideoControlConfig {
  return {
    enabled: settings.videoControlEnabled,
    defaultRate: settings.videoDefaultRate,
    rateStep: settings.videoRateStep,
    autoNext: settings.videoAutoNext,
    keepPlaying: settings.videoKeepPlaying,
    resumeAcrossPages: settings.videoResumeAcrossPages,
    showOverlay: settings.videoShowOverlay,
  };
}

/** 站点级倍速记忆（storage.sync，键为 hostname） */
export async function loadSiteRate(hostname: string): Promise<number | null> {
  try {
    const data = (await browser.storage.sync.get(SITE_RATES_KEY)) as Record<string, unknown>;
    const map = (data[SITE_RATES_KEY] ?? {}) as Record<string, unknown>;
    const value = map[hostname];
    return typeof value === 'number' ? clampRate(value) : null;
  } catch {
    return null;
  }
}

export async function saveSiteRate(hostname: string, rate: number): Promise<void> {
  try {
    const data = (await browser.storage.sync.get(SITE_RATES_KEY)) as Record<string, unknown>;
    const map = { ...((data[SITE_RATES_KEY] ?? {}) as Record<string, number>), [hostname]: clampRate(rate) };
    await browser.storage.sync.set({ [SITE_RATES_KEY]: map });
  } catch {
    // 存储失败不影响播放
  }
}

async function loadOverlayPosition(): Promise<OverlayPosition> {
  try {
    const data = (await browser.storage.sync.get(OVERLAY_POS_KEY)) as Record<string, unknown>;
    const raw = data[OVERLAY_POS_KEY] as Partial<OverlayPosition> | undefined;
    if (raw && typeof raw.right === 'number' && typeof raw.bottom === 'number') {
      return { right: raw.right, bottom: raw.bottom };
    }
  } catch {
    // 忽略
  }
  return { right: 24, bottom: 96 };
}

function formatRemaining(seconds: number, rate: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const effective = rate > 0 ? seconds / rate : seconds;
  const total = Math.round(effective);
  const mm = Math.floor(total / 60);
  const ss = String(total % 60).padStart(2, '0');
  return `-${mm}:${ss}`;
}

/**
 * 等待页面出现媒体元素（最多 timeoutMs）。
 * 原因：内容脚本按 allFrames 注入，纯文档页/广告 iframe 不应挂控制条；
 * 部分平台又是异步插入播放器，所以需要短暂等待而不是一次性判断。
 */
function waitForMedia(platform: ReturnType<typeof resolveVideoPlatform>, timeoutMs = 8000): Promise<HTMLMediaElement | null> {
  const existing = pickPrimaryMedia(platform);
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      const media = pickPrimaryMedia(platform);
      if (media) {
        cleanup();
        resolve(media);
      }
    });
    const timer = setTimeout(() => {
      cleanup();
      resolve(pickPrimaryMedia(platform));
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      observer.disconnect();
    };

    observer.observe(document.documentElement, { childList: true, subtree: true });
  });
}

export interface VideoControlHandle {
  destroy(): void;
  getRate(): number;
  setRate(rate: number): void;
}

export async function mountVideoControl(): Promise<VideoControlHandle | null> {
  const flags = window as unknown as Record<string, unknown>;
  if (flags[MOUNT_FLAG]) return null;

  const settings = await getSettings();
  if (!settings.videoControlEnabled) return null;
  flags[MOUNT_FLAG] = true;

  const platform = resolveVideoPlatform(location.hostname);

  // 内容脚本按 allFrames 注入：无可用播放器媒体的页面（纯文本页 / 广告 iframe /
  // 考试页监考摄像头流）不挂载任何视频控制，避免控制条误出现在答题页面。
  const primaryMedia = await waitForMedia(platform);
  if (!primaryMedia) {
    flags[MOUNT_FLAG] = false;
    return null;
  }

  const siteRate = await loadSiteRate(location.hostname);
  const initialRate = siteRate ?? clampRate(settings.videoDefaultRate);

  const controller: RateController = createRateController({
    initialRate,
    onUserRateChange: (rate) => {
      void saveSiteRate(location.hostname, rate);
      overlay?.update({ rate });
    },
  });

  let overlay: VideoOverlay | null = null;
  let autoNext: AutoNextHandle | null = null;
  let resumeSaver: ResumeSaverHandle | null = null;
  let remainingTimer: ReturnType<typeof setInterval> | undefined;

  const applyRate = (rate: number) => {
    const next = clampRate(rate);
    controller.setRate(next);
    void saveSiteRate(location.hostname, next);
    overlay?.update({ rate: next });
    updateKeepPlayingDataset(settings.videoKeepPlaying);
  };

  const updateRemaining = () => {
    if (!overlay) return;
    const media = pickPrimaryMedia(platform);
    const remaining = media && Number.isFinite(media.duration) ? media.duration - media.currentTime : NaN;
    overlay.update({ remainingText: formatRemaining(remaining, controller.getRate()) });
  };

  const openPip = () => {
    const media = pickPrimaryMedia(platform) as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }) | null;
    if (!media?.requestPictureInPicture) return;
    media.requestPictureInPicture().catch(() => undefined);
  };

  // 有可用播放器媒体才继续挂载控制条（primaryMedia 已在入口处校验）
  if (settings.videoShowOverlay) {
    const position = await loadOverlayPosition();
    overlay = createVideoOverlay(
      {
        onRateChange: (rate) => applyRate(rate),
        onAutoNextChange: (enabled) => {
          settings.videoAutoNext = enabled;
          overlay?.update({ autoNext: enabled });
          void browser.storage.sync.set({ videoAutoNext: enabled });
        },
        onKeepPlayingChange: (enabled) => {
          settings.videoKeepPlaying = enabled;
          updateKeepPlayingDataset(enabled);
          overlay?.update({ keepPlaying: enabled });
          void browser.storage.sync.set({ videoKeepPlaying: enabled });
        },
        onPip: openPip,
        onPositionChange: (pos) => {
          void browser.storage.sync.set({ [OVERLAY_POS_KEY]: pos }).catch(() => undefined);
        },
      },
      {
        rate: controller.getRate(),
        step: settings.videoRateStep,
        autoNext: settings.videoAutoNext,
        keepPlaying: settings.videoKeepPlaying,
        remainingText: '',
        expanded: true,
      },
      position,
    );
    remainingTimer = setInterval(updateRemaining, 1000);
  }

  updateKeepPlayingDataset(settings.videoKeepPlaying);

  // 自动连播：播完点「下一节」，找不到时仅记录（不弹窗打断学习）
  if (settings.videoAutoNext) {
    autoNext = installAutoNext({
      platform,
      onTriggered: () => console.info('[video] 已触发下一节'),
      onNotFound: () => console.info('[video] 视频已结束，但未找到「下一节」控件'),
    });
  }

  // 跨页面进度续播：先把上次进度接上，再周期保存
  if (settings.videoResumeAcrossPages && primaryMedia) {
    resumeSaver = installResumeSaver({
      getMedia: () => pickPrimaryMedia(platform),
      getRate: () => controller.getRate(),
    });
    const entry = await loadResume(resumeKey());
    if (entry) {
      if (primaryMedia.readyState >= 1) void applyResume(primaryMedia, entry);
      else
        primaryMedia.addEventListener('loadedmetadata', () => void applyResume(primaryMedia, entry), {
          once: true,
        });
    }
  }

  // 配置变化（options 页保存）→ 实时生效
  const onStorageChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== 'sync') return;
    if ('videoDefaultRate' in changes) {
      const value = changes.videoDefaultRate?.newValue;
      if (typeof value === 'number') {
        controller.setRate(clampRate(value));
        overlay?.update({ rate: controller.getRate() });
      }
    }
    if ('videoShowOverlay' in changes) {
      const value = changes.videoShowOverlay?.newValue;
      if (value === false) overlay?.destroy();
    }
    if ('videoKeepPlaying' in changes && typeof changes.videoKeepPlaying?.newValue === 'boolean') {
      updateKeepPlayingDataset(changes.videoKeepPlaying.newValue);
    }
  };
  browser.storage.onChanged.addListener(onStorageChanged);

  return {
    getRate: () => controller.getRate(),
    setRate: (rate) => applyRate(rate),
    destroy() {
      browser.storage.onChanged.removeListener(onStorageChanged);
      if (remainingTimer) clearInterval(remainingTimer);
      autoNext?.dispose();
      resumeSaver?.dispose();
      controller.dispose();
      overlay?.destroy();
      flags[MOUNT_FLAG] = false;
    },
  };
}

/**
 * 后台保活开关同步：MAIN world 脚本读取 dataset 决定是否打补丁。
 * 通过 dataset + 自定义事件双通道（MAIN world 无 chrome API）。
 */
export function updateKeepPlayingDataset(enabled: boolean): void {
  document.documentElement.dataset.aaKeepPlaying = enabled ? '1' : '0';
  window.dispatchEvent(new CustomEvent('aa:keep-playing-change', { detail: { enabled } }));
}
