/** 答案结果（跨上下文传输的序列化结构） */
export interface AnswerResult {
  answer: string;
  explanation: string;
  source: string;
  confidence?: number;
}

export type RpcResult<T> = { success: true; result: T } | { success: false; error: string };

export type ApiType = 'qwen' | 'custom';

export interface Settings {
  useThirdPartyAPI: boolean;
  apiType: ApiType;
  /** 保存在 storage.local（不随浏览器账号云同步） */
  apiKey: string;
  /** OpenAI 兼容端点（完整 URL，含 /chat/completions） */
  customEndpoint: string;
  customModel: string;
  enableLocalDB: boolean;
  isEnabled: boolean;
  maxRetries: number;
}

/**
 * 消息协议（判别联合）。
 * RPC 型（请求-响应）：GET_ANSWER / SAVE_TO_BANK / GET_STATUS / TOGGLE_EXTENSION
 * 通知型（fire-and-forget）：其余
 */
export type ExtensionMessage =
  // ---- RPC（发往 background） ----
  | { type: 'GET_ANSWER'; question: string; options: string[] }
  | { type: 'SAVE_TO_BANK'; question: string; answer: string; explanation?: string }
  | { type: 'GET_STATUS' }
  | { type: 'TOGGLE_EXTENSION'; enabled: boolean }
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
    }
  | { type: 'NO_ANSWER_FOUND' }
  | { type: 'ERROR_OCCURRED'; error: string };

/** RPC 响应类型映射 */
export interface RpcResponseMap {
  GET_ANSWER: RpcResult<AnswerResult>;
  SAVE_TO_BANK: RpcResult<true>;
  GET_STATUS: { enabled: boolean };
  TOGGLE_EXTENSION: RpcResult<true>;
}
