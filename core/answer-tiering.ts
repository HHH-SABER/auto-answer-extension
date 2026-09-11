import type { AnswerResult, Settings } from './types';
import { checkAnswerConsistency } from './answer-check';
import { hasStrongModel } from './providers';
import type { ProviderResult } from './providers';

/**
 * D2 分级模型编排（纯函数，依赖注入可单测）。
 *
 * 策略：一级模型（便宜档）先行；答案与选项一致性校验未通过（A3 低置信）时，
 * 升级二级强模型重问一次。升级结果通过校验则替换，否则保留一级结果并标记低置信。
 */

export interface TierAttempt {
  ask: () => Promise<ProviderResult>;
}

/**
 * 分级解析单题。
 * @param askTier1 一级模型请求（单一管线在 background 已含流式/缓存链路）
 * @param askTier2 二级强模型请求（非流式单次；不可用时不会被调用）
 * @param check    一致性校验（默认 checkAnswerConsistency，测试可注入）
 */
export async function resolveWithTiering(
  settings: Settings,
  options: string[],
  askTier1: () => Promise<ProviderResult>,
  askTier2: () => Promise<ProviderResult>,
  check: (answer: string, options: string[]) => { consistent: boolean; reason?: string } = checkAnswerConsistency,
): Promise<AnswerResult> {
  const first = await askTier1();
  const firstCheck = check(first.answer, options);

  // 一致 / 无升级条件 → 直接返回一级结果（低置信仅标记）
  if (firstCheck.consistent || !hasStrongModel(settings)) {
    return toResult(first, !firstCheck.consistent);
  }

  // 低置信 → 升级强模型重问一次
  try {
    const second = await askTier2();
    const secondCheck = check(second.answer, options);
    if (secondCheck.consistent) {
      return toResult(second, false);
    }
    // 强模型也不一致：保留一级结果，维持低置信标记
    console.warn('[tiering] 强模型校验仍未通过:', secondCheck.reason);
    return toResult(first, true);
  } catch (err) {
    // 升级失败不吞掉原结果
    console.warn('[tiering] 强模型升级失败，保留一级结果:', err instanceof Error ? err.message : err);
    return toResult(first, true);
  }
}

function toResult(r: ProviderResult, lowConfidence: boolean): AnswerResult {
  return {
    answer: r.answer,
    explanation: r.explanation,
    source: r.source,
    ...(lowConfidence ? { lowConfidence: true } : {}),
  };
}
