/**
 * 本地 Agent 运行时状态与熔断（storage.session，跨 MV3 Service Worker 重启存活）。
 *
 * 语义：
 * - unknown：尚未探测
 * - up：最近一次探测/请求成功
 * - down：最近一次失败；连续失败达阈值进入冷却（熔断），冷却期间不再尝试
 */
import { browser } from 'wxt/browser';
import type { Settings } from '../types';

const RUNTIME_KEY = 'agentRuntime';
/** 连续失败阈值：达到后暂停尝试 */
export const AGENT_FAILURE_THRESHOLD = 3;
/** 熔断冷却时长 */
export const AGENT_COOLDOWN_MS = 60_000;

export interface AgentRuntimeState {
  status: 'unknown' | 'up' | 'down';
  consecutiveFailures: number;
  lastProbeAt: number;
  cooldownUntil: number;
  lastError?: string;
}

export const DEFAULT_AGENT_RUNTIME: AgentRuntimeState = {
  status: 'unknown',
  consecutiveFailures: 0,
  lastProbeAt: 0,
  cooldownUntil: 0,
};

export async function getAgentRuntime(): Promise<AgentRuntimeState> {
  try {
    const data = (await browser.storage.session.get(RUNTIME_KEY)) as Record<string, unknown>;
    const raw = data[RUNTIME_KEY] as Partial<AgentRuntimeState> | undefined;
    if (!raw) return { ...DEFAULT_AGENT_RUNTIME };
    return {
      status: raw.status === 'up' || raw.status === 'down' ? raw.status : 'unknown',
      consecutiveFailures: typeof raw.consecutiveFailures === 'number' ? raw.consecutiveFailures : 0,
      lastProbeAt: typeof raw.lastProbeAt === 'number' ? raw.lastProbeAt : 0,
      cooldownUntil: typeof raw.cooldownUntil === 'number' ? raw.cooldownUntil : 0,
      lastError: typeof raw.lastError === 'string' ? raw.lastError : undefined,
    };
  } catch {
    // storage.session 在极老版本 Firefox 缺失：退化为「每次都探测」，不影响正确性
    return { ...DEFAULT_AGENT_RUNTIME };
  }
}

async function writeAgentRuntime(state: AgentRuntimeState): Promise<void> {
  try {
    await browser.storage.session.set({ [RUNTIME_KEY]: state });
  } catch {
    // 忽略：状态仅用于优化探测频率
  }
}

/** 成功：清空失败计数与冷却 */
export function nextStateOnSuccess(now = Date.now()): AgentRuntimeState {
  return { status: 'up', consecutiveFailures: 0, lastProbeAt: now, cooldownUntil: 0 };
}

/** 失败：累计失败次数，达阈值进入冷却 */
export function nextStateOnFailure(
  prev: AgentRuntimeState,
  message: string,
  now = Date.now(),
): AgentRuntimeState {
  const failures = prev.consecutiveFailures + 1;
  return {
    status: 'down',
    consecutiveFailures: failures,
    lastProbeAt: now,
    cooldownUntil: failures >= AGENT_FAILURE_THRESHOLD ? now + AGENT_COOLDOWN_MS : 0,
    lastError: message,
  };
}

export async function markAgentUp(): Promise<void> {
  await writeAgentRuntime(nextStateOnSuccess());
}

export async function markAgentDown(message: string): Promise<void> {
  const prev = await getAgentRuntime();
  await writeAgentRuntime(nextStateOnFailure(prev, message));
}

export async function resetAgentRuntime(): Promise<void> {
  await writeAgentRuntime({ ...DEFAULT_AGENT_RUNTIME });
}

/** 是否处于熔断冷却中 */
export function isCircuitOpen(state: AgentRuntimeState, now = Date.now()): boolean {
  return state.cooldownUntil > now;
}

/**
 * 是否需要重新探测：
 * - 未探测过
 * - 距上次探测超过健康检查间隔
 * - 冷却已结束（半开：允许一次探测）
 */
export function shouldProbe(state: AgentRuntimeState, settings: Settings, now = Date.now()): boolean {
  if (state.status === 'unknown') return true;
  if (state.cooldownUntil > 0 && state.cooldownUntil <= now) return true;
  const intervalMs = Math.max(10, settings.agentHealthCheckSec || 60) * 1000;
  return now - state.lastProbeAt >= intervalMs;
}
