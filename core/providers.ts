import { generateObject, generateText, streamObject } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError } from '@ai-sdk/provider';
import { z } from 'zod';
import type { Settings, ProviderId } from './types';
import { cleanText } from './text';
import { buildPrompt, buildVisionPrompt, buildBatchPrompt } from './prompt';
import { parseModelOutput } from './answer-parse';

/**
 * B1：LLM 供应商统一（Vercel AI SDK）。
 * - 所有供应商走 OpenAI 兼容协议（DashScope 用 compatible-mode），新增供应商 = 预设配置
 * - 结构化输出优先（generateObject + Zod），失败回退 generateText + 既有解析链
 * - SDK 内置指数退避重试（maxRetries）
 * - 视觉链路：消息中携带 image part（dataURL）
 */

export interface ProviderPreset {
  label: string;
  baseUrl: string;
  /** D2 一级模型（便宜档，日常请求默认） */
  model: string;
  /** D2 二级模型（强模型，低置信升级时使用；空串 = 无升级，维持一级） */
  strongModel: string;
  visionModel: string;
  /** 需要授权的域名模式；null = custom（按用户 baseUrl 运行时推导） */
  originPattern: string | null;
}

export const PROVIDER_PRESETS: Record<ProviderId, ProviderPreset> = {
  qwen: {
    label: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    strongModel: 'qwen-max',
    visionModel: 'qwen-vl-plus',
    originPattern: 'https://dashscope.aliyuncs.com/*',
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    strongModel: 'deepseek-reasoner',
    visionModel: 'deepseek-chat',
    originPattern: 'https://api.deepseek.com/*',
  },
  moonshot: {
    label: 'Moonshot Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    strongModel: 'moonshot-v1-32k',
    visionModel: 'moonshot-v1-8k-vision-preview',
    originPattern: 'https://api.moonshot.cn/*',
  },
  custom: {
    label: '自定义（OpenAI 兼容）',
    baseUrl: '',
    model: '',
    strongModel: '',
    visionModel: '',
    originPattern: null,
  },
};

/** 输出 schema：generateObject 结构化约束，消灭解析失败类 bug */
export const answerSchema = z.object({
  answer: z.string().describe('正确选项字母或答案内容'),
  explanation: z.string().describe('中文解析'),
});

/** D2 批量输出 schema：按输入顺序逐题对齐 */
export const batchAnswerSchema = z.object({
  answers: z
    .array(answerSchema)
    .describe('与输入题目顺序一一对应的答案数组，数量必须与题目数相同'),
});

/**
 * 模型名解析（分级感知）。
 * - tier 1（默认）：用户 modelName 覆盖 > 预设 model
 * - tier 2（升级）：预设 strongModel > 一级模型名（无 strongModel 的供应商不升级，由调用方判断）
 */
export function resolveModelId(settings: Settings, vision: boolean, tier: 1 | 2 = 1): string {
  const preset = PROVIDER_PRESETS[settings.providerId];
  const tier1 = vision
    ? settings.visionModel || preset.visionModel
    : settings.modelName || preset.model;
  if (tier === 1) return tier1;
  return preset.strongModel || tier1;
}

function createOpenAICompatibleModel(settings: Settings, vision: boolean, tier: 1 | 2 = 1) {
  const preset = PROVIDER_PRESETS[settings.providerId];
  const baseURL = settings.providerId === 'custom' ? settings.baseUrl : preset.baseUrl;
  const provider = createOpenAICompatible({
    name: settings.providerId,
    baseURL,
    apiKey: settings.apiKey,
  });
  return provider(resolveModelId(settings, vision, tier));
}

export type ModelFactory = (
  settings: Settings,
  vision: boolean,
  tier?: 1 | 2,
) => ReturnType<typeof createOpenAICompatibleModel>;

/** D2：是否存在可用的二级升级模型（tieredModel 开启且强模型名与一级不同） */
export function hasStrongModel(settings: Settings): boolean {
  if (!settings.tieredModel) return false;
  if (settings.providerId === 'custom') return false; // 自定义端点无法预知可用模型
  const preset = PROVIDER_PRESETS[settings.providerId];
  if (!preset.strongModel) return false;
  // 用户显式覆盖视觉模型时，升级视觉链路无意义（模型名固定）
  return resolveModelId(settings, false, 2) !== resolveModelId(settings, false, 1);
}

export interface ProviderResult {
  answer: string;
  explanation: string;
  source: string;
}

/** 生成答案：结构化输出优先，失败回退自由文本解析（单次）。tier=2 时使用强模型（D2 升级链路） */
export async function fetchAnswerWithRetry(
  settings: Settings,
  question: string,
  options: string[],
  imageDataUrl?: string,
  modelFactory: ModelFactory = createOpenAICompatibleModel,
  tier: 1 | 2 = 1,
): Promise<ProviderResult> {
  if (settings.providerId === 'custom' && !settings.baseUrl.trim()) {
    throw new Error('自定义端点未配置');
  }

  const useVision = !!imageDataUrl;
  const prompt = useVision ? buildVisionPrompt(question, options) : buildPrompt(question, options);
  const messages = [
    {
      role: 'user' as const,
      content: useVision
        ? [
            { type: 'text' as const, text: prompt },
            { type: 'image' as const, image: imageDataUrl! },
          ]
        : prompt,
    },
  ];

  const model = modelFactory(settings, useVision, tier);
  const maxRetries = Math.max(0, Math.min(settings.maxRetries ?? 3, 5));
  const abortSignal = AbortSignal.timeout(90_000);

  // 1) 结构化输出（SDK 内置指数退避重试）
  try {
    const { object } = await generateObject({
      model,
      schema: answerSchema,
      messages,
      maxRetries,
      abortSignal,
    });
    return finish(settings, useVision, object.answer, object.explanation, tier);
  } catch (objectErr) {
    // 认证/参数类错误（4xx，除 429）回退也不会成功，直接向上抛
    if (APICallError.isInstance(objectErr)) {
      const status = objectErr.statusCode ?? 0;
      if (status >= 400 && status < 500 && status !== 429) throw objectErr;
    }
    const msg = objectErr instanceof Error ? objectErr.message : String(objectErr);
    console.warn(`[providers] generateObject 失败，回退自由文本解析: ${msg}`);
  }

  // 2) 回退：自由文本 + 既有解析链（单次，避免叠加延迟）
  const { text } = await generateText({ model, messages, maxRetries: 0, abortSignal });
  const parsed = parseModelOutput(text);
  return finish(settings, useVision, parsed.answer, parsed.explanation, tier);
}

