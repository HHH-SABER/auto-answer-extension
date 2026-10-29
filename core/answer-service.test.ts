import { describe, expect, it, vi } from 'vitest';
import { askAnswer, planBackends } from './answer-service';
import type { AnswerResult, Settings } from './types';

function makeSettings(patch: Partial<Settings> = {}): Settings {
  return {
    useThirdPartyAPI: true,
    providerId: 'qwen',
    baseUrl: '',
    modelName: '',
    apiKey: 'k',
    localParseEnabled: false,
    localParseBaseUrl: '',
    localParseModel: '',
    localVisionEnabled: false,
    localVisionBaseUrl: '',
    localVisionModel: '',
    agentEnabled: true,
    agentMode: 'fallback',
    agentTransport: 'http-sse',
    agentEndpoint: 'http://127.0.0.1:8765',
    agentToken: '',
    agentTimeoutMs: 1000,
    agentHealthCheckSec: 60,
    ...patch,
  } as Settings;
}

const opts = { question: '1+1=?', options: ['1', '2'] };
const cloudOk: AnswerResult = { answer: '2', explanation: '云端', source: '通义千问' };
const agentOk: AnswerResult = { answer: '2', explanation: '本地', source: '本地 Agent' };

function httpError(status: number): Error {
  return Object.assign(new Error(`HTTP ${status}`), { statusCode: status });
}

describe('后端选择（planBackends）', () => {
  it('云端可用 + fallback → 云端优先，Agent 兜底', () => {
    expect(planBackends(makeSettings(), true, true)).toEqual(['cloud', 'agent']);
  });

  it('云端未配置 + fallback → 直接用 Agent', () => {
    expect(planBackends(makeSettings(), false, true)).toEqual(['agent']);
  });

  it('preferred → Agent 优先，云端兜底', () => {
    expect(planBackends(makeSettings({ agentMode: 'preferred' }), true, true)).toEqual(['agent', 'cloud']);
  });

  it('only → 仅 Agent（即使云端可用）', () => {
    expect(planBackends(makeSettings({ agentMode: 'only' }), true, true)).toEqual(['agent']);
  });

  it('Agent 未启用 → 仅云端', () => {
    expect(planBackends(makeSettings({ agentEnabled: false }), true, false)).toEqual(['cloud']);
  });

  it('mode=off → 视为未启用', () => {
    expect(planBackends(makeSettings({ agentMode: 'off' }), true, true)).toEqual(['cloud']);
  });

  it('两端都不可用 → 空计划', () => {
    expect(planBackends(makeSettings(), false, false)).toEqual([]);
  });
});

describe('降级矩阵（askAnswer）', () => {
  it('云端网络错误 → 降级到 Agent', async () => {
    const cloud = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const agent = vi.fn().mockResolvedValue(agentOk);

    const result = await askAnswer(makeSettings(), opts, { cloud, agent });

    expect(result.source).toBe('本地 Agent');
    expect(cloud).toHaveBeenCalledTimes(1);
    expect(agent).toHaveBeenCalledTimes(1);
  });

  it('云端 401 → 降级到 Agent', async () => {
    const cloud = vi.fn().mockRejectedValue(httpError(401));
    const agent = vi.fn().mockResolvedValue(agentOk);

    const result = await askAnswer(makeSettings(), opts, { cloud, agent });
    expect(result.source).toBe('本地 Agent');
  });

  it('云端成功 → 不调用 Agent', async () => {
    const cloud = vi.fn().mockResolvedValue(cloudOk);
    const agent = vi.fn();

    const result = await askAnswer(makeSettings(), opts, { cloud, agent });
    expect(result.source).toBe('通义千问');
    expect(agent).not.toHaveBeenCalled();
  });

  it('用户取消 → 不降级', async () => {
    const cloud = vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError'));
    const agent = vi.fn();

    await expect(askAnswer(makeSettings(), opts, { cloud, agent })).rejects.toThrow();
    expect(agent).not.toHaveBeenCalled();
  });

  it('preferred：Agent 失败 → 回退云端', async () => {
    const cloud = vi.fn().mockResolvedValue(cloudOk);
    const agent = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await askAnswer(makeSettings({ agentMode: 'preferred' }), opts, { cloud, agent });
    expect(result.source).toBe('通义千问');
  });

  it('only：Agent 失败直接抛错，不回退云端', async () => {
    const cloud = vi.fn();
    const agent = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(askAnswer(makeSettings({ agentMode: 'only' }), opts, { cloud, agent })).rejects.toThrow(
      /Failed to fetch/,
    );
    expect(cloud).not.toHaveBeenCalled();
  });

  it('云端失败且 Agent 也失败 → 抛出最后一个错误', async () => {
    const cloud = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const agent = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(askAnswer(makeSettings(), opts, { cloud, agent })).rejects.toThrow(/Failed to fetch/);
  });

  it('降级时通过 onDelta 通知阶段', async () => {
    const cloud = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const agent = vi.fn().mockResolvedValue(agentOk);
    const onDelta = vi.fn();

    await askAnswer(makeSettings(), { ...opts, onDelta }, { cloud, agent });
    expect(onDelta).toHaveBeenCalledWith({ stage: 'fallback:agent' });
  });

  it('两端都未配置 → 配置错误提示', async () => {
    const settings = makeSettings({
      apiKey: '',
      agentEnabled: false,
    });
    await expect(askAnswer(settings, opts)).rejects.toThrow(/未配置可用的答题后端/);
  });
});
