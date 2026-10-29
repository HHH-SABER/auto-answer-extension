import { describe, expect, it } from 'vitest';
import {
  resolveParsingChain,
  resolveVisionChain,
  isVisionConfigured,
  getVisionStatus,
  sourceLabel,
} from './chains';
import type { Settings } from './types';

const base: Settings = {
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

describe('resolveParsingChain（解析链路）', () => {
  it('预设供应商：预设端点 + 解析密钥 + 预设模型', () => {
    const chain = resolveParsingChain(base);
    expect(chain).toMatchObject({
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      apiKey: 'sk-parse',
      model: 'qwen-plus',
      label: '通义千问',
      local: false,
    });
  });

  it('本地解析开启且完整：本地端点、免密钥', () => {
    const chain = resolveParsingChain({
      ...base,
      providerId: 'deepseek',
      localParseEnabled: true,
      localParseBaseUrl: 'http://127.0.0.1:11434/v1',
      localParseModel: 'qwen2.5:7b',
    });
    expect(chain).toMatchObject({
      baseUrl: 'http://127.0.0.1:11434/v1',
      apiKey: '',
      model: 'qwen2.5:7b',
      label: '本地解析模型',
      local: true,
    });
  });

  it('本地解析开启但配置不完整：返回 null（优先级不回落到云供应商）', () => {
    expect(
      resolveParsingChain({ ...base, localParseEnabled: true, localParseBaseUrl: '', localParseModel: '' }),
    ).toBeNull();
  });

  it('custom：需 baseURL 与模型名', () => {
    expect(resolveParsingChain({ ...base, providerId: 'custom', baseUrl: 'https://api.x.com/v1', modelName: 'm' })?.baseUrl).toBe('https://api.x.com/v1');
    expect(resolveParsingChain({ ...base, providerId: 'custom', baseUrl: 'https://api.x.com/v1', modelName: '' })).toBeNull();
  });
});

describe('resolveVisionChain（视觉链路解耦）', () => {
  it('跟随解析供应商（原生多模态）：用解析密钥 + 预设视觉模型', () => {
    const chain = resolveVisionChain(base);
    expect(chain).toMatchObject({
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      apiKey: 'sk-parse',
      model: 'qwen-vl-plus',
      label: '通义千问',
    });
  });

  it('跟随无多模态供应商（DeepSeek）：不可用', () => {
    expect(resolveVisionChain({ ...base, providerId: 'deepseek' })).toBeNull();
    expect(isVisionConfigured({ ...base, providerId: 'deepseek' })).toBe(false);
  });

  it('独立视觉API：与解析供应商完全解耦（端点/密钥/模型独立）', () => {
    const chain = resolveVisionChain({
      ...base,
      providerId: 'deepseek',
      visionIndependent: true,
      visionProviderId: 'glm',
      visionApiKey: 'vk-glm',
    });
    expect(chain).toMatchObject({
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      apiKey: 'vk-glm',
      model: 'glm-4.6v-flash',
      label: '智谱 GLM',
    });
    expect(isVisionConfigured({ ...base, providerId: 'deepseek', visionIndependent: true, visionProviderId: 'glm', visionApiKey: 'vk-glm' })).toBe(true);
  });

  it('独立视觉模型名覆盖优先于预设', () => {
    const chain = resolveVisionChain({
      ...base,
      visionIndependent: true,
      visionProviderId: 'glm',
      visionApiKey: 'vk',
      visionModel: 'glm-4.6v',
    });
    expect(chain?.model).toBe('glm-4.6v');
  });

  it('独立视觉 custom：需 baseURL、模型名与密钥', () => {
    const s: Settings = {
      ...base,
      visionIndependent: true,
      visionProviderId: 'custom',
      visionCustomBaseUrl: 'https://vis.example.com/v1',
      visionModel: 'vl-model',
      visionApiKey: 'vk',
    };
    expect(resolveVisionChain(s)).toMatchObject({ baseUrl: 'https://vis.example.com/v1', model: 'vl-model' });
    expect(isVisionConfigured({ ...s, visionApiKey: '' })).toBe(false); // 缺密钥不截图，走 OCR
  });

  it('本地视觉模型：优先于独立视觉API，免密钥', () => {
    const chain = resolveVisionChain({
      ...base,
      visionIndependent: true,
      visionProviderId: 'glm',
      visionApiKey: 'vk',
      localVisionEnabled: true,
      localVisionBaseUrl: 'http://127.0.0.1:11434/v1',
      localVisionModel: 'qwen2.5vl:7b',
    });
    expect(chain).toMatchObject({
      baseUrl: 'http://127.0.0.1:11434/v1',
      apiKey: '',
      model: 'qwen2.5vl:7b',
      label: '本地视觉模型',
      local: true,
    });
  });

  it('本地视觉配置不完整：不可用', () => {
    expect(
      resolveVisionChain({ ...base, localVisionEnabled: true, localVisionBaseUrl: 'http://127.0.0.1:11434/v1', localVisionModel: '' }),
    ).toBeNull();
  });

  it('本地解析开启时：跟随链路不可用（视觉需显式接入本地/独立）', () => {
    expect(
      resolveVisionChain({ ...base, localParseEnabled: true, localParseBaseUrl: 'http://x/v1', localParseModel: 'm' }),
    ).toBeNull();
  });
});

describe('getVisionStatus（提示语与状态指示）', () => {
  it('无多模态解析模型且未接入视觉API → 明确提示无法使用', () => {
    const status = getVisionStatus({ ...base, providerId: 'deepseek' });
    expect(status.level).toBe('warn');
    expect(status.text).toContain('使用无多模态模型不接入视觉模型API无法使用');
  });

  it('原生多模态模型 → 无需接入视觉模型', () => {
    const status = getVisionStatus(base);
    expect(status.level).toBe('ok');
    expect(status.text).toContain('原生多模态模型无需接入视觉模型');
  });

  it('独立视觉API已接入 → 状态指示', () => {
    const status = getVisionStatus({
      ...base,
      providerId: 'deepseek',
      visionIndependent: true,
      visionProviderId: 'glm',
      visionApiKey: 'vk',
    });
    expect(status.level).toBe('ok');
    expect(status.text).toContain('视觉API已接入');
    expect(status.text).toContain('glm-4.6v-flash');
  });

  it('独立视觉API未配密钥 → 配置不完整提示', () => {
    const status = getVisionStatus({
      ...base,
      providerId: 'deepseek',
      visionIndependent: true,
      visionProviderId: 'glm',
      visionApiKey: '',
    });
    expect(status.level).toBe('warn');
    expect(status.text).toContain('独立视觉API配置不完整');
  });

  it('本地视觉模型已接入 → 状态指示', () => {
    const status = getVisionStatus({
      ...base,
      localVisionEnabled: true,
      localVisionBaseUrl: 'http://127.0.0.1:11434/v1',
      localVisionModel: 'qwen2.5vl:7b',
    });
    expect(status.level).toBe('ok');
    expect(status.text).toContain('本地视觉模型');
  });

  it('本地视觉模型配置不完整 → 提示补全', () => {
    const status = getVisionStatus({ ...base, localVisionEnabled: true, localVisionBaseUrl: '', localVisionModel: '' });
    expect(status.level).toBe('warn');
    expect(status.text).toContain('本地视觉模型配置不完整');
  });
});

describe('sourceLabel（来源标注）', () => {
  it('云端视觉链路带（视觉）后缀；本地视觉无后缀；解析链路 tier2 带强模型标记', () => {
    const vision = resolveVisionChain(base)!;
    expect(sourceLabel(base, vision, 1)).toBe('通义千问（视觉）');
    expect(sourceLabel(base, null, 2)).toBe('通义千问·强模型');
    expect(sourceLabel(base, null, 1)).toBe('通义千问');

    const localVision = resolveVisionChain({
      ...base,
      localVisionEnabled: true,
      localVisionBaseUrl: 'http://127.0.0.1:11434/v1',
      localVisionModel: 'qwen2.5vl:7b',
    })!;
    expect(sourceLabel(base, localVision, 2)).toBe('本地视觉模型'); // 视觉链路不分级
  });
});
