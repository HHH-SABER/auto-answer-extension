// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findNextControl, installAutoNext, isClickable, isMediaEnded } from './auto-next';
import type { VideoPlatformDef } from './types';

const platform: VideoPlatformDef = {
  id: 'test',
  label: '测试站',
  domains: ['example.com'],
  nextButton: ['.next-btn'],
  chapterList: ['.chapter li'],
  isSPA: true,
};

function mount(html: string): void {
  document.body.innerHTML = html;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('isClickable', () => {
  it('禁用/隐藏元素不可点', () => {
    mount('<button id="a" disabled>下一节</button><button id="b" hidden>下一节</button><button id="c">下一节</button>');
    expect(isClickable(document.getElementById('a'))).toBe(false);
    expect(isClickable(document.getElementById('b'))).toBe(false);
    expect(isClickable(document.getElementById('c'))).toBe(true);
  });

  it('非元素返回 false', () => {
    expect(isClickable(null)).toBe(false);
  });
});

describe('findNextControl', () => {
  it('优先命中平台选择器', () => {
    mount('<button class="next-btn">继续</button><button class="other">下一节</button>');
    expect(findNextControl(platform)?.className).toBe('next-btn');
  });

  it('目录当前项的下一个兄弟节点', () => {
    mount(`
      <ul class="chapter">
        <li class="on"><a href="#">第 1 节</a></li>
        <li><a href="#" id="target">第 2 节</a></li>
      </ul>
    `);
    expect(findNextControl(platform)?.id).toBe('target');
  });

  it('通用文本兜底', () => {
    mount('<a href="#" id="fallback">下一讲：函数极限</a>');
    expect(findNextControl({ ...platform, nextButton: [], chapterList: [] })?.id).toBe('fallback');
  });

  it('没有匹配返回 null', () => {
    mount('<button>返回首页</button>');
    expect(findNextControl({ ...platform, nextButton: [], chapterList: [] })).toBeNull();
  });
});

describe('isMediaEnded', () => {
  it('ended 直接为真', () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'ended', { value: true, configurable: true });
    expect(isMediaEnded(video)).toBe(true);
  });

  it('距结尾不足阈值视为结束', () => {
    const video = document.createElement('video');
    Object.defineProperty(video, 'duration', { value: 100, configurable: true });
    Object.defineProperty(video, 'ended', { value: false, configurable: true });
    video.currentTime = 99.5;
    expect(isMediaEnded(video)).toBe(true);
    video.currentTime = 80;
    expect(isMediaEnded(video)).toBe(false);
  });
});

describe('installAutoNext', () => {
  it('ended 事件触发点击', () => {
    mount('<button class="next-btn" id="next">下一节</button>');
    const onTriggered = vi.fn();
    const handle = installAutoNext({ platform, onTriggered });

    const video = document.createElement('video');
    document.body.appendChild(video);
    video.dispatchEvent(new Event('ended'));

    expect(onTriggered).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it('3 秒内不重复触发', () => {
    mount('<button class="next-btn" id="next">下一节</button>');
    const onTriggered = vi.fn();
    const handle = installAutoNext({ platform, onTriggered });

    const video = document.createElement('video');
    document.body.appendChild(video);
    video.dispatchEvent(new Event('ended'));
    video.dispatchEvent(new Event('ended'));

    expect(onTriggered).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it('找不到控件时回调一次（5s 内不重复）', () => {
    mount('<button>返回</button>');
    const onNotFound = vi.fn();
    const handle = installAutoNext({ platform, onNotFound });

    const video = document.createElement('video');
    document.body.appendChild(video);
    video.dispatchEvent(new Event('ended'));
    video.dispatchEvent(new Event('ended'));

    expect(onNotFound).toHaveBeenCalledTimes(1);
    handle.dispose();
  });

  it('dispose 后不再响应', () => {
    mount('<button class="next-btn" id="next">下一节</button>');
    const onTriggered = vi.fn();
    const handle = installAutoNext({ platform, onTriggered });
    handle.dispose();

    const video = document.createElement('video');
    document.body.appendChild(video);
    video.dispatchEvent(new Event('ended'));
    expect(onTriggered).not.toHaveBeenCalled();
  });
});
