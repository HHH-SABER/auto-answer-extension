/**
 * OCR 识别（题干/选项文本过短时兜底）。
 *
 * D3 架构（Chrome MV3）：
 *   1. 内容脚本仅负责 html2canvas 截图（需要页面 DOM，无法迁移）
 *   2. Tesseract 识别重活迁至 offscreen document（extension origin，不受页面 CSP 限制，不占页面主线程）
 *      链路：content → background（OCR_OFFSCREEN_REQUEST）→ offscreen（OFFSCREEN_OCR）→ 回传
 *   3. Firefox MV2 / offscreen 失败 → 回退页内识别（旧行为，worker/语言包走 CDN、受页面 CSP 制约）
 *
 * Tesseract worker 与语言数据默认从 CDN 拉取（jsdelivr / tessdata.projectnaptha.com），
 * offscreen 文档的 CSP 已放行这两个域（见 wxt.config.ts）。
 */
import html2canvas from 'html2canvas';
import { browser } from 'wxt/browser';
import { toGrayscale, adaptiveThreshold, medianFilter3 } from './threshold';

declare global {
  interface Window {
    Tesseract?: any;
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
  if (!window.Tesseract) {
    throw new Error('页内 OCR 引擎不可用（仅支持 offscreen OCR 的浏览器请忽略此路径）');
  }
  return window.Tesseract;
}

/**
 * 将元素截图为 JPEG dataURL（供视觉模型识别图片题）。
 * - JPEG（质量 0.85）比 PNG 小数倍，控制消息传递体积
 * - allowTaint 关闭避免画布污染导致 toDataURL 抛错；跨域图片失败时返回 null
 */
export async function captureElementImage(element: Element, scale = 2): Promise<string | null> {
  try {
    // html2canvas 随内容脚本打包（isolated world），不再动态插入页面脚本：
    // 那个方案在 isolated world 中读不到 window.html2canvas（夸克等浏览器直接报
    // "window.html2canvas is not a function"），且会被页面 CSP 拦截。
    const canvas = await html2canvas(element as HTMLElement, {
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

/**
 * OCR 截图（scale 3 抓更大容器以处理碎片化文本）。
 * 允许污染必须关闭：D3 后截图需要 toDataURL 传给 offscreen。
 */
async function captureOCRCanvas(element: Element): Promise<HTMLCanvasElement | null> {
  try {
    // 尝试捕获更大的容器以处理碎片化文本
    let targetElement = element;
    if (element.classList.contains('question-container')) {
      const parentContainer =
        element.closest('.question-main') ??
        element.closest('.yt-question') ??
        element.closest('.question-wrapper');
      if (parentContainer) targetElement = parentContainer;
    }

    return await html2canvas(targetElement as HTMLElement, {
      scale: 3,
      backgroundColor: '#ffffff',
      logging: false,
      useCORS: true,
      imageTimeout: 8000,
      removeContainer: true,
      allowTaint: false,
      ignoreElements: (el: Element) => {
        const htmlEl = el as HTMLElement;
        return (
          htmlEl.style.visibility === 'hidden' ||
          htmlEl.style.display === 'none' ||
          el.classList.contains('hide') ||
          el.classList.contains('hidden') ||
          el.classList.contains('overlay') ||
          el.classList.contains('auto-answer-toast') ||
          el.id === 'aa-panel-host'
        );
      },
    });
  } catch (error) {
    console.error('[ocr] OCR 截图失败:', error);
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

/** 在当前文档跑 Tesseract 识别（预处理 + 多 PSM 择优）；需已加载 tesseract.min.js。
 *  worker/core 本地打包（libs/tesseract/，走 extension origin 满足 script-src 'self'），
 *  语言包走 tessdata CDN（connect-src 数据拉取）；workerBlobURL 关闭以避免 blob: worker 被 CSP 拦截。 */
export async function runOcrOnCanvas(canvas: HTMLCanvasElement): Promise<string> {
  const Tesseract = await loadTesseract();
  const processedCanvas = preprocessImage(canvas);

  const tesseractOptions = {
    workerPath: browser.runtime.getURL('/libs/tesseract/worker.min.js'),
    corePath: browser.runtime.getURL('/libs/tesseract/tesseract-core.wasm.js'),
    langPath: 'https://tessdata.projectnaptha.com/4.0.0',
    workerBlobURL: false,
  };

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
        ...tesseractOptions,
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
}

/** dataURL → Canvas（offscreen 侧接收截图用） */
export async function dataUrlToCanvas(dataUrl: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d')!.drawImage(img, 0, 0);
      resolve(canvas);
    };
    img.onerror = () => reject(new Error('OCR 图片解码失败'));
    img.src = dataUrl;
  });
}

/**
 * 对元素做 OCR，返回识别文本（失败返回空字符串）。
 * D3：offscreen 优先（extension origin，不受页面 CSP 限制），失败/不支持回退页内识别。
 */
export async function recognizeTextWithOCR(element: Element): Promise<string> {
  const canvas = await captureOCRCanvas(element);
  if (!canvas) return '';

  // 1) offscreen 优先（Chrome MV3）
  try {
    const imageDataUrl = canvas.toDataURL('image/png');
    const response = (await browser.runtime.sendMessage({
      type: 'OCR_OFFSCREEN_REQUEST',
      imageDataUrl,
    })) as { success?: boolean; result?: { text?: string }; error?: string } | null;
    if (response?.success && typeof response.result?.text === 'string') {
      return response.result.text;
    }
    console.warn('[ocr] offscreen OCR 失败，回退页内识别:', response?.error ?? '无响应');
  } catch (err) {
    console.warn('[ocr] offscreen OCR 不可用，回退页内识别:', err);
  }

  // 2) 页内识别兜底（Firefox MV2 / offscreen 异常）
  return runOcrOnCanvas(canvas);
}
