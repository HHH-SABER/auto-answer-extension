import { browser } from 'wxt/browser';
import type { ExtensionMessage, RpcResponseMap } from './types';

/**
 * 类型化消息总线。
 * - send: RPC 请求（等待响应）
 * - notify: 单向通知（自动吞掉"无接收方"错误）
 */

export async function send<K extends keyof RpcResponseMap>(
  message: Extract<ExtensionMessage, { type: K }>,
): Promise<RpcResponseMap[K]> {
  const response = await browser.runtime.sendMessage(message);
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
