import type { Settings } from './types';
import { cleanText } from './text';
import { parseModelOutput } from './answer-parse';

/**
 * LLM 供应商抽象。
 * - qwen: DashScope 原生端点（与旧版一致，qwen-max）
 * - custom: 任意 OpenAI 兼容 /chat/completions 端点
 */

export interface ProviderResult {
  answer: string;
  explanation: string;
  source: string;
}

const QWEN_ENDPOINT = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation';
const QWEN_MODEL = 'qwen-max';
const QWEN_VL_ENDPOINT = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation';
const QWEN_VL_MODEL_DEFAULT = 'qwen-vl-plus';

export function buildPrompt(question: string, options: string[]): string {
  const optionsText =
    options.length > 0
      ? '\n选项:\n' + options.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`).join('\n')
      : '';
  return [
    '你是答题助手。请回答下面的题目，并严格按以下 JSON 格式输出，不要输出任何其他内容：',
    '{"answer":"<正确选项字母或答案内容>","explanation":"<中文解析>"}',
    `题目: ${question}${optionsText}`,
  ].join('\n');
}

/** 视觉模型提示词：以截图内容为准读取题目 */
export function buildVisionPrompt(question: string, options: string[]): string {
  const optionsText =
    options.length > 0
      ? '\n选项:\n' + options.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`).join('\n')
      : '';
  const refText = question.trim() ? `\n题干参考文字（可能不完整，以图片为准）: ${question}` : '';
  return [
    '请仔细读取图片中的题目文字（以图片内容为准），然后回答该题目。',
    '严格按以下 JSON 格式输出，不要输出任何其他内容：',
    '{"answer":"<正确选项字母或答案内容>","explanation":"<中文解析>"}',
    `${refText}${optionsText}`,
  ].join('\n');
}

const HTTP_ERROR_MESSAGES: Record<number, string> = {
  400: '请求参数错误，请检查问题格式',
  401: 'API密钥无效或已过期',
  404: 'API端点不存在，请检查自定义端点配置',
  429: 'API请求过于频繁，请稍后再试',
  500: '服务器内部错误',
  502: '网关错误',
  503: '服务不可用',
  504: '网关超时',
};

function isRetryableError(err: Error): boolean {
  return /429|500|502|503|504|Too Many Requests|服务器|网关|超时/.test(err.message || '');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 从 DashScope / OpenAI 兼容响应中提取文本内容（多模态响应的 content 可能为分段数组） */
function extractContent(data: any, apiType: Settings['apiType']): string {
  let content: unknown;
  if (apiType === 'qwen') {
    content =
      data?.output?.choices?.[0]?.message?.content ??
      data?.output?.text ??
      data?.choices?.[0]?.message?.content ??
      '';
  } else {
    content = data?.choices?.[0]?.message?.content ?? data?.output?.text ?? '';
  }
  if (Array.isArray(content)) {
    // 多模态响应形如 [{type:'text', text:'...'}, ...]
    return content
      .map((part) => (typeof part === 'string' ? part : (part?.text ?? '')))
      .join('');
  }
  return typeof content === 'string' ? content : '';
}

async function fetchOnce(
  settings: Settings,
  question: string,
  options: string[],
  imageDataUrl?: string,
): Promise<ProviderResult> {
  const useVision = !!imageDataUrl;
  const prompt = useVision ? buildVisionPrompt(question, options) : buildPrompt(question, options);

  let endpoint: string;
  let body: Record<string, unknown>;
  let sourceLabel: string;

  if (settings.apiType === 'custom') {
    if (!settings.customEndpoint) {
      throw new Error('自定义端点未配置');
    }
    endpoint = settings.customEndpoint;
    const model = settings.customModel || 'gpt-4o-mini';
    const messages = useVision
      ? [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ]
      : [{ role: 'user', content: prompt }];
    body = { model, messages, temperature: 0.2 };
    sourceLabel = '第三方API';
  } else if (useVision) {
    endpoint = QWEN_VL_ENDPOINT;
    body = {
      model: settings.visionModel || QWEN_VL_MODEL_DEFAULT,
      input: {
        messages: [
          {
            role: 'user',
            content: [{ image: imageDataUrl }, { text: prompt }],
          },
        ],
      },
    };
    sourceLabel = '通义千问 (Qwen-VL)';
  } else {
    endpoint = QWEN_ENDPOINT;
    body = {
      model: QWEN_MODEL,
      input: { messages: [{ role: 'user', content: prompt }] },
    };
    sourceLabel = '通义千问 (Qwen)';
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.apiKey.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let detail = '';
    try {
      const errText = await response.text();
      const errJson = JSON.parse(errText);
      detail = errJson?.message ?? errJson?.error ?? '';
    } catch {
      // 忽略解析失败
    }
    const base = HTTP_ERROR_MESSAGES[response.status] ?? `API请求失败: ${response.status}`;
    throw new Error(detail ? `${base} - ${detail}` : base);
  }

  const data = await response.json();
  const content = extractContent(data, settings.apiType);
  if (!content) {
    throw new Error('API返回内容为空');
  }

  const parsed = parseModelOutput(String(content));
  return {
    answer: cleanText(parsed.answer),
    explanation: cleanText(parsed.explanation),
    source: sourceLabel,
  };
}

/** 带指数退避重试的请求（仅对 429/5xx/网络类错误重试）；imageDataUrl 存在时走视觉链路 */
export async function fetchAnswerWithRetry(
  settings: Settings,
  question: string,
  options: string[],
  imageDataUrl?: string,
): Promise<ProviderResult> {
  const maxRetries = Math.max(0, Math.min(settings.maxRetries ?? 3, 5));
  let lastError: Error = new Error('未知错误');

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fetchOnce(settings, question, options, imageDataUrl);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (!isRetryableError(lastError) || attempt === maxRetries) {
        throw lastError;
      }
      const delay = Math.pow(2, attempt) * 1000 + Math.random() * 500;
      console.warn(`[providers] 请求失败，${Math.round(delay)}ms 后重试 (${attempt + 1}/${maxRetries}):`, lastError.message);
      await sleep(delay);
    }
  }
  throw lastError;
}
