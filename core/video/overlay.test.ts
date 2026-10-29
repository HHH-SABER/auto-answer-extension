// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVideoOverlay } from './overlay';

function makeOverlay(overrides: Partial<Parameters<typeof createVideoOverlay>[1]> = {}) {
  const callbacks = {
    onRateChange: vi.fn(),
    onAutoNextChange: vi.fn(),
    onKeepPlayingChange: vi.fn(),
    onPip: vi.fn(),
    onPositionChange: vi.fn(),
  };
  const overlay = createVideoOverlay(callbacks, {
    rate: 1.5,
    autoNext: true,
    keepPlaying: true,
    remainingText: '-10:00',
    expanded: true,
    ...overrides,
  });
  const shadow = overlay.host.shadowRoot!;
  return { overlay, callbacks, shadow };
}

beforeEach(() => {
  document.documentElement.innerHTML = '<body></body>';
});

describe('视频控制条', () => {
  it('挂载到页面并展示当前倍速与剩余时长', () => {
    const { overlay, shadow } = makeOverlay();
    expect(document.getElementById('aa-video-host')).toBeTruthy();
    expect(shadow.querySelector('.rate')?.textContent).toBe('1.5×');
    expect(shadow.querySelector('.remaining')?.textContent).toBe('-10:00');
    overlay.destroy();
    expect(document.getElementById('aa-video-host')).toBeNull();
  });

  it('加减按钮按 0.25 步进回调', () => {
    const { overlay, callbacks, shadow } = makeOverlay();
    const buttons = [...shadow.querySelectorAll('button')];
    const minus = buttons.find((b) => b.textContent === '−')!;
    const plus = buttons.find((b) => b.textContent === '+')!;
    minus.click();
    expect(callbacks.onRateChange).toHaveBeenCalledWith(1.25);
    plus.click();
    expect(callbacks.onRateChange).toHaveBeenCalledWith(1.75);
    overlay.destroy();
  });

  it('预设下拉切换倍速', () => {
    const { overlay, callbacks, shadow } = makeOverlay();
    const select = shadow.querySelector('select')!;
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    expect(callbacks.onRateChange).toHaveBeenCalledWith(2);
    overlay.destroy();
  });

  it('连播/后台按钮切换状态并回调', () => {
    const { overlay, callbacks, shadow } = makeOverlay();
    const autoNext = [...shadow.querySelectorAll('button')].find((b) => b.textContent === '连播')!;
    const keep = [...shadow.querySelectorAll('button')].find((b) => b.textContent === '后台')!;
    autoNext.click();
    keep.click();
    expect(callbacks.onAutoNextChange).toHaveBeenCalledWith(false);
    expect(callbacks.onKeepPlayingChange).toHaveBeenCalledWith(false);
    overlay.destroy();
  });

  it('折叠按钮切换 expanded-only 区域', () => {
    const { overlay, shadow } = makeOverlay();
    const rateBtn = shadow.querySelector('.rate') as HTMLButtonElement;
    const wrap = shadow.querySelector('.wrap')!;
    expect(wrap.classList.contains('collapsed')).toBe(false);
    rateBtn.click();
    expect(wrap.classList.contains('collapsed')).toBe(true);
    overlay.destroy();
  });

  it('update 刷新状态（倍速/剩余/开关态）', () => {
    const { overlay, shadow } = makeOverlay();
    overlay.update({ rate: 2, remainingText: '-05:00', autoNext: false });
    expect(shadow.querySelector('.rate')?.textContent).toBe('2×');
    expect(shadow.querySelector('.remaining')?.textContent).toBe('-05:00');
    const autoNext = [...shadow.querySelectorAll('button')].find((b) => b.textContent === '连播')!;
    expect(autoNext.classList.contains('active')).toBe(false);
    overlay.destroy();
  });

  it('重复创建时复用单实例（不叠加）', () => {
    const first = makeOverlay();
    const second = makeOverlay();
    expect(document.querySelectorAll('#aa-video-host')).toHaveLength(1);
    first.overlay.destroy();
    second.overlay.destroy();
  });
});
