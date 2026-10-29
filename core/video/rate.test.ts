// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clampRate, collectMedia, createRateController, pickPrimaryMedia } from './rate';
import { GENERIC_VIDEO_PLATFORM, resolveVideoPlatform } from './platforms';

function addVideo(duration = 100): HTMLVideoElement {
  const video = document.createElement('video');
  video.setAttribute('src', 'https://example.com/video.mp4');
  Object.defineProperty(video, 'duration', { value: duration, configurable: true });
  document.body.appendChild(video);
  return video;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('clampRate', () => {
  it('限制在 0.1~16 并保留两位小数', () => {
    expect(clampRate(0)).toBe(0.1);
    expect(clampRate(99)).toBe(16);
    expect(clampRate(1.234)).toBe(1.23);
    expect(clampRate(Number.NaN)).toBe(1);
  });
});

describe('媒体收集', () => {
  it('收集 video 与 audio', () => {
    addVideo();
    const audio = document.createElement('audio');
    document.body.appendChild(audio);
    expect(collectMedia()).toHaveLength(2);
  });

  it('穿透 open shadow root', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.appendChild(document.createElement('video'));
    expect(collectMedia()).toHaveLength(1);
  });

  it('pickPrimaryMedia 优先未暂停且可见的元素', () => {
    const a = addVideo(10);
    const b = addVideo(20);
    Object.defineProperty(a, 'paused', { value: true, configurable: true });
    Object.defineProperty(b, 'paused', { value: false, configurable: true });
    expect(pickPrimaryMedia(GENERIC_VIDEO_PLATFORM)).toBe(b);
  });
});

describe('可播放媒体过滤（避免考试页监考流误挂控制条）', () => {
  it('srcObject 摄像头/WebRTC 流被排除', () => {
    const video = addVideo(10);
    Object.defineProperty(video, 'srcObject', { value: {}, configurable: true });
    expect(pickPrimaryMedia(GENERIC_VIDEO_PLATFORM)).toBeNull();
  });

  it('直播流（duration=Infinity）被排除', () => {
    addVideo(Infinity);
    expect(pickPrimaryMedia(GENERIC_VIDEO_PLATFORM)).toBeNull();
  });

  it('无播放源（无 src/currentSrc/source）被排除', () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'duration', { value: 10, configurable: true });
    document.body.appendChild(video);
    expect(pickPrimaryMedia(GENERIC_VIDEO_PLATFORM)).toBeNull();
  });

  it('<source> 子节点提供播放源时正常选中', () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'duration', { value: 10, configurable: true });
    const source = document.createElement('source');
    source.setAttribute('src', 'https://example.com/video.mp4');
    video.appendChild(source);
    document.body.appendChild(video);
    expect(pickPrimaryMedia(GENERIC_VIDEO_PLATFORM)).toBe(video);
  });
});

describe('速率控制器', () => {
  it('创建时立即施加初始倍速', () => {
    const video = addVideo();
    const controller = createRateController({ initialRate: 1.5 });
    expect(video.playbackRate).toBe(1.5);
    controller.dispose();
  });

  it('setRate 更新所有媒体', () => {
    const a = addVideo();
    const b = addVideo();
    const controller = createRateController({ initialRate: 1 });
    controller.setRate(2);
    expect(a.playbackRate).toBe(2);
    expect(b.playbackRate).toBe(2);
    controller.dispose();
  });

  it('反重置：站点把速率改回 1× 后自动纠正', () => {
    const video = addVideo();
    const controller = createRateController({ initialRate: 1.75 });
    video.playbackRate = 1;
    video.dispatchEvent(new Event('ratechange'));
    expect(video.playbackRate).toBe(1.75);
    controller.dispose();
  });

  it('用户手势期间改速被采纳，不与用户抢', () => {
    const video = addVideo();
    const onUserRateChange = vi.fn();
    const controller = createRateController({ initialRate: 1, onUserRateChange });

    Object.defineProperty(navigator, 'userActivation', {
      value: { isActive: true },
      configurable: true,
    });
    video.playbackRate = 2.5;
    video.dispatchEvent(new Event('ratechange'));

    expect(video.playbackRate).toBe(2.5);
    expect(onUserRateChange).toHaveBeenCalledWith(2.5);
    expect(controller.getRate()).toBe(2.5);

    // 清理：恢复无手势状态
    Object.defineProperty(navigator, 'userActivation', { value: { isActive: false }, configurable: true });
    controller.dispose();
  });

  it('dispose 后不再纠正速率', () => {
    const video = addVideo();
    const controller = createRateController({ initialRate: 1.5 });
    controller.dispose();
    video.playbackRate = 1;
    video.dispatchEvent(new Event('ratechange'));
    expect(video.playbackRate).toBe(1);
  });
});

describe('平台解析', () => {
  it('精确后缀匹配', () => {
    expect(resolveVideoPlatform('www.bilibili.com').id).toBe('bilibili');
    expect(resolveVideoPlatform('study.163.com').id).toBe('study163');
    expect(resolveVideoPlatform('imooc.com').id).toBe('imooc');
  });

  it('相似域不误判', () => {
    expect(resolveVideoPlatform('notbilibili.com').id).toBe('generic');
    expect(resolveVideoPlatform('bilibili.com.evil.com').id).toBe('generic');
  });
});
