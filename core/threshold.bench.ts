import { bench, describe } from 'vitest';
import { adaptiveThreshold } from './threshold';

/**
 * 性能基准：积分图自适应阈值 vs 朴素邻域统计（旧版实现）。
 * 运行：npm run bench
 */

const WIDTH = 512;
const HEIGHT = 512;

// 伪随机灰度图（固定种子，结果稳定）
const gray = new Uint8Array(WIDTH * HEIGHT);
let seed = 42;
for (let i = 0; i < gray.length; i++) {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  gray[i] = seed % 256;
}

/** 朴素参考实现（旧版逻辑，O(W×H×441)） */
function naiveThreshold(g: Uint8Array, w: number, h: number, blockSize = 21, C = 10): Uint8Array {
  const binary = new Uint8Array(w * h);
  const half = blockSize >> 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let count = 0;
      for (let ky = -half; ky <= half; ky++) {
        for (let kx = -half; kx <= half; kx++) {
          const nx = x + kx;
          const ny = y + ky;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            sum += g[ny * w + nx]!;
            count++;
          }
        }
      }
      binary[y * w + x] = g[y * w + x]! > sum / count - C ? 255 : 0;
    }
  }
  return binary;
}

describe('自适应阈值二值化 512x512', () => {
  bench('积分图（新版 O(W×H)）', () => {
    adaptiveThreshold(gray, WIDTH, HEIGHT, 21, 10);
  });

  bench('朴素邻域（旧版 O(W×H×441)）', () => {
    naiveThreshold(gray, WIDTH, HEIGHT, 21, 10);
  });
});
