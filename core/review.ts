/**
 * 间隔复习调度（艾宾浩斯遗忘曲线，纯函数可单测）。
 * 轮次间隔：1 / 2 / 4 / 7 / 15 天；全部轮次完成（阶段越界）后不再进入待复习。
 * 复习基线时间 = lastReviewedAt ?? timestamp（最近一次确认复习或首次记录）。
 */

/** 各轮次间隔天数（索引即 reviewStage） */
export const REVIEW_INTERVAL_DAYS = [1, 2, 4, 7, 15] as const;

export const DAY_MS = 24 * 60 * 60 * 1000;

/** 复习调度所需的最小条目结构 */
export interface ReviewableEntry {
  timestamp: string;
  lastReviewedAt?: string;
  reviewStage?: number;
}

/** 下次复习到期时间戳；已完成全部轮次或无有效基线时间时返回 null */
export function reviewDueAt(entry: ReviewableEntry, now = Date.now()): number | null {
  const stage = entry.reviewStage ?? 0;
  if (stage < 0 || stage >= REVIEW_INTERVAL_DAYS.length) return null; // 已完成全部轮次
  const base = entry.lastReviewedAt ?? entry.timestamp;
  if (!base) return null;
  const baseMs = new Date(base).getTime();
  if (Number.isNaN(baseMs)) return null;
  // 基线在未来（时钟回拨等异常）→ 以基线 + 间隔为准
  return baseMs + REVIEW_INTERVAL_DAYS[stage]! * DAY_MS;
}

/** 是否已到期待复习 */
export function isReviewDue(entry: ReviewableEntry, now = Date.now()): boolean {
  const due = reviewDueAt(entry, now);
  return due !== null && now >= due;
}

/** 推进复习阶段：记住 → 下一轮；忘记 → 回到第 0 轮 */
export function advanceReviewStage(current: number | undefined, remembered: boolean): number {
  return remembered ? (current ?? 0) + 1 : 0;
}
