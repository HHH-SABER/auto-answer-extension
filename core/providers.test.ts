import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { fetchAnswerWithRetry, type ModelFactory } from './providers';
import type { Settings } from './types';

const baseSettings: Settings = {
  useThirdPartyAPI: true,
  providerId: 'qwen',
  baseUrl: '',
  modelName: '',
  apiKey: 'sk-test-1234567890',
  visionEnabled: true,
  visionModel: '',
  enableLocalDB: true,
  isEnabled: true,
  maxRetries: 0, // SDK 内置重试关闭，避免测试等待退避
};

const OK_JSON = '{"answer":"A","explanation":"HTML 是超文本标记语言"}';

/** OpenAI chat.completions 形态的成功响应 */
function completion(content: string): Response {
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-mock',
      object: 'chat.completion',
      created: 1,
      model: 'mock-model',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function httpError(status: number): Response {
  return new Response(JSON.stringify({ error: { message: `err-${status}` } }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** 用注入 fetch 的 mock 模型工厂驱动真实 AI SDK 管线 */
function mockModelFactory(fetchMock: ReturnType<typeof vi.fn>): ModelFactory {
  return () =>
    createOpenAICompatible({
      name: 'mock',
      baseURL: 'https://mock.test/v1',
      apiKey: 'k',
      fetch: fetchMock as unknown as typeof fetch,
    })('mock-model');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('fetchAnswerWithRetry（AI SDK 管线）', () => {
  it('qwen 成功：generateObject 结构化输出解析答案', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion(OK_JSON));
    const result = await fetchAnswerWithRetry(
      baseSettings,
      '什么是HTML的全称？',
      [],
      undefined,
      mockModelFactory(fetchMock),
    );

    expect(result.answer).toBe('A');
    expect(result.explanation).toBe('HTML 是超文本标记语言');
    expect(result.source).toBe('通义千问');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain('/chat/completions');
    const body = JSON.parse(String(init?.body));
    expect(body.messages[0].content).toContain('什么是HTML的全称？');
  });

  it('视觉链路：消息携带 image part，source 标注（视觉）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion(OK_JSON));
    const result = await fetchAnswerWithRetry(
      baseSettings,
      '',
      [],
      'data:image/jpeg;base64,XXX',
      mockModelFactory(fetchMock),
    );

    expect(result.source).toBe('通义千问（视觉）');
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(JSON.stringify(body)).toContain('data:image/jpeg;base64,XXX');
  });

  it('custom 供应商：baseURL 未配置时抛错', async () => {
    const fetchMock = vi.fn();
    await expect(
      fetchAnswerWithRetry(
        { ...baseSettings, providerId: 'custom', baseUrl: '' },
        '题目',
        [],
        undefined,
        mockModelFactory(fetchMock),
      ),
    ).rejects.toThrow('自定义端点未配置');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('generateObject 失败 → 回退 generateText + 自由文本解析链', async () => {
    // 第一次响应非 JSON（generateObject 抛错），第二次为可解析的"答案：/解析："自由文本
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(completion('抱歉，我无法按格式回答'))
      .mockResolvedValueOnce(completion('答案：B. 层叠样式表\n解析：CSS 用于描述网页呈现。'));
    const result = await fetchAnswerWithRetry(
      baseSettings,
      'CSS的主要功能',
      [],
      undefined,
      mockModelFactory(fetchMock),
    );

    expect(result.answer).toBe('B. 层叠样式表');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('401 错误向上传播（SDK 重试已关闭）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(httpError(401));
    await expect(
      fetchAnswerWithRetry(
        { ...baseSettings, maxRetries: 0 },
        '题目',
        [],
        undefined,
        mockModelFactory(fetchMock),
      ),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('回退路径也无法解析时抛错', async () => {
    // 注意：Response body 只能消费一次，mock 每次调用都必须新建 Response
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => completion('无法回答'))
      .mockImplementation(async () => completion('仍然无法回答'));
    await expect(
      fetchAnswerWithRetry(
        baseSettings,
        '题目',
        [],
        undefined,
        mockModelFactory(fetchMock),
      ),
    ).rejects.toThrow('无法解析模型返回内容');
  });
});
