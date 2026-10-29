import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  fetchAnswerWithRetry,
  fetchAnswerBatch,
  hasStrongModel,
  resolveParsingChain,
  splitImageDataUrl,
  strongModelFor,
  type ModelFactory,
} from './providers';
import type { Settings } from './types';

const baseSettings: Settings = {
  useThirdPartyAPI: true,
  providerId: 'qwen',
  baseUrl: '',
  modelName: '',
  apiKey: 'sk-test-1234567890',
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
  maxRetries: 0, // SDK 内置重试关闭，避免测试等待退避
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

  it('无视觉能力供应商（DeepSeek）：图片输入自动剥图降级为纯文本', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion(OK_JSON));
    const result = await fetchAnswerWithRetry(
      { ...baseSettings, providerId: 'deepseek' },
      '',
      [],
      'data:image/jpeg;base64,XXX',
      mockModelFactory(fetchMock),
    );

    // 无（视觉）后缀，请求体不含 image part
    expect(result.source).toBe('DeepSeek');
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(JSON.stringify(body)).not.toContain('data:image/jpeg;base64,XXX');
  });

  it('无视觉能力供应商（DeepSeek）+ 独立视觉API：图片发给独立视觉链路，来源标注视觉供应商', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion(OK_JSON));
    const result = await fetchAnswerWithRetry(
      {
        ...baseSettings,
        providerId: 'deepseek',
        visionIndependent: true,
        visionProviderId: 'glm',
        visionApiKey: 'vk-test',
      },
      '',
      [],
      'data:image/jpeg;base64,XXX',
      mockModelFactory(fetchMock),
    );

    expect(result.source).toBe('智谱 GLM（视觉）');
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(JSON.stringify(body)).toContain('data:image/jpeg;base64,XXX');
  });

  it('本地视觉模型：图片正常发送，来源标注本地视觉模型', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion(OK_JSON));
    const result = await fetchAnswerWithRetry(
      {
        ...baseSettings,
        providerId: 'deepseek',
        localVisionEnabled: true,
        localVisionBaseUrl: 'http://127.0.0.1:11434/v1',
        localVisionModel: 'qwen2.5vl:7b',
      },
      '',
      [],
      'data:image/jpeg;base64,XXX',
      mockModelFactory(fetchMock),
    );

    expect(result.source).toBe('本地视觉模型');
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(JSON.stringify(body)).toContain('data:image/jpeg;base64,XXX');
  });

  it('本地解析模型：来源标注本地解析模型', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion(OK_JSON));
    const result = await fetchAnswerWithRetry(
      {
        ...baseSettings,
        localParseEnabled: true,
        localParseBaseUrl: 'http://127.0.0.1:11434/v1',
        localParseModel: 'qwen2.5:7b',
      },
      '题目',
      [],
      undefined,
      mockModelFactory(fetchMock),
    );

    expect(result.source).toBe('本地解析模型');
  });

  it('GLM 预设：来源标注与链路解析', async () => {
    const fetchMock = vi.fn().mockResolvedValue(completion(OK_JSON));
    const settings = { ...baseSettings, providerId: 'glm' as const };

    const result = await fetchAnswerWithRetry(settings, '题目', [], undefined, mockModelFactory(fetchMock));
    expect(result.source).toBe('智谱 GLM');

    expect(resolveParsingChain(settings)?.model).toBe('glm-4.7-flash');
    expect(strongModelFor(settings)).toBe('glm-5.3');
    expect(hasStrongModel(settings)).toBe(true);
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

describe('splitImageDataUrl（dataURL → file part 参数）', () => {
  it('标准 JPEG dataURL：拆出 mediaType 与 base64', () => {
    expect(splitImageDataUrl('data:image/jpeg;base64,AAA')).toEqual({
      mediaType: 'image/jpeg',
      base64: 'AAA',
    });
    expect(splitImageDataUrl('data:image/png;base64,iVBORw0K')).toEqual({
      mediaType: 'image/png',
      base64: 'iVBORw0K',
    });
  });

  it('非 dataURL 输入按 image/jpeg 兜底（captureElementImage 恒为 JPEG dataURL，防御分支）', () => {
    expect(splitImageDataUrl('AAA')).toEqual({ mediaType: 'image/jpeg', base64: 'AAA' });
  });
});

describe('fetchAnswerBatch（D2 批量链路）', () => {
  const ITEMS = [
    { question: '1+1=?', options: ['A. 2', 'B. 3'] },
    { question: '天空是什么颜色？', options: ['A. 蓝', 'B. 绿'] },
  ];
  const BATCH_JSON =
    '{"answers":[{"answer":"A","explanation":"2"},{"answer":"A","explanation":"蓝"}]}';

  it('批量成功：结果与输入顺序对齐', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => completion(BATCH_JSON));
    const results = await fetchAnswerBatch(baseSettings, ITEMS, mockModelFactory(fetchMock));

    expect(results).toHaveLength(2);
    expect(results[0]?.answer).toBe('A');
    expect(results[0]?.explanation).toBe('2');
    expect(results[1]?.answer).toBe('A');
    // 批量走一级模型：请求体提示词含逐题编号
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(String(body.messages[0].content)).toContain('第 1 题');
    expect(String(body.messages[0].content)).toContain('第 2 题');
  });

  it('返回数量不足 → 缺失槽位为 null（由调用方兜底）', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => completion('{"answers":[{"answer":"A","explanation":"2"}]}'));
    const results = await fetchAnswerBatch(baseSettings, ITEMS, mockModelFactory(fetchMock));
    expect(results[0]?.answer).toBe('A');
    expect(results[1]).toBeNull();
  });

  it('空输入直接返回空数组，不发请求', async () => {
    const fetchMock = vi.fn();
    const results = await fetchAnswerBatch(baseSettings, [], mockModelFactory(fetchMock));
    expect(results).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('custom 未配置 baseURL 抛错', async () => {
    const fetchMock = vi.fn();
    await expect(
      fetchAnswerBatch(
        { ...baseSettings, providerId: 'custom', baseUrl: '' },
        ITEMS,
        mockModelFactory(fetchMock),
      ),
    ).rejects.toThrow('自定义端点未配置');
  });

  it('链路解析：覆盖优先、升级走 strongModel、本地/自定义不分级', () => {
    expect(resolveParsingChain(baseSettings)?.model).toBe('qwen-plus');
    expect(strongModelFor(baseSettings)).toBe('qwen-max');
    expect(resolveParsingChain({ ...baseSettings, modelName: 'my-model' })?.model).toBe('my-model');
    expect(strongModelFor({ ...baseSettings, modelName: 'my-model' })).toBe('qwen-max');
    expect(hasStrongModel({ ...baseSettings, tieredModel: false })).toBe(false);
    expect(hasStrongModel({ ...baseSettings, providerId: 'custom' })).toBe(false);
    expect(strongModelFor({ ...baseSettings, localParseEnabled: true, localParseBaseUrl: 'http://127.0.0.1:11434/v1', localParseModel: 'm' })).toBeNull();
    expect(hasStrongModel({ ...baseSettings, modelName: 'qwen-max' })).toBe(false);
  });
});
