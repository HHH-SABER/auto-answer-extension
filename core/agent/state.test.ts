import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AGENT_COOLDOWN_MS,
  AGENT_FAILURE_THRESHOLD,
  DEFAULT_AGENT_RUNTIME,
  getAgentRuntime,
  isCircuitOpen,
  markAgentDown,
  markAgentUp,
  nextStateOnFailure,
  nextStateOnSuccess,
  resetAgentRuntime,
  shouldProbe,
  type AgentRuntimeState,
} from './state';
import type { Settings } from '../types';

const sessionStore = vi.hoisted(() => {
  const data: Record<string, unknown> = {};
  return {
    data,
    get: vi.fn(async (keys: string | string[]) => {
      const list = typeof keys === 'string' ? [keys] : keys;
      const out: Record<string, unknown> = {};
      for (const k of list) if (k in data) out[k] = data[k];
      return out;
    }),
    set: vi.fn(async (obj: Record<string, unknown>) => {
      Object.assign(data, structuredClone(obj));
    }),
  };
});

vi.mock('wxt/browser', () => ({ browser: { storage: { session: sessionStore } } }));

function makeSettings(patch: Partial<Settings> = {}): Settings {
  return { agentHealthCheckSec: 60, ...patch } as Settings;
}

beforeEach(() => {
  for (const k of Object.keys(sessionStore.data)) delete sessionStore.data[k];
  sessionStore.get.mockClear();
  sessionStore.set.mockClear();
});

describe('熔断状态机（纯函数）', () => {
  it('成功后清空失败计数与冷却', () => {
    const state = nextStateOnSuccess(1000);
    expect(state).toEqual({ status: 'up', consecutiveFailures: 0, lastProbeAt: 1000, cooldownUntil: 0 });
  });

  it('未达阈值不进入冷却', () => {
    const state = nextStateOnFailure(DEFAULT_AGENT_RUNTIME, 'boom', 1000);
    expect(state.status).toBe('down');
    expect(state.consecutiveFailures).toBe(1);
    expect(state.cooldownUntil).toBe(0);
    expect(isCircuitOpen(state, 1000)).toBe(false);
  });

  it('连续失败达阈值进入冷却', () => {
    let state: AgentRuntimeState = DEFAULT_AGENT_RUNTIME;
    for (let i = 0; i < AGENT_FAILURE_THRESHOLD; i++) state = nextStateOnFailure(state, 'boom', 1000);
    expect(state.cooldownUntil).toBe(1000 + AGENT_COOLDOWN_MS);
    expect(isCircuitOpen(state, 1000)).toBe(true);
    expect(isCircuitOpen(state, 1000 + AGENT_COOLDOWN_MS + 1)).toBe(false);
  });
});

describe('持久化与探测时机', () => {
  it('默认状态为 unknown 且需要探测', async () => {
    const state = await getAgentRuntime();
    expect(state).toEqual(DEFAULT_AGENT_RUNTIME);
    expect(shouldProbe(state, makeSettings())).toBe(true);
  });

  it('markAgentUp/markAgentDown 写入 storage.session', async () => {
    await markAgentUp();
    expect((await getAgentRuntime()).status).toBe('up');

    await markAgentDown('连接被拒绝');
    const state = await getAgentRuntime();
    expect(state.status).toBe('down');
    expect(state.lastError).toBe('连接被拒绝');
  });

  it('健康检查间隔内不重复探测', async () => {
    await markAgentUp();
    const now = Date.now();
    const state = { ...(await getAgentRuntime()), lastProbeAt: now };
    expect(shouldProbe(state, makeSettings({ agentHealthCheckSec: 60 }), now + 1000)).toBe(false);
    expect(shouldProbe(state, makeSettings({ agentHealthCheckSec: 60 }), now + 61_000)).toBe(true);
  });

  it('冷却结束后允许半开探测', () => {
    const state: AgentRuntimeState = {
      status: 'down',
      consecutiveFailures: 3,
      lastProbeAt: 1000,
      cooldownUntil: 2000,
    };
    expect(shouldProbe(state, makeSettings({ agentHealthCheckSec: 9999 }), 2001)).toBe(true);
  });

  it('resetAgentRuntime 恢复默认', async () => {
    await markAgentDown('x');
    await resetAgentRuntime();
    expect(await getAgentRuntime()).toEqual(DEFAULT_AGENT_RUNTIME);
  });

  it('storage.session 不可用时降级为默认状态', async () => {
    sessionStore.get.mockRejectedValueOnce(new Error('no session storage'));
    expect(await getAgentRuntime()).toEqual(DEFAULT_AGENT_RUNTIME);
  });
});
