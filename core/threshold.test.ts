import { describe, it, expect } from 'vitest';
import { toGrayscale, integralImage, adaptiveThreshold, medianFilter3 } from './threshold';

/** 朴素参考实现（与旧版扩展逻辑一致），仅用于对拍验证 */
function naiveAdaptiveThreshold(
  gray: Uint8Array,
  width: number,
  height: number,
  blockSize = 21,
  C = 10,
): Uint8Array {
  const binary = new Uint8Array(width * height);
  const half = blockSize >> 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let ky = -half; ky <= half; ky++) {
        for (let kx = -half; kx <= half; kx++) {
          const nx = x + kx;
          const ny = y + ky;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            sum += gray[ny * width + nx]!;
            count++;
          }
        }
      }
      binary[y * width + x] = gray[y * width + x]! > sum / count - C ? 255 : 0;
    }
  }
  return binary;
}

describe('toGrayscale', () => {
  it('纯白/纯黑', () => {
    const white = new Uint8ClampedArray([255, 255, 255, 255]);
    expect(toGrayscale(white, 1, 1)[0]).toBe(255);
    const black = new Uint8ClampedArray([0, 0, 0, 255]);
    expect(toGrayscale(black, 1, 1)[0]).toBe(0);
  });

  it('ITU-R BT.601 加权：R=100,G=150,B=200 ≈ 143', () => {
    const px = new Uint8ClampedArray([100, 150, 200, 255]);
    expect(toGrayscale(px, 1, 1)[0]).toBe(Math.floor(0.299 * 100 + 0.587 * 150 + 0.114 * 200));
  });
});

describe('integralImage', () => {
  it('与逐行累加结果一致', () => {
    // 2x3 灰度图
    // 1 2 3
    // 4 5 6
    const gray = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const integral = integralImage(gray, 3, 2);
    // integral[y][x]（1-based 累计）：行 1: 0,1,3,6；行 2: 0,5,12,21
    expect(integral[0 * 4 + 0]).toBe(0);
    expect(integral[1 * 4 + 1]).toBe(1);
    expect(integral[1 * 4 + 3]).toBe(6);
    expect(integral[2 * 4 + 3]).toBe(21);
  });
});

describe('adaptiveThreshold', () => {
  it('亮背景上的暗色文字：文字→0，背景→255（黑字白底）', () => {
    const width = 30;
    const height = 30;
    const gray = new Uint8Array(width * height).fill(240);
    // 中央画一个 5x5 的暗块（文字）
    for (let y = 12; y < 17; y++) {
      for (let x = 12; x < 17; x++) gray[y * width + x] = 20;
    }
    const binary = adaptiveThreshold(gray, width, height);
    expect(binary[0]).toBe(255); // 背景角
    expect(binary[14 * width + 14]).toBe(0); // 文字中心
  });

  it('与朴素参考实现对拍一致（含边界，60x40）', () => {
    const width = 60;
    const height = 40;
    // 伪随机灰度图（固定种子，结果可复现）
    const gray = new Uint8Array(width * height);
    let seed = 42;
    for (let i = 0; i < gray.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      gray[i] = seed % 256;
    }
    const expected = naiveAdaptiveThreshold(gray, width, height);
    const actual = adaptiveThreshold(gray, width, height);
    expect(Array.from(actual)).toEqual(Array.from(expected));
  });

  it('自定义 blockSize 与 C 生效', () => {
    const width = 10;
    const height = 10;
    const gray = new Uint8Array(width * height).fill(100);
    // C=200：threshold = 100 - 200 = -100，全部像素 100 > -100 → 全 255
    const aggressive = adaptiveThreshold(gray, width, height, 5, 200);
    expect(aggressive.every((v) => v === 255)).toBe(true);
    // C=-200：threshold = 100 + 200 = 300，全部像素低于阈值 → 全 0
    const strict = adaptiveThreshold(gray, width, height, 5, -200);
    expect(strict.every((v) => v === 0)).toBe(true);
  });
});

describe('medianFilter3', () => {
  it('去除孤立椒盐噪声点', () => {
    const width = 9;
    const height = 9;
    const gray = new Uint8Array(width * height).fill(255);
    gray[4 * width + 4] = 0; // 孤立黑点
    const filtered = medianFilter3(gray, width, height);
    expect(filtered[4 * width + 4]).toBe(255); // 被邻域中值替换
  });

  it('大面积区域保持不变', () => {
    const width = 9;
    const height = 9;
    const gray = new Uint8Array(width * height).fill(0);
    const filtered = medianFilter3(gray, width, height);
    expect(filtered[4 * width + 4]).toBe(0);
    // 边界像素不被处理（保持 0 填充语义）
    expect(filtered[0]).toBe(0);
  });
});
