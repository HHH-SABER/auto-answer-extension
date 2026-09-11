import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastController, type ToastHost, type ToastType } from './toast';

function makeHost() {
  const calls: Array<{ action: 'show' | 'hide'; message?: string; type?: ToastType }> = [];
  const host: ToastHost = {
    show: (message, type) => calls.push({ action: 'show', message, type }),
    hide: () => calls.push({ action: 'hide' }),
  };
  return { host, calls };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ToastController', () => {
  it('show 立即渲染，默认 1.5s 后自动隐藏', () => {
    const { host, calls } = makeHost();
    const toast = new ToastController(host);
    toast.show('识别中', 'info');

    expect(calls).toEqual([{ action: 'show', message: '识别中', type: 'info' }]);
    vi.advanceTimersByTime(1499);
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(calls).toEqual([
      { action: 'show', message: '识别中', type: 'info' },
      { action: 'hide' },
    ]);
  });

  it('error 类型默认显示 3s', () => {
    const { host, calls } = makeHost();
    const toast = new ToastController(host);
    toast.show('失败', 'error');

    vi.advanceTimersByTime(2999);
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(2);
  });

  it('连续 show 替换内容并重置计时器（单实例语义）', () => {
    const { host, calls } = makeHost();
    const toast = new ToastController(host);

    toast.show('第一条', 'info');
    vi.advanceTimersByTime(1000);
    toast.show('第二条', 'success');
    // 第一条的 1.5s 计时器已被重置，不应在此刻隐藏
    vi.advanceTimersByTime(500);
    expect(calls.filter((c) => c.action === 'hide')).toHaveLength(0);

    vi.advanceTimersByTime(1000);
    expect(calls.filter((c) => c.action === 'hide')).toHaveLength(1);
    expect(calls.filter((c) => c.action === 'show')).toHaveLength(2);
  });

  it('自定义时长生效', () => {
    const { host, calls } = makeHost();
    const toast = new ToastController(host);
    toast.show('停留 5s', 'info', 5000);
    vi.advanceTimersByTime(4999);
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(calls).toHaveLength(2);
  });

  it('dispose 立即隐藏且不再自动隐藏', () => {
    const { host, calls } = makeHost();
    const toast = new ToastController(host);
    toast.show('x', 'info');
    toast.dispose();
    expect(calls.filter((c) => c.action === 'hide')).toHaveLength(1);
    vi.advanceTimersByTime(10000);
    expect(calls.filter((c) => c.action === 'hide')).toHaveLength(1);
  });
});
