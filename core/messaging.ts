import { browser } from 'wxt/browser';
import type { ExtensionMessage, RpcResponseMap } from './types';

/**
 * 类型化消息总线。
 * - send: RPC 请求（等待响应），对「后台无响应」做一次重试与可读报错
 * - notify: 单向通知（自动吞掉"无接收方"错误）
 *
 * 背景：MV3 的 Service Worker 在冷启动/被回收的瞬间，消息可能得不到响应，
 * `runtime.sendMessage` 会解析成 undefined（而不是抛错）。若不拦截，
 * 上层会拿到 undefined 再去读 `.success`，抛出难以定位的 TypeError。
 */

/** 无响应时的重试间隔（仅冷启动兜底，正常路径零开销） */
const RPC_RETRY_DELAY_MS = 150;

export async function send<K extends keyof RpcResponseMap>(
  message: Extract<ExtensionMessage, { type: K }>,
): Promise<RpcResponseMap[K]> {
  let response: unknown = await browser.runtime.sendMessage(message);
  const messageType = (message as { type: string }).type;

  if (response === undefined) {
    console.warn('[messaging] 后台无响应，重试一次:', messageType);
    await new Promise((resolve) => setTimeout(resolve, RPC_RETRY_DELAY_MS));
    response = await browser.runtime.sendMessage(message);
  }

  if (response === undefined) {
    // 上下文已失效（扩展被重新加载/更新）：此时任何消息都拿不到响应，必须刷新页面
    if (!browser.runtime?.id) {
      throw new Error('扩展已更新或重新加载，请刷新当前页面（F5）后重试');
    }
    throw new Error(`后台服务未响应（${messageType}）。请在 chrome://extensions 重新加载扩展后刷新当前页面再试`);
  }

  return response as RpcResponseMap[K];
}

export function notify(message: ExtensionMessage): void {
  browser.runtime.sendMessage(message).catch((err: Error) => {
    // popup 未打开时属于正常情况，静默忽略
    if (!err.message?.includes('Could not establish connection')) {
      console.warn('[messaging] notify failed:', err);
    }
  });
}

/** background → 所有标签页的内容脚本广播 */
export async function broadcastToTabs(message: ExtensionMessage): Promise<void> {
  const tabs = await browser.tabs.query({});
  await Promise.all(
    tabs
      .filter((t) => typeof t.id === 'number')
      .map((t) =>
        browser.tabs.sendMessage(t.id!, message).catch((err: Error) => {
          if (!err.message?.includes('Could not establish connection')) {
            console.warn('[messaging] broadcast to tab failed:', err);
          }
        }),
      ),
  );
}
