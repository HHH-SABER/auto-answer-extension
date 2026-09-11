import { describe, it, expect } from 'vitest';
import { AnswerCache, type CacheEntry, type CachePersistence } from './answer-cache';
import type { AnswerResult } from './types';

function makePersistence(): CachePersistence & { map: Record<string, CacheEntry> } {
  const map: Record<string, CacheEntry> = {};
  return {
    map,
    load: async () => structuredClone(map),
    save: async (next) => {
      for (const k of Object.keys(map)) delete map[k];
      Object.assign(map, structuredClone(next));
    },
  };
}

const result = (answer = 'A'): AnswerResult => ({
  answer,
  explanation: '解析内容',
  source: '通义千问 (Qwen)',
});

describe('AnswerCache', () => {
  it('未命中返回 null', async () => {
    const cache = new AnswerCache(makePersistence());
    expect(await cache.get('什么是HTML？')).toBeNull();
  });

  it('写入后命中（题干标点/空白差异不影响命中）', async () => {
    const cache = new AnswerCache(makePersistence());
    await cache.set('什么是 HTML 的全称？', result());
    expect(await cache.get('什么是HTML的全称')).toEqual(result());
  });

  it('TTL 过期后视为未命中并清理条目', async () => {
    const store = makePersistence();
    const cache = new AnswerCache(store, { ttlMs: 1000 });
    await cache.set('题目一', result());
    // 手动把条目改成已过期
    const key = Object.keys(store.map)[0]!;
    store.map[key]!.createdAt = Date.now() - 2000;
    expect(await cache.get('题目一')).toBeNull();
    expect(Object.keys(store.map).length).toBe(0);
  });

  it('超过 maxEntries 时按写入时间驱逐最旧条目', async () => {
    const store = makePersistence();
    const cache = new AnswerCache(store, { maxEntries: 2 });
    await cache.set('题目一', result('A'));
    await cache.set('题目二', result('B'));
    await cache.set('题目三', result('C'));
    expect(await cache.get('题目一')).toBeNull(); // 最先写入，被驱逐
    expect(await cache.get('题目二')).toEqual(result('B'));
    expect(await cache.get('题目三')).toEqual(result('C'));
  });

  it('空题干不写入', async () => {
    const store = makePersistence();
    const cache = new AnswerCache(store);
    await cache.set('。。？？', result()); // 归一化后为空
    expect(Object.keys(store.map).length).toBe(0);
  });

  it('clear 清空全部', async () => {
    const cache = new AnswerCache(makePersistence());
    await cache.set('题目一', result());
    await cache.set('题目二', result());
    await cache.clear();
    expect(await cache.size()).toBe(0);
  });
});
