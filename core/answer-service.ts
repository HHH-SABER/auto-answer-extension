/**
 * 统一答案服务（上层唯一入口）。
 *
 * 职责：
 * 1. 决定本次请求走「云端 API」还是「本地 Agent」（含未配置/失败/熔断的降级）
 * 2. 屏蔽两种后端的结果差异，统一产出 AnswerResult
 * 3. 把降级原因记录到 console，便于排障
 *
 * 注意：本模块会被 background 引用（依赖 AI SDK），content 脚本请勿直接 import，
 * 需要「是否具备答题后端」判断时使用 core/settings.ts 的 isAnsweringEnabled。
 */
import type { AnswerResult, Settings } from './types';
import { resolveWithTiering } from './answer-tiering';
import { fetchAnswerWithRetry, fetchAnswerWithStream } from './providers';
import { resolveParsingChain } from './chains';
import { isAgentConfigured } from './agent/config';
import { askAgent, ensureAgentReady } from './agent';
import { AgentError, classifyError, isFallbackWorthy, type ClassifiedError } from './agent/errors';
import { createRequestId, type AgentRequest } from './agent/protocol';
import { getAgentRuntime, isCircuitOpen } from './agent/state';
import { t } from './i18n';

export type Backend = 'cloud' | 'agent';

export interface AskOptions {
  question: string;
  options: string[];
  imageDataUrl?: string;
  /** 流式增量回调（云端与本地 Agent 语义一致） */
  onDelta?: (partial: { answer?: string; explanation?: string; stage?: string }) => void;
  signal?: AbortSignal;
}

/** 云端链路是否可用（端点 + 密钥/本地免密钥） */
export function isCloudConfigured(settings: Settings): boolean {
  const chain = resolveParsingChain(settings);
  if (!chain) return false;
  return chain.local || chain.apiKey.trim().length > 0;
}

/**
 * 后端顺序决策（纯函数，可单测）。
 * @param cloudReady 云端配置是否完整
 * @param agentReady Agent 是否启用且端点已配置
 */
export function planBackends(settings: Settings, cloudReady: boolean, agentReady: boolean): Backend[] {
  if (!agentReady || settings.agentMode === 'off') {
    return cloudReady ? ['cloud'] : [];
  }
  switch (settings.agentMode) {
    case 'only':
      return ['agent'];
    case 'preferred':
      return cloudReady ? ['agent', 'cloud'] : ['agent'];
    case 'fallback':
    default:
      return cloudReady ? ['cloud', 'agent'] : ['agent'];
  }
}

/** 依赖注入点（仅测试用；生产走默认实现） */
export interface AnswerServiceDeps {
  cloud?: (settings: Settings, opts: AskOptions) => Promise<AnswerResult>;
  agent?: (settings: Settings, opts: AskOptions) => Promise<AnswerResult>;
}

/**
 * 单题答题（统一门面）。
 * 失败时抛出可读错误；调用方（background）只需 catch 并透传 message。
 */
export async function askAnswer(
  settings: Settings,
  opts: AskOptions,
  deps: AnswerServiceDeps = {},
): Promise<AnswerResult> {
  const cloudReady = isCloudConfigured(settings);
  const agentReady = isAgentConfigured(settings);
  const plan = planBackends(settings, cloudReady, agentReady);

  if (plan.length === 0) {
    throw new Error('未配置可用的答题后端：请在设置中填写 API 密钥，或启用本地模型 / 本地 Agent');
  }

  let lastError: ClassifiedError | null = null;

  for (let i = 0; i < plan.length; i++) {
    const backend = plan[i]!;
    const isLast = i === plan.length - 1;
    try {
      if (backend === 'cloud') return await (deps.cloud ?? askCloud)(settings, opts);
      return await (deps.agent ?? askLocalAgent)(settings, opts);
    } catch (err) {
      const classified: ClassifiedError =
        err instanceof AgentError
          ? { kind: err.kind, message: err.message, retryable: err.retryable, status: err.status }
          : classifyError(err);
      lastError = classified;

      // 用户主动取消：不降级、不再尝试其他后端
      if (classified.kind === 'aborted') throw err;

      // 后端内部的「不可用」快速失败（熔断/未配置）同样允许换后端
      if (isLast || !isFallbackWorthy(classified)) {
        console.warn(`[answer-service] ${backend} 失败且不再降级: ${classified.kind} ${classified.message}`);
        throw err instanceof Error ? err : new AgentError(classified);
      }
      console.warn(
        `[answer-service] ${backend} 失败（${classified.kind}: ${classified.message}），降级到 ${
          plan[i + 1] === 'agent' ? '本地 Agent' : '云端 API'
        }`,
      );
      opts.onDelta?.({ stage: `fallback:${plan[i + 1]}` });
    }
  }

  throw new AgentError(lastError ?? { kind: 'unknown', message: '请求失败', retryable: false });
}

/** 云端链路：保持原有分级 + 流式行为 */
async function askCloud(settings: Settings, opts: AskOptions): Promise<AnswerResult> {
  return resolveWithTiering(
    settings,
    opts.options,
    () =>
      fetchAnswerWithStream(settings, opts.question, opts.options, opts.imageDataUrl, (partial) => {
        opts.onDelta?.(partial);
      }),
    () => fetchAnswerWithRetry(settings, opts.question, opts.options, opts.imageDataUrl, undefined, 2),
  );
}

/** 本地 Agent 链路 */
async function askLocalAgent(settings: Settings, opts: AskOptions): Promise<AnswerResult> {
  const runtime = await getAgentRuntime();
  if (isCircuitOpen(runtime)) {
    throw new AgentError({
      kind: 'network',
      message: runtime.lastError
        ? `本地 Agent 处于熔断冷却：${runtime.lastError}`
        : '本地 Agent 连续失败，已暂时熔断',
      retryable: true,
    });
  }

  // 先确保可用（未探测/超时则探测一次），避免每次请求都白等超时
  await ensureAgentReady(settings);

  const request: AgentRequest = {
    reqId: createRequestId(),
    question: opts.question,
    options: opts.options,
    imageDataUrl: opts.imageDataUrl,
    locale: settingsLocale(),
  };

  const answer = await askAgent(
    settings,
    request,
    (event) => {
      if (event.type === 'delta') opts.onDelta?.({ answer: event.answer, explanation: event.explanation });
      else if (event.type === 'stage') opts.onDelta?.({ stage: event.stage });
    },
    opts.signal,
  );

  return {
    answer: answer.answer,
    explanation: answer.explanation,
    source: t('source.localAgent'),
    confidence: answer.confidence,
  };
}

/** 与 core/i18n 的 getLocale 对齐（此处避免直接依赖浏览器 API 以保持可测） */
function settingsLocale(): 'zh' | 'en' {
  try {
    const lang = globalThis.navigator?.language ?? 'zh';
    return lang.toLowerCase().startsWith('en') ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}
