/**
 * 页面内视频控制条（独立 Shadow DOM 组件，不改动站点 DOM）。
 *
 * 设计参考 ARJUNVARMA2000/Video-Speed-Controller-extension 的「closed/独立 shadow 控制器」：
 * 站点样式与插件样式互不影响；吸附在视频右下角，可拖拽、可折叠。
 */
import type { OverlayState } from './types';
import { RATE_PRESETS } from './rate';

export interface OverlayPosition {
  right: number;
  bottom: number;
}

export interface VideoOverlayCallbacks {
  onRateChange(rate: number): void;
  onAutoNextChange(enabled: boolean): void;
  onKeepPlayingChange(enabled: boolean): void;
  onPip(): void;
  onPositionChange?(pos: OverlayPosition): void;
}

export interface VideoOverlay {
  update(state: Partial<OverlayState>): void;
  destroy(): void;
  readonly host: HTMLElement;
}

const HOST_ID = 'aa-video-host';

const OVERLAY_CSS = `
:host { all: initial; }
.wrap {
  position: fixed;
  z-index: 2147483000;
  font: 12px/1.4 -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #f5f5f5;
  user-select: none;
}
.bar {
  display: flex; align-items: center; gap: 6px;
  background: rgba(24, 24, 27, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 999px;
  padding: 4px 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
  backdrop-filter: blur(6px);
  cursor: grab;
}
.bar.dragging { cursor: grabbing; }
button {
  all: unset;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 6px;
  color: #f5f5f5;
  font-size: 12px;
  line-height: 18px;
}
button:hover { background: rgba(255, 255, 255, 0.14); }
button.active { background: rgba(59, 130, 246, 0.9); color: #fff; }
.rate { font-weight: 600; min-width: 38px; text-align: center; }
.divider { width: 1px; height: 14px; background: rgba(255, 255, 255, 0.16); }
.remaining { opacity: 0.72; font-variant-numeric: tabular-nums; }
select {
  all: unset;
  cursor: pointer;
  color: #f5f5f5;
  font-size: 12px;
  padding: 2px 4px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.08);
}
select option { color: #111; background: #fff; }
.collapsed .expanded-only { display: none; }
@media (prefers-color-scheme: light) {
  .bar { background: rgba(255, 255, 255, 0.96); color: #18181b; border-color: rgba(0, 0, 0, 0.08); }
  button { color: #18181b; }
  button:hover { background: rgba(0, 0, 0, 0.06); }
  .divider { background: rgba(0, 0, 0, 0.1); }
  select { color: #18181b; background: rgba(0, 0, 0, 0.05); }
}
`;

export function createVideoOverlay(
  callbacks: VideoOverlayCallbacks,
  initial: OverlayState,
  position: OverlayPosition = { right: 24, bottom: 96 },
): VideoOverlay {
  document.getElementById(HOST_ID)?.remove();

  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = OVERLAY_CSS;

  const wrap = document.createElement('div');
  wrap.className = `wrap${initial.expanded ? '' : ' collapsed'}`;
  Object.assign(wrap.style, { right: `${position.right}px`, bottom: `${position.bottom}px` });

  const bar = document.createElement('div');
  bar.className = 'bar';

  const collapseBtn = document.createElement('button');
  collapseBtn.className = 'rate';
  collapseBtn.title = '倍速 / 展开';

  const minusBtn = document.createElement('button');
  minusBtn.className = 'expanded-only';
  minusBtn.textContent = '−';

  const plusBtn = document.createElement('button');
  plusBtn.className = 'expanded-only';
  plusBtn.textContent = '+';

  const presetSelect = document.createElement('select');
  presetSelect.className = 'expanded-only';
  for (const preset of RATE_PRESETS) {
    const option = document.createElement('option');
    option.value = String(preset);
    option.textContent = `${preset}×`;
    presetSelect.appendChild(option);
  }

  const divider = document.createElement('div');
  divider.className = 'divider expanded-only';

  const autoNextBtn = document.createElement('button');
  autoNextBtn.className = 'expanded-only';
  autoNextBtn.textContent = '连播';
  autoNextBtn.title = '播完自动进入下一节';

  const keepPlayingBtn = document.createElement('button');
  keepPlayingBtn.className = 'expanded-only';
  keepPlayingBtn.textContent = '后台';
  keepPlayingBtn.title = '切到其他标签页不暂停';

  const pipBtn = document.createElement('button');
  pipBtn.className = 'expanded-only';
  pipBtn.textContent = '画中画';

  const remaining = document.createElement('span');
  remaining.className = 'remaining';

  bar.append(collapseBtn, minusBtn, plusBtn, presetSelect, divider, autoNextBtn, keepPlayingBtn, pipBtn, remaining);
  wrap.appendChild(bar);
  shadow.append(style, wrap);

  let state = { ...initial };

  const render = () => {
    collapseBtn.textContent = `${state.rate.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}×`;
    wrap.classList.toggle('collapsed', !state.expanded);
    autoNextBtn.classList.toggle('active', state.autoNext);
    keepPlayingBtn.classList.toggle('active', state.keepPlaying);
    remaining.textContent = state.remainingText;
    presetSelect.value = String(RATE_PRESETS.find((p) => Math.abs(p - state.rate) < 0.01) ?? '');
  };

  collapseBtn.addEventListener('click', () => {
    state = { ...state, expanded: !state.expanded };
    render();
  });
  const step = (delta: number) => callbacks.onRateChange(state.rate + delta * (state.step ?? 0.25));
  minusBtn.addEventListener('click', () => step(-1));
  plusBtn.addEventListener('click', () => step(1));
  presetSelect.addEventListener('change', () => callbacks.onRateChange(Number(presetSelect.value)));
  autoNextBtn.addEventListener('click', () => callbacks.onAutoNextChange(!state.autoNext));
  keepPlayingBtn.addEventListener('click', () => callbacks.onKeepPlayingChange(!state.keepPlaying));
  pipBtn.addEventListener('click', () => callbacks.onPip());

  // ---- 拖拽（pointer events，限制在视口内）----
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startRight = position.right;
  let startBottom = position.bottom;

  bar.addEventListener('pointerdown', (event) => {
    if ((event.target as HTMLElement).tagName === 'BUTTON' || (event.target as HTMLElement).tagName === 'SELECT') return;
    dragging = true;
    bar.classList.add('dragging');
    startX = event.clientX;
    startY = event.clientY;
    startRight = parseFloat(wrap.style.right || '0');
    startBottom = parseFloat(wrap.style.bottom || '0');
    bar.setPointerCapture(event.pointerId);
  });
  bar.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const right = Math.max(4, startRight - (event.clientX - startX));
    const bottom = Math.max(4, startBottom - (event.clientY - startY));
    wrap.style.right = `${right}px`;
    wrap.style.bottom = `${bottom}px`;
  });
  bar.addEventListener('pointerup', (event) => {
    if (!dragging) return;
    dragging = false;
    bar.classList.remove('dragging');
    bar.releasePointerCapture(event.pointerId);
    callbacks.onPositionChange?.({
      right: parseFloat(wrap.style.right || '0'),
      bottom: parseFloat(wrap.style.bottom || '0'),
    });
  });

  render();
  document.documentElement.appendChild(host);

  return {
    host,
    update(patch: Partial<OverlayState>) {
      state = { ...state, ...patch };
      render();
    },
    destroy() {
      host.remove();
    },
  };
}
