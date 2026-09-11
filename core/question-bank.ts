import { createStore, set, get, del, entries, clear } from 'idb-keyval';
import { normalizeQuestionKey } from './text';
import { calculateSimilarity } from './similarity';
import { isReviewDue } from './review';

/**
 * 本地题库：IndexedDB（key = 归一化题干）。
 * 相比旧版（单一 JSON 对象整体读写 storage.local）：
 * - 可索引、可增长，写入不再全量重写
 * - 查询仍为相似度扫描（O(n)），题库量级 < 1 万条时足够
 *
 * A2 学习闭环：条目携带用户反馈（错题本）与间隔复习进度（review.ts 调度）。
 */

export type BankFeedback = 'correct' | 'wrong';

export interface BankEntry {
  /** 原始题干（展示用） */
  question: string;
  answer: string;
  explanation: string;
  source: string;
  timestamp: string;
  /** 用户反馈：确认正确 / 标记答案有误（错题本） */
  feedback?: BankFeedback;
  feedbackAt?: string;
  /** 间隔复习轮次（索引 REVIEW_INTERVAL_DAYS） */
  reviewStage?: number;
  lastReviewedAt?: string;
}

export interface BankMatch extends BankEntry {
  confidence: number;
}

const bankStore = createStore('answer-assistant-db', 'question-bank');

export async function saveToBank(
  question: string,
  answer: string,
  explanation = '',
  source = '用户添加',
  feedback?: BankFeedback,
): Promise<void> {
  const key = normalizeQuestionKey(question);
  if (!key) throw new Error('题目不能为空');
  if (!answer) throw new Error('答案不能为空');

  const now = new Date().toISOString();
  const existing = await get<BankEntry>(key, bankStore);

  const entry: BankEntry = {
    question,
    answer,
    explanation,
    source,
    timestamp: now,
  };

  // 反馈：本次参数优先，否则保留既有反馈
  if (feedback) {
    entry.feedback = feedback;
    entry.feedbackAt = now;
  } else if (existing?.feedback) {
    entry.feedback = existing.feedback;
    entry.feedbackAt = existing.feedbackAt;
  }

  // 复习进度：重复保存同一题时保留（重新解析不重置学习进度）
  if (existing?.reviewStage !== undefined) entry.reviewStage = existing.reviewStage;
  if (existing?.lastReviewedAt) entry.lastReviewedAt = existing.lastReviewedAt;

  await set(key, entry, bankStore);
}

/** 记录用户反馈（答案正确 / 有误）。标记有误时复习进度归零。 */
export async function setBankFeedback(question: string, feedback: BankFeedback): Promise<void> {
  const key = normalizeQuestionKey(question);
  const entry = await get<BankEntry>(key, bankStore);
  if (!entry) throw new Error('题库中不存在该题目');
  entry.feedback = feedback;
  entry.feedbackAt = new Date().toISOString();
  if (feedback === 'wrong') {
    entry.reviewStage = 0;
    delete entry.lastReviewedAt;
  }
  await set(key, entry, bankStore);
}

/** 复习确认：记住 → 进入下一轮；忘记 → 回到第 0 轮 */
export async function markBankReviewed(question: string, remembered: boolean): Promise<void> {
  const key = normalizeQuestionKey(question);
  const entry = await get<BankEntry>(key, bankStore);
  if (!entry) throw new Error('题库中不存在该题目');
  entry.reviewStage = remembered ? (entry.reviewStage ?? 0) + 1 : 0;
  entry.lastReviewedAt = new Date().toISOString();
  await set(key, entry, bankStore);
}

/** 待复习条目（排除错题本中的条目，已确认正确且到期的） */
export async function getDueReviews(now = Date.now()): Promise<BankEntry[]> {
  const all = (await entries(bankStore)) as [string, BankEntry][];
  return all
    .map(([, entry]) => entry)
    .filter((entry) => entry.feedback !== 'wrong' && isReviewDue(entry, now))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

/** 更正答案（错题本工作流：改写答案后可确认正确） */
export async function updateBankAnswer(question: string, answer: string): Promise<void> {
  const key = normalizeQuestionKey(question);
  const entry = await get<BankEntry>(key, bankStore);
  if (!entry) throw new Error('题库中不存在该题目');
  if (!answer.trim()) throw new Error('答案不能为空');
  entry.answer = answer.trim();
  await set(key, entry, bankStore);
}

export async function findInBank(question: string, threshold = 0.7): Promise<BankMatch | null> {
  const key = normalizeQuestionKey(question);
  if (!key) return null;

  const all = (await entries(bankStore)) as [string, BankEntry][];
  let best: BankMatch | null = null;
  for (const [k, entry] of all) {
    const score = calculateSimilarity(key, k);
    if (score > threshold && (!best || score > best.confidence)) {
      best = { ...entry, confidence: Math.min(0.9, score) };
    }
  }
  return best;
}

export async function listBank(): Promise<BankEntry[]> {
  const all = (await entries(bankStore)) as [string, BankEntry][];
  return all.map(([, entry]) => entry).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function deleteFromBank(question: string): Promise<void> {
  await del(normalizeQuestionKey(question), bankStore);
}

export async function bankSize(): Promise<number> {
  const all = (await entries(bankStore)) as [string, BankEntry][];
  return all.length;
}

export async function getFromBank(question: string): Promise<BankEntry | undefined> {
  return get<BankEntry>(normalizeQuestionKey(question), bankStore);
}

/** 清空题库（管理页"清空"功能与测试使用） */
export async function clearBank(): Promise<void> {
  await clear(bankStore);
}

/** 导出 JSON（完整条目） */
export async function exportBankJson(): Promise<string> {
  return JSON.stringify(await listBank(), null, 2);
}

/** 导出 CSV（Excel 友好，字段带转义） */
export async function exportBankCsv(): Promise<string> {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = 'question,answer,explanation,source,feedback,timestamp';
  const rows = (await listBank()).map((e) =>
    [e.question, e.answer, e.explanation, e.source, e.feedback ?? '', e.timestamp].map(esc).join(','),
  );
  return [header, ...rows].join('\r\n');
}
