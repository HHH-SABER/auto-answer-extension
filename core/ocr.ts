/**
 * OCR 兜底识别（题目 DOM 文本过短时使用）。
 * 注意：Tesseract worker 与语言数据默认从 CDN 拉取，受目标站 CSP 限制时可能失败——
 * 该模块仅作为 DOM 提取失败后的兜底，P2 计划迁移到 offscreen document 并改用多模态模型。
 */
import { browser } from 'wxt/browser';
import { toGrayscale, adaptiveThreshold, medianFilter3 } from './threshold';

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

/**
 * 将元素截图为 JPEG dataURL（供视觉模型识别图片题）。
 * - JPEG（质量 0.85）比 PNG 小数倍，控制消息传递体积
 * - allowTaint 关闭避免画布污染导致 toDataURL 抛错；跨域图片失败时返回 null
 */
export async function captureElementImage(element: Element, scale = 2): Promise<string | null> {
  try {
    await loadHtml2Canvas();
    const canvas = await window.html2canvas!(element, {
      scale,
      backgroundColor: '#ffffff',
      logging: false,
      useCORS: true,
      allowTaint: false,
      imageTimeout: 8000,
      removeContainer: true,
      ignoreElements: (el: Element) => {
        const htmlEl = el as HTMLElement;
        return (
          htmlEl.style.visibility === 'hidden' ||
          htmlEl.style.display === 'none' ||
          el.classList.contains('auto-answer-toast') ||
          el.classList.contains('auto-answer-explanation-container')
        );
      },
    });
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch (error) {
    console.error('[ocr] 元素截图失败:', error);
    return null;
  }
}

/** 图像预处理：灰度化 → 积分图自适应二值化 → 中值滤波（纯函数见 core/threshold.ts） */
export function preprocessImage(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext('2d')!;
  const width = canvas.width;
  const height = canvas.height;
  const rgba = ctx.getImageData(0, 0, width, height).data;

  const gray = toGrayscale(rgba, width, height);
  const binary = adaptiveThreshold(gray, width, height, 21, 10);
  const filtered = medianFilter3(binary, width, height);
  // 注：旧版的"锐化"步骤作用在 0/255 二值图上无实际效果，已移除

  const output = ctx.createImageData(width, height);
  const d = output.data;
  for (let p = 0, i = 0; p < filtered.length; p++, i += 4) {
    const v = filtered[p]!;
    d[i] = v; // R
    d[i + 1] = v; // G
    d[i + 2] = v; // B
    d[i + 3] = 255; // A
  }
  ctx.putImageData(output, 0, 0);
  return canvas;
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
