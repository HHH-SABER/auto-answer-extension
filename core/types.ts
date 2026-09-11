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
export type ProviderId = 'qwen' | 'deepseek' | 'moonshot' | 'custom';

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
  | { type: 'GET_ANSWER'; question: string; options: string[]; imageDataUrl?: string }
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
  SAVE_TO_BANK: RpcResult<true>;
  GET_STATUS: { enabled: boolean };
  TOGGLE_EXTENSION: RpcResult<true>;
}
