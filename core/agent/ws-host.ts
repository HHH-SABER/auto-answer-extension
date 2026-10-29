/**
 * WebSocket 宿主桥（依赖注入）。
 *
 * MV3 的 Service Worker 不能常驻长连接，实际 socket 由 offscreen 文档持有。
 * background 是唯一能创建/回收 offscreen 的上下文，因此由它实现 WsHostBridge 并注入；
 * transport/ws.ts 只依赖本接口，测试时可注入假实现。
 */
import type { AgentEvent } from './protocol';

export interface WsHostBridge {
  connect(endpoint: string, token: string): Promise<void>;
  send(payload: unknown): Promise<void>;
  close(): Promise<void>;
  /** 订阅流式事件，返回取消订阅函数 */
  onEvent(listener: (reqId: string, event: AgentEvent) => void): () => void;
  /** 订阅连接状态变化（用于提前感知断线） */
  onStatus(listener: (state: 'open' | 'closed' | 'error', detail?: string) => void): () => void;
}

let host: WsHostBridge | null = null;

export function setWsHost(bridge: WsHostBridge | null): void {
  host = bridge;
}

export function getWsHost(): WsHostBridge | null {
  return host;
}
