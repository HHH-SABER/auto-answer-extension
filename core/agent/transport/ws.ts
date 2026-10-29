/**
 * WebSocket 传输：连接由 offscreen 持有，background 经 WsHostBridge 收发。
 *
 * 协议（与 tools/local-agent-server.mjs 对齐）：
 *   发送 { type:'ask', reqId, question, options, imageDataUrl, locale, token }
 *   接收 { reqId, type:'stage'|'delta'|'done'|'error', ... }
 *   心跳 { type:'ping' } / { type:'pong' }（由 offscreen 侧维护）
 */
import type { AgentAnswer, AgentEvent, AgentProbeResult, AgentRequest, AgentTransport } from '../protocol';
import type { AgentConfig } from '../config';
import { AgentError, classifyError } from '../errors';
import { getWsHost } from '../ws-host';

export function createWsTransport(config: AgentConfig): AgentTransport {
  let connected = false;

  const requireHost = () => {
    const host = getWsHost();
    if (!host) {
      throw new AgentError({
        kind: 'config',
        message: 'WebSocket 传输仅在后台服务中可用',
        retryable: false,
      });
    }
    return host;
  };

  async function ensureConnected(): Promise<void> {
    if (connected) return;
    const host = requireHost();
    try {
      await host.connect(config.endpoint, config.token);
      connected = true;
    } catch (err) {
      const classified = err instanceof AgentError ? err : new AgentError(classifyError(err));
      throw classified;
    }
  }

  return {
    id: 'ws',
    supportsBatch: false,

    async probe(): Promise<AgentProbeResult> {
      const started = Date.now();
      try {
        await ensureConnected();
        return { ok: true, latencyMs: Date.now() - started };
      } catch (err) {
        connected = false;
        const classified = err instanceof AgentError ? err : new AgentError(classifyError(err));
        return { ok: false, latencyMs: Date.now() - started, detail: classified.message };
      }
    },

    async ask(
      req: AgentRequest,
      onEvent: (event: AgentEvent) => void,
      signal?: AbortSignal,
    ): Promise<AgentAnswer> {
      await ensureConnected();
      const host = requireHost();

      return new Promise<AgentAnswer>((resolve, reject) => {
        let settled = false;
        const cleanups: Array<() => void> = [];

        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          for (const cleanup of cleanups) cleanup();
          fn();
        };

        const unsubscribe = host.onEvent((reqId, event) => {
          if (reqId !== req.reqId) return;
          onEvent(event);
          if (event.type === 'done') {
            finish(() =>
              resolve({ answer: event.answer, explanation: event.explanation, confidence: event.confidence }),
            );
          } else if (event.type === 'error') {
            finish(() =>
              reject(new AgentError({ kind: event.code, message: event.message, retryable: event.retryable })),
            );
          }
        });
        cleanups.push(unsubscribe);

        // 连接断开：立即失败，由上层决定是否降级
        const unsubscribeStatus = host.onStatus((state, detail) => {
          if (state === 'closed' || state === 'error') {
            connected = false;
            finish(() =>
              reject(
                new AgentError({
                  kind: 'network',
                  message: detail ? `WebSocket 连接中断：${detail}` : 'WebSocket 连接中断',
                  retryable: true,
                }),
              ),
            );
          }
        });
        cleanups.push(unsubscribeStatus);

        const timer = setTimeout(() => {
          finish(() =>
            reject(new AgentError({ kind: 'timeout', message: '本地 Agent 响应超时', retryable: true })),
          );
          void host.send({ type: 'cancel', reqId: req.reqId }).catch(() => undefined);
        }, config.timeoutMs);
        cleanups.push(() => clearTimeout(timer));

        const onAbort = () => {
          void host.send({ type: 'cancel', reqId: req.reqId }).catch(() => undefined);
          finish(() => reject(new AgentError({ kind: 'aborted', message: '请求已取消', retryable: false })));
        };
        if (signal) {
          if (signal.aborted) onAbort();
          else {
            signal.addEventListener('abort', onAbort, { once: true });
            cleanups.push(() => signal.removeEventListener('abort', onAbort));
          }
        }

        void host
          .send({
            type: 'ask',
            reqId: req.reqId,
            question: req.question,
            options: req.options,
            imageDataUrl: req.imageDataUrl,
            locale: req.locale,
            token: config.token,
          })
          .catch((err) => {
            finish(() => reject(err instanceof AgentError ? err : new AgentError(classifyError(err))));
          });
      });
    },

    dispose(): void {
      const host = getWsHost();
      connected = false;
      void host?.close().catch(() => undefined);
    },
  };
}
