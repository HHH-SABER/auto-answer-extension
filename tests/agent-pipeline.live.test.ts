import { describe, expect, it, vi } from 'vitest';
import type { Settings } from '../core/types';

/**
 * 端到端联调：answer-service → agent 工厂 → 健康探测 → HTTP+SSE → 本地服务端。
 * 需先启动 tools/local-agent-server.mjs：
 *   AGENT_E2E=1 npx vitest run tests/agent-pipeline.live.test.ts
 */
const ENABLED = process.env.AGENT_E2E === '1';

const store = vi.hoisted(() => {
  const make = () => {
    const data: Record<string, unknown> = {};
    return {
      data,
      get: async (keys: string | string[]) => {
        const list = typeof keys === 'string' ? [keys] : keys;
        const out: Record<string, unknown> = {};
        for (const k of list) if (k in data) out[k] = data[k];
        return out;
      },
      set: async (obj: Record<string, unknown>) => {
        Object.assign(data, structuredClone(obj));
      },
    };
  };
  return { sync: make(), local: make(), session: make() };
});

vi.mock('wxt/browser', () => ({
  browser: {
    storage: { sync: store.sync, local: store.local, session: store.session },
    i18n: { getUILanguage: () => 'zh-CN' },
  },
}));

function makeSettings(patch: Partial<Settings> = {}): Settings {
  return {
    useThirdPartyAPI: false,
    providerId: 'qwen',
    baseUrl: '',
    modelName: '',
    apiKey: '',
    visionEnabled: false,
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
    enableLocalDB: false,
    isEnabled: true,
    maxRetries: 0,
    agentEnabled: true,
    agentMode: 'only',
    agentTransport: 'http-sse',
    agentEndpoint: process.env.AGENT_ENDPOINT ?? 'http://127.0.0.1:8765',
    agentToken: '',
    agentTimeoutMs: 15_000,
    agentHealthCheckSec: 60,
    videoControlEnabled: false,
    videoDefaultRate: 1,
    videoRateStep: 0.25,
    videoAutoNext: false,
    videoKeepPlaying: false,
    videoResumeAcrossPages: false,
    videoShowOverlay: false,
    ...patch,
  };
}

describe.skipIf(!ENABLED)('本地 Agent 端到端（answer-service 全链路）', () => {
  it('仅启用本地 Agent 时返回答案并标注来源', async () => {
    const { askAnswer } = await import('../core/answer-service');
    const deltas: string[] = [];

    const result = await askAnswer(makeSettings(), {
      question: '3+4=?',
      options: ['6', '7', '8'],
      onDelta: (partial) => {
        if (partial.explanation) deltas.push(partial.explanation);
      },
    });

    expect(result.answer).toBe('7');
    expect(result.source).toBe('本地 Agent');
    expect(result.explanation.length).toBeGreaterThan(0);
    expect(deltas.length).toBeGreaterThan(0); // 流式增量确实到达上层
  }, 25_000);

  it('云端未配置 + fallback 模式 → 自动使用本地 Agent', async () => {
    const { askAnswer } = await import('../core/answer-service');
    const result = await askAnswer(makeSettings({ agentMode: 'fallback' }), {
      question: '5+5=?',
      options: ['9', '10'],
    });
    expect(result.source).toBe('本地 Agent');
  }, 25_000);

  it('服务不可达时给出可读错误（不静默成功）', async () => {
    const { askAnswer } = await import('../core/answer-service');
    await expect(
      askAnswer(makeSettings({ agentEndpoint: 'http://127.0.0.1:1' }), {
        question: '1+1=?',
        options: ['1', '2'],
      }),
    ).rejects.toThrow(/本地 Agent/);
  }, 20_000);
});
