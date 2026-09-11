import { describe, expect, it } from 'vitest';
import {
  REVIEW_INTERVAL_DAYS,
  DAY_MS,
  reviewDueAt,
  isReviewDue,
  advanceReviewStage,
} from './review';

const T0 = new Date('2026-09-11T08:00:00Z').getTime();

describe('reviewDueAt', () => {
  it('轮次间隔为 1/2/4/7/15 天', () => {
    expect([...REVIEW_INTERVAL_DAYS]).toEqual([1, 2, 4, 7, 15]);
  });

  it('首次记录（stage 0）→ 基线 + 1 天', () => {
    const due = reviewDueAt({ timestamp: new Date(T0).toISOString() }, T0)!;
    expect(due).toBe(T0 + 1 * DAY_MS);
  });

  it('有 lastReviewedAt 时以它为基线', () => {
    const due = reviewDueAt(
      {
        timestamp: new Date(T0).toISOString(),
        lastReviewedAt: new Date(T0 + 3 * DAY_MS).toISOString(),
        reviewStage: 2, // 4 天
      },
      T0,
    )!;
    expect(due).toBe(T0 + 3 * DAY_MS + 4 * DAY_MS);
  });

  it('阶段越界（全部轮次完成）→ null', () => {
    expect(
      reviewDueAt({ timestamp: new Date(T0).toISOString(), reviewStage: 5 }, T0),
    ).toBeNull();
  });

  it('无效基线时间 → null', () => {
    expect(reviewDueAt({ timestamp: 'not-a-date' }, T0)).toBeNull();
  });
});

describe('isReviewDue', () => {
  const entry = { timestamp: new Date(T0).toISOString(), reviewStage: 0 };

  it('到期前 false，到期及以后 true', () => {
    expect(isReviewDue(entry, T0 + DAY_MS - 1)).toBe(false);
    expect(isReviewDue(entry, T0 + DAY_MS)).toBe(true);
  });

  it('已完成全部轮次 → 永不到期', () => {
    expect(isReviewDue({ ...entry, reviewStage: 5 }, T0 + 100 * DAY_MS)).toBe(false);
  });
});

describe('advanceReviewStage', () => {
  it('记住 → 阶段 +1（未定义视为 0）', () => {
    expect(advanceReviewStage(undefined, true)).toBe(1);
    expect(advanceReviewStage(2, true)).toBe(3);
  });

  it('忘记 → 回到第 0 轮', () => {
    expect(advanceReviewStage(4, false)).toBe(0);
    expect(advanceReviewStage(undefined, false)).toBe(0);
  });
});
