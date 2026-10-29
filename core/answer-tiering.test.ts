import { describe, expect, it, vi } from 'vitest';
import { resolveWithTiering } from './answer-tiering';
import type { Settings } from './types';
import { PROVIDER_PRESETS, type ProviderResult } from './providers';

function makeSettings(patch: Partial<Settings> = {}): Settings {
  return {
    useThirdPartyAPI: true,
    providerId: 'qwen',
    baseUrl: '',
    modelName: '',
    apiKey: 'k',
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
    ...patch,
  };
}

function result(answer: string, source = '通义千问'): ProviderResult {
  return { answer, explanation: '解析', source };
}

const OPTIONS = ['A. 选项一', 'B. 选项二', 'C. 选项三', 'D. 选项四'];

describe('resolveWithTiering（D2 分级模型编排）', () => {
  it('一级结果与选项一致 → 不升级，tier2 不被调用', async () => {
    const askTier2 = vi.fn().mockResolvedValue(result('B'));
    const r = await resolveWithTiering(
      makeSettings(),
      OPTIONS,
      () => Promise.resolve(result('A')),
      askTier2,
    );
    expect(r.answer).toBe('A');
    expect(r.lowConfidence).toBeUndefined();
    expect(askTier2).not.toHaveBeenCalled();
  });

  it('一级低置信且分级开启 → 升级强模型；二级一致 → 采用二级结果', async () => {
    const askTier1 = vi.fn().mockResolvedValue(result('X', '通义千问'));
    const askTier2 = vi.fn().mockResolvedValue(result('B', '通义千问·强模型'));
    const r = await resolveWithTiering(makeSettings(), OPTIONS, askTier1, askTier2);
    expect(askTier2).toHaveBeenCalledTimes(1);
    expect(r.answer).toBe('B');
    expect(r.source).toBe('通义千问·强模型');
    expect(r.lowConfidence).toBeUndefined();
  });

  it('二级也不一致 → 保留一级结果并标记低置信', async () => {
    const r = await resolveWithTiering(
      makeSettings(),
      OPTIONS,
      () => Promise.resolve(result('X')),
      () => Promise.resolve(result('Y')),
    );
    expect(r.answer).toBe('X');
    expect(r.lowConfidence).toBe(true);
  });

  it('tieredModel 关闭 → 不升级，直接返回一级低置信结果', async () => {
    const askTier2 = vi.fn();
    const r = await resolveWithTiering(
      makeSettings({ tieredModel: false }),
      OPTIONS,
      () => Promise.resolve(result('X')),
      askTier2,
    );
    expect(askTier2).not.toHaveBeenCalled();
    expect(r.answer).toBe('X');
    expect(r.lowConfidence).toBe(true);
  });

  it('自定义供应商无预设强模型 → 不升级', async () => {
    const askTier2 = vi.fn();
    const r = await resolveWithTiering(
      makeSettings({ providerId: 'custom', baseUrl: 'https://api.x.com/v1' }),
      OPTIONS,
      () => Promise.resolve(result('X', '第三方API')),
      askTier2,
    );
    expect(askTier2).not.toHaveBeenCalled();
    expect(r.lowConfidence).toBe(true);
  });

  it('用户 modelName 覆盖等于强模型名 → 无可用升级，不调 tier2', async () => {
    const askTier2 = vi.fn();
    const r = await resolveWithTiering(
      makeSettings({ modelName: 'qwen-max' }),
      OPTIONS,
      () => Promise.resolve(result('X')),
      askTier2,
    );
    expect(askTier2).not.toHaveBeenCalled();
    expect(r.lowConfidence).toBe(true);
  });

  it('二级请求抛错 → 保留一级结果且不向外抛', async () => {
    const askTier2 = vi.fn().mockRejectedValue(new Error('boom'));
    const r = await resolveWithTiering(
      makeSettings(),
      OPTIONS,
      () => Promise.resolve(result('X')),
      askTier2,
    );
    expect(r.answer).toBe('X');
    expect(r.lowConfidence).toBe(true);
  });

  it('一致性校验可注入（测试替身演示）', async () => {
    const alwaysInconsistent = vi.fn().mockReturnValue({ consistent: false, reason: 'mock' });
    const askTier2 = vi.fn().mockResolvedValue(result('B'));
    const r = await resolveWithTiering(
      makeSettings(),
      OPTIONS,
      () => Promise.resolve(result('A')),
      askTier2,
      alwaysInconsistent,
    );
    expect(alwaysInconsistent).toHaveBeenCalledTimes(2); // 一级 + 二级各校验一次
    expect(r.answer).toBe('A'); // 二级也不"一致" → 回退一级
    expect(r.lowConfidence).toBe(true);
  });

  it('预设契约：qwen plus→max，deepseek chat→reasoner，glm flash→5.3，custom 无强模型', () => {
    expect(PROVIDER_PRESETS.qwen.model).toBe('qwen-plus');
    expect(PROVIDER_PRESETS.qwen.strongModel).toBe('qwen-max');
    expect(PROVIDER_PRESETS.deepseek.model).toBe('deepseek-chat');
    expect(PROVIDER_PRESETS.deepseek.strongModel).toBe('deepseek-reasoner');
    expect(PROVIDER_PRESETS.glm.model).toBe('glm-4.7-flash');
    expect(PROVIDER_PRESETS.glm.strongModel).toBe('glm-5.3');
    expect(PROVIDER_PRESETS.custom.strongModel).toBe('');
  });
});
