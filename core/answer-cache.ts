import type { AnswerResult } from './types';
import { normalizeQuestionKey } from './text';

/**
 * 同题答案缓存：FIFO 驱逐 + TTL 过期（目标：重复题目不再调用 API，降本 ≥30%）。
 * 存储通过注入的 load/save 函数实现（chrome.storage.local / 测试内存实现均可）。
 */

export interface CacheEntry {
  result: AnswerResult;
  /** 写入时间戳（FIFO 驱逐依据） */
  createdAt: number;
}

export interface CachePersistence {
  load: () => Promise<Record<string, CacheEntry>>;
  save: (map: Record<string, CacheEntry>) => Promise<void>;
}

export interface CacheOptions {
  /** 缓存有效期，默认 7 天 */
  ttlMs?: number;
  /** 最大条目数，超出后按写入时间驱逐最旧条目，默认 200 */
  maxEntries?: number;
}

export const CACHE_STORAGE_KEY = 'answerCache';

export class AnswerCache {
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(private readonly persistence: CachePersistence, options: CacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? 7 * 24 * 60 * 60 * 1000;
    this.maxEntries = options.maxEntries ?? 200;
  }

  /** 命中返回缓存答案；过期视为未命中并清理 */
  async get(question: string): Promise<AnswerResult | null> {
    const key = normalizeQuestionKey(question);
    if (!key) return null;

    const map = await this.persistence.load();
    const entry = map[key];
    if (!entry) return null;

    if (Date.now() - entry.createdAt > this.ttlMs) {
      delete map[key];
      await this.persistence.save(map);
      return null;
    }
    return entry.result;
  }

  /** 写入缓存；超限时驱逐最旧条目 */
  async set(question: string, result: AnswerResult): Promise<void> {
    const key = normalizeQuestionKey(question);
    if (!key) return;

    const map = await this.persistence.load();

    // 驱逐：当写入新条目后超限时，删除最旧的条目（排除本次写入的 key）
    const otherKeys = Object.keys(map).filter((k) => k !== key);
    const overflow = otherKeys.length + 1 - this.maxEntries;
    if (overflow > 0) {
      otherKeys
        .sort((a, b) => (map[a]?.createdAt ?? 0) - (map[b]?.createdAt ?? 0))
        .slice(0, overflow)
        .forEach((k) => delete map[k]);
    }

    map[key] = { result, createdAt: Date.now() };
    await this.persistence.save(map);
  }

  /** 清空缓存 */
  async clear(): Promise<void> {
    await this.persistence.save({});
  }

  /** 当前条目数（管理/展示用） */
  async size(): Promise<number> {
    const map = await this.persistence.load();
    return Object.keys(map).length;
  }
}
