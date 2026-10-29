import type { AgentEvent } from './agent/protocol';

/** 答案结果（跨上下文传输的序列化结构） */
export interface AnswerResult {
  answer: string;
  explanation: string;
  source: string;
  confidence?: number;
  /** 答案与选项一致性核查未通过 → UI 显示"仅供参考"角标 */
  lowConfidence?: boolean;
}

export type RpcResult<T> = { success: true; result: T } | { success: false; error: string };

/** B1 供应商预设（均走 OpenAI 兼容协议） */
export type ProviderId = 'qwen' | 'deepseek' | 'moonshot' | 'glm' | 'custom';

export interface Settings {
  useThirdPartyAPI: boolean;
  providerId: ProviderId;
  /** 自定义供应商的 OpenAI 兼容 baseURL（providerId=custom 时必填，如 https://api.x.com/v1） */
  baseUrl: string;
  /** 文本模型名覆盖（留空使用预设默认） */
  modelName: string;
  /** 保存在 storage.local（不随浏览器账号云同步） */
  apiKey: string;
  /** 图片题视觉识别开关（题干为图片时截图发给视觉模型） */
  visionEnabled: boolean;
  /** 视觉模型名覆盖（留空使用预设默认） */
  visionModel: string;
  /** 独立视觉 API：与解析供应商解耦（解析模型无多模态能力时仍可接入视觉模型） */
  visionIndependent: boolean;
  /** 独立视觉供应商（visionIndependent 时生效；deepseek 无视觉模型不在选项内） */
  visionProviderId: ProviderId;
  /** 独立视觉供应商为 custom 时的 OpenAI 兼容 baseURL */
  visionCustomBaseUrl: string;
  /** 独立视觉供应商密钥（保存在 storage.local） */
  visionApiKey: string;
  /** 本地解析模型：开启后解析链路走本地端点（优先于云供应商） */
  localParseEnabled: boolean;
  localParseBaseUrl: string;
  localParseModel: string;
  /** 本地视觉模型：开启后视觉链路走本地端点（优先于独立视觉 API） */
  localVisionEnabled: boolean;
  localVisionBaseUrl: string;
  localVisionModel: string;
  /** D2 分级模型：默认用便宜模型，低置信自动升级强模型 */
  tieredModel: boolean;
  enableLocalDB: boolean;
  isEnabled: boolean;
  maxRetries: number;
  // ---- 本地 Agent 接入（云端不可用/未配置时自动切换） ----
  agentEnabled: boolean;
  /** off=不启用；fallback=云端优先失败降级；preferred=Agent 优先；only=仅本地 */
  agentMode: 'off' | 'fallback' | 'preferred' | 'only';
  agentTransport: 'http-sse' | 'ws';
  agentEndpoint: string;
  /** Agent 访问令牌（保存在 storage.local，与 apiKey 同策略） */
  agentToken: string;
  agentTimeoutMs: number;
  /** 健康探测间隔（秒） */
  agentHealthCheckSec: number;
  // ---- 视频控制（倍速 / 自动连播 / 后台保活） ----
  videoControlEnabled: boolean;
  videoDefaultRate: number;
  videoRateStep: number;
  /** 播完自动点击下一节 */
  videoAutoNext: boolean;
  /** 切标签页不暂停（MAIN world 补丁） */
  videoKeepPlaying: boolean;
  /** 整页跳转后按进度续播 */
  videoResumeAcrossPages: boolean;
  /** 页面内浮动控制条 */
  videoShowOverlay: boolean;
}

/**
 * 消息协议（判别联合）。
 * RPC 型（请求-响应）：GET_ANSWER / SAVE_TO_BANK / GET_STATUS / TOGGLE_EXTENSION
 * 通知型（fire-and-forget）：其余
 */
export type ExtensionMessage =
  // ---- RPC（发往 background） ----
  | { type: 'GET_ANSWER'; question: string; options: string[]; imageDataUrl?: string }
  | {
      type: 'GET_ANSWER_BATCH';
      /** D2：同页多题批量解析，结果按输入顺序对齐 */
      items: Array<{ question: string; options: string[] }>;
    }
  | {
      type: 'SAVE_TO_BANK';
      question: string;
      answer: string;
      explanation?: string;
      /** 用户反馈：答案有误（错题本）/ 确认正确 */
      feedback?: 'correct' | 'wrong';
    }
  | { type: 'GET_STATUS' }
  | { type: 'TOGGLE_EXTENSION'; enabled: boolean }
  // ---- RPC（options → background：本地 Agent 健康探测） ----
  | { type: 'AGENT_PROBE' }
  // ---- RPC（background → offscreen：本地 Agent WebSocket 长连接） ----
  | { type: 'AGENT_WS_CONNECT'; endpoint: string; token?: string }
  | { type: 'AGENT_WS_SEND'; payload: unknown }
  | { type: 'AGENT_WS_CLOSE'; reqId?: string }
  // ---- 通知（offscreen → background） ----
  | { type: 'AGENT_WS_EVENT'; reqId: string; event: AgentEvent }
  | { type: 'AGENT_WS_STATUS'; state: 'open' | 'closed' | 'error'; detail?: string }
  // ---- RPC（content → background → offscreen，D3 OCR 兜底链路） ----
  | { type: 'OCR_OFFSCREEN_REQUEST'; imageDataUrl: string }
  | { type: 'OFFSCREEN_OCR'; imageDataUrl: string }
  // ---- 通知（background → popup / content） ----
  | { type: 'STATUS_CHANGED'; enabled: boolean }
  // ---- 通知（popup → content） ----
  | { type: 'MANUAL_RECOGNITION' }
  | { type: 'CLEAR_ALL' }
  // ---- 通知（content → popup） ----
  | { type: 'PROCESSING_QUESTION'; question: string }
  | {
      type: 'ANSWER_FOUND';
      question: string;
      answer: string;
      explanation: string;
      source: string;
      lowConfidence?: boolean;
    }
  | { type: 'NO_ANSWER_FOUND' }
  | { type: 'ERROR_OCCURRED'; error: string }
  // ---- 通知（background → content，定向流式增量） ----
  | { type: 'STREAM_DELTA'; partial: { answer?: string; explanation?: string } };

/** RPC 响应类型映射 */
export interface RpcResponseMap {
  GET_ANSWER: RpcResult<AnswerResult>;
  /** D2：批量结果与输入顺序对齐；null = 该题未解析出（内容由调用方兜底展示） */
  GET_ANSWER_BATCH: RpcResult<Array<AnswerResult | null>>;
  /** D3：offscreen OCR（content → background → offscreen 代理） */
  OCR_OFFSCREEN_REQUEST: RpcResult<{ text: string }>;
  OFFSCREEN_OCR: RpcResult<{ text: string }>;
  SAVE_TO_BANK: RpcResult<true>;
  GET_STATUS: { enabled: boolean };
  TOGGLE_EXTENSION: RpcResult<true>;
  AGENT_PROBE: RpcResult<{ ok: boolean; latencyMs: number; version?: string }>;
  AGENT_WS_CONNECT: RpcResult<{ connected: true }>;
  AGENT_WS_SEND: RpcResult<true>;
  AGENT_WS_CLOSE: RpcResult<true>;
}
