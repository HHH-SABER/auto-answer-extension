import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAnswerWithRetry } from '../core/providers';
import type { Settings } from '../core/types';

/**
 * 视觉模型 API 兼容性检查（不注入 mock 模型工厂，走真实 createOpenAICompatible 管线）。
 *
 * 验证各链路发往 OpenAI 兼容端点的实际请求形态：
 * - 端点 URL（预设 baseUrl + /chat/completions）
 * - 模型名透传（视觉模型名不做改写）
 * - image part 序列化为 OpenAI 形态（image_url + base64 dataURL）——
 *   DashScope compatible-mode / bigmodel / Moonshot / Ollama / LM Studio 均接受该形态
 * - 鉴权头（解析密钥 vs 独立视觉密钥 vs 本地占位符）
 * - 降级与回退（DeepSeek 剥图 / 400 结构化输出不支持时回退自由文本仍带图）
 */

const baseSettings: Settings = {
  useThirdPartyAPI: true,
  providerId: 'qwen',
  baseUrl: '',
  modelName: '',
  apiKey: 'sk-parse',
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

const IMAGE = 'data:image/jpeg;base64,AAA';
const OK_JSON = '{"answer":"A","explanation":"解析"}';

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

function httpError(status: number): Response {
  return new Response(JSON.stringify({ error: { message: `err-${status}` } }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 取请求体（每次调用新建 Response，body 只能消费一次） */
function bodyOf(call: unknown[]): Record<string, unknown> {
  return JSON.parse(String(call[1] ? (call[1] as RequestInit).body : ''));
}

describe('视觉 API 兼容性（真实 SDK 请求形态）', () => {
  it('跟随预设（通义）：compatible-mode 端点 + qwen-vl-plus + image_url + 解析密钥', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => completion(OK_JSON));
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchAnswerWithRetry(baseSettings, '', [], IMAGE);

    expect(result.source).toBe('通义千问（视觉）');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
    const body = bodyOf(fetchMock.mock.calls[0]!);
    expect(body.model).toBe('qwen-vl-plus');
    const serialized = JSON.stringify(body.messages);
    expect(serialized).toContain('image_url');
    expect(serialized).toContain(IMAGE);
    expect(JSON.stringify(init?.headers)).toContain('Bearer sk-parse');
  });

  it('独立视觉（DeepSeek 解析 + GLM 视觉）：bigmodel 端点 + 独立视觉密钥', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => completion(OK_JSON));
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchAnswerWithRetry(
      { ...baseSettings, providerId: 'deepseek', visionIndependent: true, visionProviderId: 'glm', visionApiKey: 'vk-glm' },
      '',
      [],
      IMAGE,
    );

    expect(result.source).toBe('智谱 GLM（视觉）');
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://open.bigmodel.cn/api/paas/v4/chat/completions');
    expect(bodyOf(fetchMock.mock.calls[0]!).model).toBe('glm-4.6v-flash');
    expect(JSON.stringify(fetchMock.mock.calls[0]![1] ? (fetchMock.mock.calls[0]![1] as RequestInit).headers : {})).toContain('Bearer vk-glm');
  });

  it('本地视觉（Ollama）：/v1/chat/completions + 模型名原样透传 + 免密钥占位', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => completion(OK_JSON));
    vi.stubGlobal('fetch', fetchMock);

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
      IMAGE,
    );

    expect(result.source).toBe('本地视觉模型');
    expect(String(fetchMock.mock.calls[0]![0])).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect(bodyOf(fetchMock.mock.calls[0]!).model).toBe('qwen2.5vl:7b');
    expect(JSON.stringify((fetchMock.mock.calls[0]![1] as RequestInit).headers)).toContain('Bearer EMPTY');
  });

  it('Moonshot 视觉预设：vision-preview 模型名透传', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => completion(OK_JSON));
    vi.stubGlobal('fetch', fetchMock);

    await fetchAnswerWithRetry(
      { ...baseSettings, visionIndependent: true, visionProviderId: 'moonshot', visionApiKey: 'vk-moon' },
      '',
      [],
      IMAGE,
    );

    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://api.moonshot.cn/v1/chat/completions');
    expect(bodyOf(fetchMock.mock.calls[0]!).model).toBe('moonshot-v1-8k-vision-preview');
  });

  it('DeepSeek 无视觉：降级纯文本请求（同 URL/模型，不含 image_url）', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => completion(OK_JSON));
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchAnswerWithRetry({ ...baseSettings, providerId: 'deepseek' }, '', [], IMAGE);

    expect(result.source).toBe('DeepSeek');
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://api.deepseek.com/v1/chat/completions');
    const body = bodyOf(fetchMock.mock.calls[0]!);
    expect(body.model).toBe('deepseek-chat');
    expect(JSON.stringify(body.messages)).not.toContain('image_url');
    expect(JSON.stringify(body.messages)).not.toContain(IMAGE);
  });

  it('视觉端点不支持结构化输出（400）→ 回退自由文本，仍带图且指向同一端点', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => httpError(400))
      .mockImplementation(async () => completion('答案：B\n解析：回退成功'));
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchAnswerWithRetry(
      { ...baseSettings, visionIndependent: true, visionProviderId: 'glm', visionApiKey: 'vk' },
      '',
      [],
      IMAGE,
    );

    expect(result.answer).toBe('B');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // 两次请求均为同一视觉端点，回退请求保留图片
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).toBe('https://open.bigmodel.cn/api/paas/v4/chat/completions');
    }
    expect(JSON.stringify(bodyOf(fetchMock.mock.calls[1]!).messages)).toContain(IMAGE);
  });

  it('401 认证错误不回退，直接抛出（快速失败保留）', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => httpError(401));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchAnswerWithRetry({ ...baseSettings, visionIndependent: true, visionProviderId: 'glm', visionApiKey: 'vk' }, '', [], IMAGE),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
