import { generateObject, generateText, streamObject } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { APICallError } from '@ai-sdk/provider';
import { z } from 'zod';
import type { Settings } from './types';
import { cleanText } from './text';
import { buildPrompt, buildVisionPrompt, buildBatchPrompt } from './prompt';
import { parseModelOutput } from './answer-parse';
import {
  resolveParsingChain,
  resolveVisionChain,
  sourceLabel,
  strongModelFor,
  type ChainConfig,
} from './chains';

// 预设与链路解析已拆分至 presets.ts / chains.ts（无 SDK 依赖，供 content/options 轻量引用）
export { PROVIDER_PRESETS, providerSupportsVision } from './presets';
export {
  resolveParsingChain,
  resolveVisionChain,
  isVisionConfigured,
  getVisionStatus,
  strongModelFor,
  hasStrongModel,
  parsingLabel,
  sourceLabel,
  type ChainConfig,
} from './chains';

/**
 * B1：LLM 供应商统一（Vercel AI SDK）。
 * - 所有供应商走 OpenAI 兼容协议，新增供应商 = 预设配置
 * - 结构化输出优先（generateObject + Zod），失败回退 generateText + 既有解析链
 * - SDK 内置指数退避重试（maxRetries）
 * - 视觉链路解耦：消息携带 image part（dataURL），模型/密钥/端点来自 resolveVisionChain
 */

/** 本地端点无需密钥；占位符通过 SDK 的密钥非空校验（服务端忽略 Authorization） */
const LOCAL_API_KEY_PLACEHOLDER = 'EMPTY';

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

/** 校验链路配置：不完整/缺密钥给出可操作的错误信息 */
function requireChain(chain: ChainConfig | null, vision: boolean): ChainConfig {
  if (!chain) {
    throw new Error(vision ? '视觉模型未配置或配置不完整，请在设置中检查' : '解析模型未配置或配置不完整，请在设置中检查');
  }
  if (!chain.apiKey && !chain.local) {
    throw new Error(vision ? '视觉API密钥未配置，请在设置中填写' : 'API密钥未配置，请在设置中填写');
  }
  return chain;
}

function createOpenAICompatibleModel(settings: Settings, vision: boolean, tier: 1 | 2 = 1) {
  let chain = vision ? resolveVisionChain(settings) : resolveParsingChain(settings);
  chain = requireChain(chain, vision);
  // D2 二级强模型：仅解析链路（本地/自定义不分级；视觉链路不分级——无视觉强模型预设）
  if (!vision && tier === 2) {
    const strong = strongModelFor(settings);
    if (strong) chain = { ...chain, model: strong };
  }
  const provider = createOpenAICompatible({
    name: vision ? `${settings.providerId}-vision` : settings.providerId,
    baseURL: chain.baseUrl,
    apiKey: chain.apiKey || LOCAL_API_KEY_PLACEHOLDER,
  });
  return provider(chain.model);
}

export type ModelFactory = (
  settings: Settings,
  vision: boolean,
  tier?: 1 | 2,
) => ReturnType<typeof createOpenAICompatibleModel>;

export interface ProviderResult {
  answer: string;
  explanation: string;
  source: string;
}

/**
 * dataURL → { mediaType, base64 }（AI SDK file part 需要 base64 裸数据 + mediaType）。
 * 非 dataURL 输入（如裸 base64）按 image/jpeg 兜底；captureElementImage 始终产出 JPEG dataURL。
 */
export function splitImageDataUrl(dataUrl: string): { mediaType: string; base64: string } {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  return match
    ? { mediaType: match[1]!, base64: match[2]! }
    : { mediaType: 'image/jpeg', base64: dataUrl };
}

function buildVisionRequest(settings: Settings, imageDataUrl: string | undefined, question: string, options: string[]) {
  const visionChain = imageDataUrl ? resolveVisionChain(settings) : null;
  const prompt = visionChain
    ? buildVisionPrompt(question, options)
    : buildPrompt(question, options);
  // AI SDK v7 已弃用 image part，改用 file part（openai-compatible 对 image/* 的序列化
  // 结果与旧 image part 一致：image_url + dataURL，见 convert-to-openai-compatible-chat-messages）
  const imagePart = visionChain
    ? (() => {
        const { mediaType, base64 } = splitImageDataUrl(imageDataUrl!);
        return { type: 'file' as const, mediaType, data: { type: 'data' as const, data: base64 } };
      })()
    : null;
  const messages = [
    {
      role: 'user' as const,
      content: visionChain
        ? [
            { type: 'text' as const, text: prompt },
            imagePart!,
          ]
        : prompt,
    },
  ];
  return { visionChain, messages };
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

  const { visionChain, messages } = buildVisionRequest(settings, imageDataUrl, question, options);
  const useVision = !!visionChain;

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
    return finish(settings, visionChain, tier, object.answer, object.explanation);
  } catch (objectErr) {
    // 401/403/404 等认证/资源类错误回退也不会成功，直接向上抛；
    // 400/422 多为"参数不支持"（部分视觉端点不支持 response_format 结构化输出）→ 回退自由文本仍可用
    if (APICallError.isInstance(objectErr)) {
      const status = objectErr.statusCode ?? 0;
      if (status >= 400 && status < 500 && status !== 429 && status !== 400 && status !== 422) throw objectErr;
    }
    const msg = objectErr instanceof Error ? objectErr.message : String(objectErr);
    console.warn(`[providers] generateObject 失败，回退自由文本解析: ${msg}`);
  }

  // 2) 回退：自由文本 + 既有解析链（单次，避免叠加延迟）
  const { text } = await generateText({ model, messages, maxRetries: 0, abortSignal });
  const parsed = parseModelOutput(text);
  return finish(settings, visionChain, tier, parsed.answer, parsed.explanation);
}

function finish(
  settings: Settings,
  visionChain: ChainConfig | null,
  tier: 1 | 2,
  answer: string,
  explanation: string,
): ProviderResult {
  return {
    answer: cleanText(answer),
    explanation: cleanText(explanation),
    source: sourceLabel(settings, visionChain, tier),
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

  const { visionChain, messages } = buildVisionRequest(settings, imageDataUrl, question, options);
  const model = modelFactory(settings, !!visionChain);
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
    return finish(settings, visionChain, 1, obj.answer, obj.explanation);
  } catch (err) {
    if (APICallError.isInstance(err)) {
      const status = err.statusCode ?? 0;
      // 400/422（参数不支持，如流式+schema 不兼容）回退非流式仍可成功；认证/资源类错误直接抛
      if (status >= 400 && status < 500 && status !== 429 && status !== 400 && status !== 422) throw err;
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
  // 提前校验解析链路（本地解析配置不完整时给出明确错误，而非空模型名请求）
  requireChain(resolveParsingChain(settings), false);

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
