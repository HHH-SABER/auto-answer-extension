/**
 * offscreen 侧的 WebSocket 连接管理（仅运行在 offscreen 文档）。
 *
 * 为什么放这里：MV3 Service Worker 空闲 30s 即被回收，长连接必须由 offscreen 持有。
 * 职责：连接复用、心跳保活、断线退避重连、把 AgentEvent 推回 background。
 */
import { browser } from 'wxt/browser';
import type { AgentEvent } from './protocol';

const HEARTBEAT_MS = 20_000;
const CONNECT_TIMEOUT_MS = 5_000;
const MAX_RECONNECT = 3;
const RECONNECT_DELAYS = [1_000, 2_000, 5_000];

let socket: WebSocket | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let reconnectAttempts = 0;
let manualClose = false;
let currentEndpoint = '';
let currentToken = '';

/** http(s) 端点 → ws(s) 端点；已带 ws 协议则原样使用 */
export function toWsUrl(endpoint: string): string {
  const base = endpoint.trim().replace(/\/+$/, '');
  if (/^wss?:\/\//i.test(base)) {
    return /\/v1\/agent\/ws$/.test(base) ? base : `${base}/v1/agent/ws`;
  }
  const wsBase = base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  return `${wsBase}/v1/agent/ws`;
}

function pushStatus(state: 'open' | 'closed' | 'error', detail?: string): void {
  void browser.runtime.sendMessage({ type: 'AGENT_WS_STATUS', state, detail }).catch(() => undefined);
}

function pushEvent(reqId: string, event: AgentEvent): void {
  void browser.runtime.sendMessage({ type: 'AGENT_WS_EVENT', reqId, event }).catch(() => undefined);
}

function startHeartbeat(): void {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'ping' }));
    }
  }, HEARTBEAT_MS);
}

function stopHeartbeat(): void {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = undefined;
}

function scheduleReconnect(): void {
  if (manualClose || reconnectAttempts >= MAX_RECONNECT) return;
  const delay = RECONNECT_DELAYS[Math.min(reconnectAttempts, RECONNECT_DELAYS.length - 1)]!;
  reconnectAttempts++;
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    void connect(currentEndpoint, currentToken).catch((err) => {
      console.warn('[offscreen-ws] 重连失败:', err);
    });
  }, delay);
}

function handleMessage(raw: unknown): void {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(String(raw)) as Record<string, unknown>;
  } catch {
    return;
  }
  if (payload.type === 'pong') return;
  const reqId = typeof payload.reqId === 'string' ? payload.reqId : '';
  if (!reqId) return;
  // 去掉 reqId 后作为标准 AgentEvent 透传（事件本身不含 reqId）
  const { reqId: _ignored, ...event } = payload;
  pushEvent(reqId, event as unknown as AgentEvent);
}

export async function connect(endpoint: string, token = ''): Promise<void> {
  if (socket && socket.readyState === WebSocket.OPEN && endpoint === currentEndpoint) return;
  if (socket) {
    manualClose = true;
    socket.close();
    socket = null;
  }

  currentEndpoint = endpoint;
  currentToken = token;
  manualClose = false;
  reconnectAttempts = 0;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const ws = new WebSocket(toWsUrl(endpoint));
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        ws.close();
      } catch {
        // 忽略
      }
      reject(new Error('WebSocket 连接超时'));
    }, CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket = ws;
      startHeartbeat();
      pushStatus('open');
      resolve();
    };
    ws.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pushStatus('error', 'WebSocket 连接失败');
      reject(new Error('WebSocket 连接失败'));
    };
    ws.onclose = (event) => {
      clearTimeout(timer);
      if (socket === ws) socket = null;
      stopHeartbeat();
      pushStatus('closed', event.reason || undefined);
      if (!manualClose) scheduleReconnect();
      if (!settled) {
        settled = true;
        reject(new Error(event.reason || 'WebSocket 已关闭'));
      }
    };
    ws.onmessage = (event) => handleMessage(event.data);
  });
}

export async function send(payload: unknown): Promise<void> {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    throw new Error('WebSocket 未连接');
  }
  socket.send(JSON.stringify(payload));
}

export async function close(): Promise<void> {
  manualClose = true;
  clearTimeout(reconnectTimer);
  stopHeartbeat();
  socket?.close();
  socket = null;
}
