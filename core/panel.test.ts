import { describe, it, expect } from 'vitest';
import { clampPosition } from './panel';

describe('clampPosition', () => {
  const vw = 1280;
  const vh = 800;

  it('视口内的坐标原样返回', () => {
    expect(clampPosition(100, 80, 340, 200, vw, vh)).toEqual([100, 80]);
  });

  it('拖出右/下边界 → 夹取到视口内', () => {
    expect(clampPosition(1500, 900, 340, 200, vw, vh)).toEqual([vw - 340, vh - 200]);
  });

  it('拖出左/上边界 → 夹取到 0', () => {
    expect(clampPosition(-50, -80, 340, 200, vw, vh)).toEqual([0, 0]);
  });

  it('面板宽于视口 → x 夹取到 0（maxX 不为负）', () => {
    expect(clampPosition(500, 100, 2000, 200, vw, vh)).toEqual([0, 100]);
  });
});
