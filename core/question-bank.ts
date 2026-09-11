import { createStore, set, get, del, entries } from 'idb-keyval';
import { normalizeQuestionKey } from './text';
import { calculateSimilarity } from './similarity';

/**
 * 本地题库：IndexedDB（key = 归一化题干）。
 * 相比旧版（单一 JSON 对象整体读写 storage.local）：
 * - 可索引、可增长，写入不再全量重写
 * - 查询仍为相似度扫描（O(n)），题库量级 < 1 万条时足够
 */

export interface BankEntry {
  /** 原始题干（展示用） */
  question: string;
  answer: string;
  explanation: string;
  source: string;
  timestamp: string;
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
): Promise<void> {
  const key = normalizeQuestionKey(question);
  if (!key) throw new Error('题目不能为空');
  if (!answer) throw new Error('答案不能为空');
  const entry: BankEntry = { question, answer, explanation, source, timestamp: new Date().toISOString() };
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

/** 精确读取（调试/管理用） */
export async function getFromBank(question: string): Promise<BankEntry | undefined> {
  return get<BankEntry>(normalizeQuestionKey(question), bankStore);
}
