/**
 * D3：offscreen document——Tesseract OCR 识别执行体。
 *
 * 生命周期：background 按需创建（chrome.offscreen.createDocument，WORKERS 理由），
 * 空闲 90s 由 background 关闭。本文档只做一件事：接收 OFFSCREEN_OCR 消息，
 * 加载 Tesseract（extension origin + CDN worker/语言包），识别后回传文本。
 */
import { browser } from 'wxt/browser';
import { dataUrlToCanvas, runOcrOnCanvas } from '../../core/ocr';

export default defineUnlistedScript(() => {
  browser.runtime.onMessage.addListener((raw: unknown) => {
    const message = raw as { type?: string; imageDataUrl?: string } | null;
    if (message?.type !== 'OFFSCREEN_OCR') return undefined; // 非本上下文消息
    return handleOcr(message.imageDataUrl ?? '');
  });
  console.log('[offscreen] OCR 文档就绪');
});

async function handleOcr(imageDataUrl: string): Promise<{ success: boolean; result?: { text: string }; error?: string }> {
  try {
    if (!imageDataUrl) return { success: false, error: '缺少 OCR 图片' };
    const canvas = await dataUrlToCanvas(imageDataUrl);
    const text = await runOcrOnCanvas(canvas);
    return { success: true, result: { text } };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error('[offscreen] OCR 失败:', error);
    return { success: false, error };
  }
}
