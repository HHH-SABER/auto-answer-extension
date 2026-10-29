/**
 * D3：offscreen document——OCR 与本地 Agent WebSocket 长连接执行体。
 *
 * 生命周期：background 按需创建（chrome.offscreen.createDocument，WORKERS 理由），
 * 引用计数归零后由 background 关闭。
 * 职责：
 *   1. OFFSCREEN_OCR：加载 Tesseract 识别后回传文本
 *   2. AGENT_WS_*：持有本地 Agent 的 WebSocket 长连接（MV3 SW 无法常驻）
 */
import { browser } from 'wxt/browser';
import { dataUrlToCanvas, runOcrOnCanvas } from '../../core/ocr';
import * as ws from '../../core/agent/offscreen-ws';

export default defineUnlistedScript(() => {
  browser.runtime.onMessage.addListener((raw: unknown) => {
    const message = raw as { type?: string; imageDataUrl?: string; endpoint?: string; token?: string; payload?: unknown } | null;
    switch (message?.type) {
      case 'OFFSCREEN_OCR':
        return handleOcr(message.imageDataUrl ?? '');
      case 'AGENT_WS_CONNECT':
        return handleWsConnect(message.endpoint ?? '', message.token ?? '');
      case 'AGENT_WS_SEND':
        return handleWsSend(message.payload);
      case 'AGENT_WS_CLOSE':
        return handleWsClose();
      default:
        return undefined; // 非本上下文消息
    }
  });
  console.log('[offscreen] 文档就绪（OCR + Agent WebSocket）');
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

async function handleWsConnect(endpoint: string, token: string): Promise<{ success: boolean; result?: { connected: true }; error?: string }> {
  try {
    if (!endpoint) return { success: false, error: '缺少 Agent 端点' };
    await ws.connect(endpoint, token);
    return { success: true, result: { connected: true } };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function handleWsSend(payload: unknown): Promise<{ success: boolean; result?: true; error?: string }> {
  try {
    await ws.send(payload);
    return { success: true, result: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function handleWsClose(): Promise<{ success: boolean; result?: true; error?: string }> {
  try {
    await ws.close();
    return { success: true, result: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}
