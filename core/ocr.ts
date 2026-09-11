/**
 * OCR 兜底识别（题目 DOM 文本过短时使用）。
 * 注意：Tesseract worker 与语言数据默认从 CDN 拉取，受目标站 CSP 限制时可能失败——
 * 该模块仅作为 DOM 提取失败后的兜底，P2 计划迁移到 offscreen document 并改用多模态模型。
 */
import { browser } from 'wxt/browser';

declare global {
  interface Window {
    Tesseract?: any;
    html2canvas?: (element: Element, options?: Record<string, unknown>) => Promise<HTMLCanvasElement>;
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`脚本加载失败: ${src}`));
    document.head.appendChild(script);
  });
}

async function loadTesseract(): Promise<any> {
  if (window.Tesseract) return window.Tesseract;
  await loadScript(browser.runtime.getURL('/libs/tesseract.min.js'));
  return window.Tesseract;
}

async function loadHtml2Canvas(): Promise<void> {
  if (window.html2canvas) return;
  await loadScript(browser.runtime.getURL('/libs/html2canvas.min.js'));
}

/** 图像预处理：灰度化 → 自适应二值化 → 中值滤波 → 锐化 */
export function preprocessImage(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext('2d')!;
  const width = canvas.width;
  const height = canvas.height;
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // 1. 灰度化
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    data[i] = gray;
    data[i + 1] = gray;
    data[i + 2] = gray;
  }

  // 2. 自适应阈值二值化
  const blockSize = 21;
  const C = 10;
  const binaryData = new Uint8ClampedArray(data.length);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      const half = Math.floor(blockSize / 2);
      for (let ky = -half; ky <= half; ky++) {
        for (let kx = -half; kx <= half; kx++) {
          const nx = x + kx;
          const ny = y + ky;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            const idx = (ny * width + nx) * 4;
            sum += data[idx];
            count++;
          }
        }
      }
      const threshold = sum / count - C;
      const idx = (y * width + x) * 4;
      const value = data[idx] > threshold ? 255 : 0;
      binaryData[idx] = value;
      binaryData[idx + 1] = value;
      binaryData[idx + 2] = value;
      binaryData[idx + 3] = data[idx + 3];
    }
  }

  // 3. 中值滤波 (3x3)
  const filteredData = new Uint8ClampedArray(binaryData.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const neighbors: number[] = [];
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const idx = ((y + ky) * width + (x + kx)) * 4;
          neighbors.push(binaryData[idx]);
        }
      }
      neighbors.sort((a, b) => a - b);
      const median = neighbors[Math.floor(neighbors.length / 2)];
      const idx = (y * width + x) * 4;
      filteredData[idx] = median;
      filteredData[idx + 1] = median;
      filteredData[idx + 2] = median;
      filteredData[idx + 3] = binaryData[idx + 3];
    }
  }

  // 4. 锐化
  const sharpenedData = new Uint8ClampedArray(filteredData.length);
  const kernel = [
    [-1, -1, -1],
    [-1, 9, -1],
    [-1, -1, -1],
  ];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      let sum = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const idx = ((y + ky) * width + (x + kx)) * 4;
          sum += filteredData[idx] * kernel[ky + 1][kx + 1];
        }
      }
      const idx = (y * width + x) * 4;
      const value = Math.max(0, Math.min(255, sum));
      sharpenedData[idx] = value;
      sharpenedData[idx + 1] = value;
      sharpenedData[idx + 2] = value;
      sharpenedData[idx + 3] = filteredData[idx + 3];
    }
  }

  const processedCanvas = document.createElement('canvas');
  processedCanvas.width = width;
  processedCanvas.height = height;
  const processedCtx = processedCanvas.getContext('2d')!;
  processedCtx.putImageData(new ImageData(sharpenedData, width, height), 0, 0);
  return processedCanvas;
}

/** 对元素截图并 OCR，返回识别文本（失败返回空字符串） */
export async function recognizeTextWithOCR(element: Element): Promise<string> {
  try {
    const Tesseract = await loadTesseract();
    await loadHtml2Canvas();

    // 尝试捕获更大的容器以处理碎片化文本
    let targetElement = element;
    if (element.classList.contains('question-container')) {
      const parentContainer =
        element.closest('.question-main') ??
        element.closest('.yt-question') ??
        element.closest('.question-wrapper');
      if (parentContainer) targetElement = parentContainer;
    }

    const canvas = await window.html2canvas!(targetElement, {
      scale: 3,
      backgroundColor: '#ffffff',
      logging: false,
      useCORS: true,
      imageTimeout: 8000,
      removeContainer: true,
      allowTaint: true,
      ignoreElements: (el: Element) => {
        const htmlEl = el as HTMLElement;
        return (
          htmlEl.style.visibility === 'hidden' ||
          htmlEl.style.display === 'none' ||
          el.classList.contains('hide') ||
          el.classList.contains('hidden') ||
          el.classList.contains('overlay')
        );
      },
    });

    const processedCanvas = preprocessImage(canvas);

    const pageSegModes = [
      Tesseract.PSM.SINGLE_BLOCK,
      Tesseract.PSM.SINGLE_COLUMN,
      Tesseract.PSM.SINGLE_LINE,
      Tesseract.PSM.AUTO_OSD,
    ];

    let bestText = '';
    let bestScore = 0;

    for (const psm of pageSegModes) {
      try {
        const result = await Tesseract.recognize(processedCanvas, 'chi_sim+eng', {
          tessedit_pageseg_mode: psm,
          oem: Tesseract.OEM.DEFAULT,
          timeout: 60000,
        });
        const textLength = result.data.text.trim().length;
        const avgConfidence = result.data.confidence;
        const qualityScore = textLength * avgConfidence;
        if (qualityScore > bestScore) {
          bestScore = qualityScore;
          bestText = result.data.text;
        }
        if (avgConfidence > 80 && textLength > 5) break;
      } catch {
        continue;
      }
    }

    return bestText;
  } catch (error) {
    console.error('[OCR] 识别失败:', error);
    return '';
  }
}
