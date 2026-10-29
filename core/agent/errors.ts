/**
 * 统一错误分类：云 API（AI SDK / fetch）与本地 Agent（HTTP / WS）共用。
 *
 * 采用「鸭子类型」判定，不 import @ai-sdk/provider，保证本模块可被 node 环境单测、
 * 也不会把 SDK 拖进非 background 的打包产物。
 */
import type { AgentErrorCode } from './protocol';

export interface ClassifiedError {
  kind: AgentErrorCode;
  /** 可直接展示给用户的中文文案 */
  message: string;
  /** 是否值得重试（网络抖动/5xx/429 为 true；配置错误与协议错误为 false） */
  retryable: boolean;
  /** HTTP 状态码（若有） */
  status?: number;
}

interface ErrorLike {
  name?: string;
  message?: string;
  statusCode?: number;
  status?: number;
  code?: string;
  cause?: unknown;
}

function asErrorLike(err: unknown): ErrorLike {
  if (err && typeof err === 'object') return err as ErrorLike;
  return { message: String(err) };
}

/** 从任意错误对象里尽量提取 HTTP 状态码 */
function pickStatus(err: ErrorLike): number | undefined {
  if (typeof err.statusCode === 'number') return err.statusCode;
  if (typeof err.status === 'number') return err.status;
  const cause = err.cause as ErrorLike | undefined;
  if (cause && typeof cause === 'object' && typeof cause.status === 'number') return cause.status;
  return undefined;
}

/** 按状态码归类 */
function classifyStatus(status: number): { kind: AgentErrorCode; retryable: boolean } {
  if (status === 401 || status === 403) return { kind: 'auth', retryable: false };
  if (status === 429) return { kind: 'rateLimit', retryable: true };
  if (status >= 500) return { kind: 'server', retryable: true };
  if (status >= 400) return { kind: 'protocol', retryable: false };
  return { kind: 'unknown', retryable: false };
}

/**
 * 分类错误。
 * @param err 原始错误
 * @param fallbackMessage 无 message 时的兜底文案
 */
export function classifyError(err: unknown, fallbackMessage = '请求失败'): ClassifiedError {
  const e = asErrorLike(err);
  const name = e.name ?? '';
  const rawMessage = typeof e.message === 'string' ? e.message : '';
  const message = rawMessage || fallbackMessage;

  // 主动取消（AbortController.abort / AbortSignal.timeout 在部分环境抛 TimeoutError）
  if (name === 'AbortError') {
    return { kind: 'aborted', message: '请求已取消', retryable: false };
  }
  if (name === 'TimeoutError') {
    return { kind: 'timeout', message: '请求超时，请检查本地 Agent 是否响应缓慢', retryable: true };
  }
  if (/aborted|abort/i.test(rawMessage) && /signal/i.test(rawMessage)) {
    return { kind: 'aborted', message: '请求已取消', retryable: false };
  }

  const status = pickStatus(e);
  if (status !== undefined) {
    const { kind, retryable } = classifyStatus(status);
    return { kind, message: statusMessage(status, message), retryable, status };
  }

  // 网络层：fetch 失败在浏览器里统一表现为 TypeError: Failed to fetch
  if (name === 'TypeError' && /fetch|network|load failed/i.test(rawMessage)) {
    return {
      kind: 'network',
      message: '无法连接服务，请检查地址与本地服务是否已启动',
      retryable: true,
    };
  }
  if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/i.test(rawMessage)) {
    return { kind: 'network', message: '连接被拒绝或域名不可达，请检查本地服务是否已启动', retryable: true };
  }

  // 协议层：JSON 解析失败 / 流中断 / 缺少必要字段
  if (/JSON|Unexpected token|SSE|stream|protocol/i.test(rawMessage) && /parse|unexpected|closed|中断/i.test(rawMessage)) {
    return { kind: 'protocol', message: `响应格式异常：${message}`, retryable: false };
  }

  // 配置缺失（本项目既有文案）
  if (/未配置|配置不完整|请先.*设置|请在设置中/.test(rawMessage)) {
    return { kind: 'config', message, retryable: false };
  }

  return { kind: 'unknown', message, retryable: false };
}

function statusMessage(status: number, raw: string): string {
  if (status === 401) return 'API 密钥无效或未授权（401）';
  if (status === 403) return '无权访问该服务（403），请检查密钥权限';
  if (status === 404) return '接口不存在（404），请检查端点地址';
  if (status === 429) return '请求过于频繁（429），请稍后重试';
  if (status >= 500) return `本地/上游服务异常（${status}）`;
  return raw;
}

/** 是否为「可降级到另一后端」的错误类型 */
export function isFallbackWorthy(classified: ClassifiedError): boolean {
  return classified.kind !== 'aborted' && classified.kind !== 'protocol';
}

/** 携带分类信息的错误（供传输层抛出，业务层直接读 kind 决策） */
export class AgentError extends Error {
  readonly kind: AgentErrorCode;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(classified: ClassifiedError) {
    super(classified.message);
    this.name = 'AgentError';
    this.kind = classified.kind;
    this.retryable = classified.retryable;
    this.status = classified.status;
  }

  static from(err: unknown, fallbackMessage?: string): AgentError {
    return err instanceof AgentError ? err : new AgentError(classifyError(err, fallbackMessage));
  }
}
