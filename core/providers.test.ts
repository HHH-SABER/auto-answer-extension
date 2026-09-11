import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAnswerWithRetry } from './providers';
import type { Settings } from './types';

const baseSettings: Settings = {
  useThirdPartyAPI: true,
  apiType: 'qwen',
  apiKey: 'sk-test-1234567890',
  customEndpoint: '',
  customModel: '',
  visionEnabled: true,
  visionModel: 'qwen-vl-plus',
  enableLocalDB: true,
  isEnabled: true,
  maxRetries: 1,
};

/** qwen 成功响应体 */
const qwenOk = (content: string) => ({
  ok: true,
  status: 200,
  json: async () => ({ output: { choices: [{ message: { content } }] } }),
});

const httpError = (status: number) => ({
  ok: false,
  status,
  text: async () => JSON.stringify({ message: `err-${status}` }),
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchAnswerWithRetry', () => {
  it('qwen 成功：发送 DashScope 原生格式并解析 JSON 答案', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      qwenOk('{"answer":"A","explanation":"HTML 是超文本标记语言"}'),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchAnswerWithRetry(baseSettings, '什么是HTML的全称？', []);

    expect(result.answer).toBe('A');
    expect(result.source).toBe('通义千问 (Qwen)');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('dashscope.aliyuncs.com');
    const body = JSON.parse(init.body);
    expect(body.model).toBe('qwen-max');
    expect(body.input.messages[0].content).toContain('什么是HTML的全称？');
  });

  it('custom 供应商：发送 OpenAI 兼容格式到自定义端点', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"answer":"B","explanation":"ok"}' } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const settings: Settings = {
      ...baseSettings,
      apiType: 'custom',
      customEndpoint: 'https://example.com/v1/chat/completions',
      customModel: 'deepseek-chat',
    };
    const result = await fetchAnswerWithRetry(settings, '题目', ['选项一', '选项二']);

    expect(result.source).toBe('第三方API');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.com/v1/chat/completions');
    const body = JSON.parse(init.body);
    expect(body.model).toBe('deepseek-chat');
    expect(body.messages[0].content).toContain('A. 选项一');
    expect(body.messages[0].content).toContain('B. 选项二');
  });

  it('401 不重试，直接抛出友好错误', async () => {
    const fetchMock = vi.fn().mockResolvedValue(httpError(401));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchAnswerWithRetry(baseSettings, '题目', []),
    ).rejects.toThrow('API密钥无效或已过期');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('429 先失败后成功：指数退避重试生效', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(httpError(429))
      .mockResolvedValueOnce(qwenOk('{"answer":"C","explanation":"ok"}'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchAnswerWithRetry(baseSettings, '题目', []);
    expect(result.answer).toBe('C');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  }, 10000);

  it('429 持续失败：重试耗尽后抛错', async () => {
    const fetchMock = vi.fn().mockResolvedValue(httpError(429));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchAnswerWithRetry(baseSettings, '题目', []),
    ).rejects.toThrow();
    // 1 次初始 + maxRetries(1) 次重试 = 2
    expect(fetchMock).toHaveBeenCalledTimes(2);
  }, 10000);

  it('qwen 视觉链路：截图发 multimodal 端点，解析分段 content 数组', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        output: {
          choices: [
            { message: { content: [{ type: 'text', text: '{"answer":"B","explanation":"图中题目答案"}' }] } },
          ],
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const settings: Settings = { ...baseSettings, visionModel: 'qwen-vl-plus' };
    const result = await fetchAnswerWithRetry(settings, '', [], 'data:image/jpeg;base64,XXX');

    expect(result.answer).toBe('B');
    expect(result.source).toBe('通义千问 (Qwen-VL)');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('multimodal-generation');
    const body = JSON.parse(init.body);
    expect(body.model).toBe('qwen-vl-plus');
    expect(body.input.messages[0].content[0].image).toBe('data:image/jpeg;base64,XXX');
    expect(body.input.messages[0].content[1].text).toContain('JSON');
  });

  it('custom 视觉链路：OpenAI image_url 格式', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"answer":"A","explanation":"ok"}' } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const settings: Settings = {
      ...baseSettings,
      apiType: 'custom',
      customEndpoint: 'https://example.com/v1/chat/completions',
      customModel: 'gpt-4o-mini',
    };
    await fetchAnswerWithRetry(settings, '', [], 'data:image/jpeg;base64,YYY');

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages[0].content[0].type).toBe('text');
    expect(body.messages[0].content[1].type).toBe('image_url');
    expect(body.messages[0].content[1].image_url.url).toBe('data:image/jpeg;base64,YYY');
  });

  it('响应内容为空时抛错', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(qwenOk('')));

    await expect(
      fetchAnswerWithRetry(baseSettings, '题目', []),
    ).rejects.toThrow('API返回内容为空');
  });
});
