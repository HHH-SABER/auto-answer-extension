// @vitest-environment jsdom
/**
 * 集成测试：background 答案管线的核心组合行为（不含 chrome.* 依赖）。
 * 覆盖：API 结果 → 低置信标记 → 缓存读写 → 题库命中优先级。
 */
import 'fake-indexeddb/auto'; // jsdom 环境无 indexedDB，注入 polyfill（question-bank createStore 依赖）
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { fetchAnswerWithRetry } from '../core/providers';
import { checkAnswerConsistency } from '../core/answer-check';
import {
  saveToBank,
  clearBank,
  findInBank,
  type BankMatch,
} from '../core/question-bank';
import type { Settings, AnswerResult } from '../core/types';
import type { CacheEntry } from '../core/answer-cache';

const settings: Settings = {
  useThirdPartyAPI: true,
  providerId: 'qwen',
  baseUrl: '',
  modelName: '',
  apiKey: 'sk-test',
  visionEnabled: true,
  visionModel: '',
  visionIndependent: false,
  visionProviderId: 'glm',
  visionCustomBaseUrl: '',
  visionApiKey: '',
  localParseEnabled: false,
  localParseBaseUrl: '',
  localParseModel: '',
  localVisionEnabled: false,
  localVisionBaseUrl: '',
  localVisionModel: '',
  tieredModel: true,
  enableLocalDB: true,
  isEnabled: true,
  maxRetries: 0,
  agentEnabled: false,
  agentMode: 'fallback',
  agentTransport: 'http-sse',
  agentEndpoint: '',
  agentToken: '',
  agentTimeoutMs: 60_000,
  agentHealthCheckSec: 60,
  videoControlEnabled: true,
  videoDefaultRate: 1,
  videoRateStep: 0.25,
  videoAutoNext: true,
  videoKeepPlaying: true,
  videoResumeAcrossPages: true,
  videoShowOverlay: true,
};

function completion(content: string): Response {
  return new Response(
    JSON.stringify({
      id: 'x',
      object: 'chat.completion',
      created: 1,
      model: 'm',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

const OPTIONS = ['A. 超文本标记语言', 'B. 超文本传输协议', 'C. 层叠样式表', 'D. 结构化查询语言'];

/** 模拟 background resolveAnswer 的 API 分支（API 调用 + 自校验 + 低置信标记） */
async function apiBranch(question: string, options: string[]): Promise<AnswerResult> {
  const fetchMock = vi.fn().mockResolvedValue(
    completion('{"answer":"E","explanation":"模型幻觉的答案"}'),
  );
  const modelFactory = () =>
    createOpenAICompatible({
      name: 'mock',
      baseURL: 'https://mock.test/v1',
      apiKey: 'k',
      fetch: fetchMock as unknown as typeof fetch,
    })('m');
  const result = await fetchAnswerWithRetry(settings, question, options, undefined, modelFactory);
  const check = checkAnswerConsistency(result.answer, options);
  const answerResult: AnswerResult = { ...result };
  if (!check.consistent) answerResult.lowConfidence = true;
  return answerResult;
}

/** 模拟 background resolveAnswer 的题库分支 */
async function bankBranch(question: string): Promise<AnswerResult | null> {
  const match: BankMatch | null = await findInBank(question);
  if (!match) return null;
  return {
    answer: match.answer,
    explanation: match.explanation || '（本地题库命中，无解析）',
    source: '本地题库',
    confidence: match.confidence,
  };
}

beforeEach(async () => {
  await clearBank();
});

describe('集成：答案管线组合行为', () => {
  it('题库命中优先：不调用 API，结果带本地题库来源', async () => {
    await saveToBank('1. 什么是HTML的全称？', 'A. 超文本标记语言', 'HTML 全称');

    const bankResult = await bankBranch('什么是HTML的全称');
    expect(bankResult).not.toBeNull();
    expect(bankResult!.source).toBe('本地题库');
    expect(bankResult!.lowConfidence).toBeUndefined(); // 题库命中不做自校验标记
  });

  it('API 幻觉答案（选项 E 不存在）→ 自校验标记低置信', async () => {
    const result = await apiBranch('什么是HTML的全称？', OPTIONS);
    expect(result.answer).toBe('E');
    expect(result.lowConfidence).toBe(true);
  });

  it('API 正常答案 → 不标记低置信（对照组）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion('{"answer":"A","explanation":"正确"}'));
    const modelFactory = () =>
      createOpenAICompatible({
        name: 'mock',
        baseURL: 'https://mock.test/v1',
        apiKey: 'k',
        fetch: fetchMock as unknown as typeof fetch,
      })('m');
    const result = await fetchAnswerWithRetry(settings, '题目', OPTIONS, undefined, modelFactory);
    const check = checkAnswerConsistency(result.answer, OPTIONS);
    expect(check.consistent).toBe(true);
    // background 行为：校验通过时不添加 lowConfidence 字段
    expect('lowConfidence' in result).toBe(false);
  });

  it('缓存语义：写入后命中同一结果对象（低置信标记随缓存保留）', async () => {
    // 直接使用 answer-cache 组合（背景管线使用同一 key 归一化）
    const { AnswerCache } = await import('../core/answer-cache');
    const store: Record<string, CacheEntry> = {};
    const cache = new AnswerCache({
      load: async () => structuredClone(store),
      save: async (next) => {
        for (const k of Object.keys(store)) delete store[k];
        Object.assign(store, structuredClone(next));
      },
    });

    const bad: AnswerResult = { answer: 'E', explanation: 'x', source: '通义千问', lowConfidence: true };
    await cache.set('什么是HTML的全称？', bad);
    const hit = await cache.get('什么是 HTML 的全称'); // 归一化键命中
    expect(hit).toEqual(bad);
    expect(hit!.lowConfidence).toBe(true);
  });
});
