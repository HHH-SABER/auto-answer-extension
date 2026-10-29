/**
 * 本地 Agent 接入协议（与 OpenAI chat/completions 无关）。
 *
 * 设计目标：
 * - 承载「多步进度 / 增量文本 / 最终答案 / 错误分类」四类事件
 * - 通过 AgentTransport 契约解耦具体传输（HTTP+SSE / WebSocket / 未来的 DSH 适配器）
 * - 与现有 AnswerResult 契约对齐，UI 层无感知
 */

/** 错误分类（云 API 与本地 Agent 共用，驱动降级决策与文案） */
export type AgentErrorCode =
  | 'config' // 未配置 / 配置不完整
  | 'auth' // 401 / 403
  | 'rateLimit' // 429
  | 'network' // DNS / 连接拒绝 / CORS / CSP
  | 'timeout' // 超时
  | 'server' // 5xx
  | 'protocol' // 响应格式非法 / 流中断
  | 'aborted' // 用户主动取消
  | 'unknown';

export interface AgentRequest {
  /** 请求 id：关联流式事件，避免并发串流（现有 STREAM_DELTA 无 id 的补丁） */
  reqId: string;
  question: string;
  options: string[];
  /** 图片题：dataURL（视觉能力由 Agent 侧决定，插件只透传） */
  imageDataUrl?: string;
  locale: 'zh' | 'en';
}

export type AgentEvent =
  | { type: 'stage'; stage: 'connecting' | 'thinking' | 'answering'; detail?: string }
  | { type: 'delta'; answer?: string; explanation?: string }
  | { type: 'done'; answer: string; explanation: string; confidence?: number }
  | { type: 'error'; code: AgentErrorCode; message: string; retryable: boolean };

export interface AgentAnswer {
  answer: string;
  explanation: string;
  confidence?: number;
}

export interface AgentProbeResult {
  ok: boolean;
  latencyMs: number;
  /** Agent 自报版本（用于设置页「已连接 vX」提示） */
  version?: string;
  /** 不可用时的可读原因 */
  detail?: string;
}

/**
 * 传输适配器契约。
 * 新增后端（含 DSH）= 实现本接口并在 core/agent/index.ts 的 registry 注册。
 */
export interface AgentTransport {
  /** 适配器标识：'http-sse' | 'ws' | 'dsh' … */
  readonly id: string;
  /** 是否支持一次请求多题（当前本地 Agent 均为 false，走逐题串行） */
  readonly supportsBatch: boolean;
  probe(signal?: AbortSignal): Promise<AgentProbeResult>;
  ask(req: AgentRequest, onEvent: (event: AgentEvent) => void, signal?: AbortSignal): Promise<AgentAnswer>;
  dispose(): void;
}

/** 生成请求 id（无需加密强度，仅用于关联） */
export function createRequestId(): string {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
