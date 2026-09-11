/**
 * 图像二值化纯函数（无 DOM 依赖，可单测/基准测试）。
 *
 * 性能说明：自适应阈值二值化采用积分图（integral image）实现。
 * 旧版对每个像素遍历 blockSize² 邻域求均值（O(W×H×441)，scale:3 截图时可达数十秒）；
 * 积分图版本建表 O(W×H) 后每像素仅 4 次查表（O(W×H)），数量级提升。
 */

/** 从 RGBA 数据提取灰度数组（ITU-R BT.601 加权，与旧版一致） */
export function toGrayscale(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; p < gray.length; i += 4, p++) {
    // 循环不变量保证 i/i+1/i+2 均在界内（noUncheckedIndexedAccess 下需断言）
    gray[p] = (0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!) | 0;
  }
  return gray;
}

/** 构建 (W+1)×(H+1) 积分图：integral[y][x] = gray[0..y-1, 0..x-1] 之和 */
export function integralImage(gray: Uint8Array, width: number, height: number): Float64Array {
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const srcRow = y * width;
    const dstRow = (y + 1) * (width + 1);
    const prevRow = y * (width + 1);
    for (let x = 0; x < width; x++) {
      rowSum += gray[srcRow + x]!;
      integral[dstRow + x + 1] = integral[prevRow + x + 1]! + rowSum;
    }
  }
  return integral;
}

/**
 * Bradley/Wellner 自适应阈值二值化（积分图实现）。
 * 像素值 > (局部均值 - C) → 255（前景白/文字），否则 0（背景黑）。
 * 与旧版语义一致：blockSize=21（半径10），C=10。
 */
export function adaptiveThreshold(
  gray: Uint8Array,
  width: number,
  height: number,
  blockSize = 21,
  C = 10,
): Uint8Array {
  const binary = new Uint8Array(width * height);
  const integral = integralImage(gray, width, height);
  const half = blockSize >> 1;

  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - half);
    const y2 = Math.min(height - 1, y + half);
    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - half);
      const x2 = Math.min(width - 1, x + half);

      // 窗口 [x1..x2]×[y1..y2] 的和（积分图 O(1) 查询）
      const area =
        (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[(y2 + 1) * (width + 1) + (x2 + 1)]! -
        integral[y1 * (width + 1) + (x2 + 1)]! -
        integral[(y2 + 1) * (width + 1) + x1]! +
        integral[y1 * (width + 1) + x1]!;

      const threshold = sum / area - C;
      binary[y * width + x] = gray[y * width + x]! > threshold ? 255 : 0;
    }
  }
  return binary;
}

/** 3×3 中值滤波（去椒盐噪声） */
export function medianFilter3(
  gray: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const out = new Uint8Array(width * height);
  const window = new Uint8Array(9);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      let k = 0;
      for (let ky = -1; ky <= 1; ky++) {
        const row = (y + ky) * width + x;
        window[k++] = gray[row - 1]!;
        window[k++] = gray[row]!;
        window[k++] = gray[row + 1]!;
      }
      window.sort();
      out[y * width + x] = window[4]!;
    }
  }
  return out;
}