function finish(
  settings: Settings,
  useVision: boolean,
  answer: string,
  explanation: string,
  tier: 1 | 2 = 1,
): ProviderResult {
  const base =
    settings.providerId === 'custom' ? '第三方API' : PROVIDER_PRESETS[settings.providerId].label;
  const visionSuffix = useVision ? '（视觉）' : '';
  const tierSuffix = tier === 2 ? '·强模型' : '';
  return {
    answer: cleanText(answer),
    explanation: cleanText(explanation),
    source: `${base}${tierSuffix}${visionSuffix}`,
  };
}

/** 流式增量回调：partial 为目前为止的部分对象快照 */
export type StreamPartial = { answer?: string; explanation?: string };

/**
 * E1：流式生成答案（streamObject 增量推送）。
 * 失败（含流式不兼容的供应商）→ 回退非流式 fetchAnswerWithRetry（内部自带重试）。
 */
export async function fetchAnswerWithStream(
  settings: Settings,
  question: string,
  options: string[],
  imageDataUrl: string | undefined,
  onPartial: (partial: StreamPartial) => void,
  modelFactory: ModelFactory = createOpenAICompatibleModel,
): Promise<ProviderResult> {
  if (settings.providerId === 'custom' && !settings.baseUrl.trim()) {
    throw new Error('自定义端点未配置');
  }

  const useVision = !!imageDataUrl;
  const prompt = useVision ? buildVisionPrompt(question, options) : buildPrompt(question, options);
  const messages = [
    {
      role: 'user' as const,
      content: useVision
        ? [
            { type: 'text' as const, text: prompt },
            { type: 'image' as const, image: imageDataUrl! },
          ]
        : prompt,
    },
  ];

  const model = modelFactory(settings, useVision);
  const abortSignal = AbortSignal.timeout(90_000);

  try {
    const { partialObjectStream, object } = await streamObject({
      model,
      schema: answerSchema,
      messages,
      maxRetries: 0,
      abortSignal,
    });
    // 消费增量流（与最终结果并行）；消费循环失败不影响结果等待
    void (async () => {
      try {
        for await (const partial of partialObjectStream) {
          if (partial && typeof partial === 'object') {
            onPartial({ answer: partial.answer, explanation: partial.explanation });
          }
        }
      } catch {
        // 增量消费失败不影响最终结果
      }
    })();
    const obj = await object;
    return finish(settings, useVision, obj.answer, obj.explanation);
  } catch (err) {
    // 认证/参数类错误（4xx，除 429）回退也不会成功，直接向上抛
    if (APICallError.isInstance(err)) {
      const status = err.statusCode ?? 0;
      if (status >= 400 && status < 500 && status !== 429) throw err;
    }
    console.warn(`[providers] 流式生成失败，回退非流式管线: ${err instanceof Error ? err.message : err}`);
    return fetchAnswerWithRetry(settings, question, options, imageDataUrl, modelFactory);
  }
}

// ======================
// D2：同页多题批量解析
// ======================

export interface BatchItem {
  question: string;
  options: string[];
}

/** 单题结果（批量链路；与 ProviderResult 相同但无 source——来源统一标注为批量） */
export type BatchResult = Omit<ProviderResult, 'source'>;

/**
 * 批量生成答案：同页多题合并为单次 API 请求（省 token、省请求数）。
 * - 输入输出按顺序一一对应；数量不符视为部分失败，缺失槽位返回 null（由调用方兜底）
 * - 非流式（批量流式增量难以对齐单题边界，保持简单）
 * - 走一级模型（便宜档）；低置信升级由调用方按题单独处理
 */
export async function fetchAnswerBatch(
  settings: Settings,
  items: BatchItem[],
  modelFactory: ModelFactory = createOpenAICompatibleModel,
): Promise<Array<BatchResult | null>> {
  if (items.length === 0) return [];
  if (settings.providerId === 'custom' && !settings.baseUrl.trim()) {
    throw new Error('自定义端点未配置');
  }

  const prompt = buildBatchPrompt(items);
  const model = modelFactory(settings, false, 1);
  const abortSignal = AbortSignal.timeout(120_000);
  const maxRetries = Math.max(0, Math.min(settings.maxRetries ?? 3, 5));

  const { object } = await generateObject({
    model,
    schema: batchAnswerSchema,
    messages: [{ role: 'user' as const, content: prompt }],
    maxRetries,
    abortSignal,
  });

  const answers = object.answers ?? [];
  return items.map((item, i) => {
    const slot = answers[i];
    if (!slot || typeof slot.answer !== 'string') return null; // 数量不符 → 该题视为失败
    return {
      answer: cleanText(slot.answer),
      explanation: cleanText(slot.explanation ?? ''),
    };
  });
}
