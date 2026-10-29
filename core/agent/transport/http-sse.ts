/**
 * HTTP + SSE 传输（跑在 background Service Worker 里）。
 *
 * 端点约定：
 *   GET  {base}/v1/agent/health          → { ok, version }（JSON）
 *   POST {base}/v1/agent/answer          → text/event-stream（AgentEvent 流）
 *
 * 注意：
 * - SW 生命周期：单次请求 + 显式超时内完成，不需要保活；并发由 background 的请求锁串行化
 * - 超时用 AbortSignal 手动串联（不依赖 AbortSignal.any，兼容性更好）
 * - 流中断（reader error / 提前 EOF 且未收到 done）一律按 protocol 类错误处理
 */
import type { AgentAnswer, AgentEvent, AgentProbeResult, AgentRequest, AgentTransport } from '../protocol';
import { createSseParser } from '../sse';
import { AgentError, classifyError } from '../errors';

export interface HttpSseConfig {
  endpoint: string;
  token?: string;
  /** 单次答题超时（毫秒），默认 60s */
  timeoutMs?: number;
  /** 健康探测超时，默认 5s */
  probeTimeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_PROBE_TIMEOUT_MS = 5_000;

/** 归一化 base：去掉末尾斜杠与可能误填的 /v1 */
export function agentBaseUrl(endpoint: string): string {
  return endpoint
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/v1$/i, '');
}

/** 拼接 Agent 端点路径 */
export function agentUrl(endpoint: string, path: string): string {
  return `${agentBaseUrl(endpoint)}${path}`;
}

/** 组合外部取消信号与超时信号 */
function linkSignals(timeoutMs: number, external?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), timeoutMs);
  const onAbort = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) controller.abort(external.reason);
    else external.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener('abort', onAbort);
    },
  };
}

function authHeaders(token?: string): Record<string, string> {
  return token ? { authorization: `Bearer ${token}` } : {};
}

/** 网络类错误补上端点信息，避免只显示「Failed to fetch」 */
function withEndpointContext(error: AgentError, endpoint: string): AgentError {
  if (error.kind !== 'network') return error;
  return new AgentError({
    kind: 'network',
    message: `无法连接 ${agentBaseUrl(endpoint)}，请确认本地 Agent 服务已启动`,
    retryable: true,
  });
}

export function createHttpSseTransport(config: HttpSseConfig): AgentTransport {
  const timeoutMs = config.timeoutMs && config.timeoutMs > 0 ? config.timeoutMs : DEFAULT_TIMEOUT_MS;
  const probeTimeoutMs = config.probeTimeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;

  return {
    id: 'http-sse',
    supportsBatch: false,

    async probe(signal?: AbortSignal): Promise<AgentProbeResult> {
      const started = Date.now();
      const { signal: linked, cleanup } = linkSignals(probeTimeoutMs, signal);
      try {
        const res = await fetch(agentUrl(config.endpoint, '/v1/agent/health'), {
          method: 'GET',
          headers: { accept: 'application/json', ...authHeaders(config.token) },
          signal: linked,
        });
        const latencyMs = Date.now() - started;
        if (!res.ok) {
          return { ok: false, latencyMs, detail: classifyError({ status: res.status }).message };
        }
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; version?: string };
        return { ok: data.ok !== false, latencyMs, version: data.version };
      } catch (err) {
        return { ok: false, latencyMs: Date.now() - started, detail: classifyError(err).message };
      } finally {
        cleanup();
      }
    },

    async ask(
      req: AgentRequest,
      onEvent: (event: AgentEvent) => void,
      signal?: AbortSignal,
    ): Promise<AgentAnswer> {
      const { signal: linked, cleanup } = linkSignals(timeoutMs, signal);
      try {
        const res = await fetch(agentUrl(config.endpoint, '/v1/agent/answer'), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'text/event-stream',
            ...authHeaders(config.token),
          },
          body: JSON.stringify(req),
          signal: linked,
        });

        if (!res.ok) {
          throw new AgentError(classifyError({ status: res.status, message: `HTTP ${res.status}` }));
        }
        if (!res.body) {
          throw new AgentError(classifyError(new Error('SSE stream unavailable'), '响应流不可用'));
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = createSseParser();
        let answer: AgentAnswer | null = null;

        const handle = (events: AgentEvent[]) => {
          for (const event of events) {
            onEvent(event);
            if (event.type === 'done') {
              answer = { answer: event.answer, explanation: event.explanation, confidence: event.confidence };
            } else if (event.type === 'error') {
              throw new AgentError({ kind: event.code, message: event.message, retryable: event.retryable });
            }
          }
        };

        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            handle(parser.push(decoder.decode(value, { stream: true })));
          }
          handle(parser.push(decoder.decode()));
        } catch (err) {
          // 已分类错误原样抛出；读取中断（网络抖动）按 network 处理
          throw err instanceof AgentError ? err : new AgentError(classifyError(err));
        } finally {
          reader.cancel().catch(() => undefined);
        }

        if (!answer) {
          throw new AgentError({
            kind: 'protocol',
            message: '本地 Agent 未返回最终答案（流提前结束）',
            retryable: false,
          });
        }
        return answer;
      } catch (err) {
        const normalized = err instanceof AgentError ? err : new AgentError(classifyError(err));
        throw withEndpointContext(normalized, config.endpoint);
      } finally {
        cleanup();
      }
    },

    dispose(): void {
      // 无长连接可释放
    },
  };
}
