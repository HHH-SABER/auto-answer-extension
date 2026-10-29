/**
 * Agent 传输工厂与调用编排。
 *
 * 适配器注册表：新增后端（含后续 DSH）= 实现 AgentTransport + registerAgentTransport。
 * 内置：http-sse（background fetch 流）、ws（offscreen 长连接代理）。
 */
import type { Settings } from '../types';
import type { AgentAnswer, AgentEvent, AgentProbeResult, AgentRequest, AgentTransport } from './protocol';
import { resolveAgentConfig, type AgentConfig } from './config';
import { createHttpSseTransport } from './transport/http-sse';
import { createWsTransport } from './transport/ws';
import {
  getAgentRuntime,
  isCircuitOpen,
  markAgentDown,
  markAgentUp,
  shouldProbe,
} from './state';
import { AgentError, classifyError } from './errors';

export type AgentTransportFactory = (config: AgentConfig) => AgentTransport;

const registry = new Map<string, AgentTransportFactory>();

/** 注册传输适配器（DSH 等后续实现调用此函数即可接入） */
export function registerAgentTransport(id: string, factory: AgentTransportFactory): void {
  registry.set(id, factory);
}

registerAgentTransport('http-sse', createHttpSseTransport);
registerAgentTransport('ws', createWsTransport);

/** 列出已注册的传输方式（设置页渲染选项用） */
export function listAgentTransports(): string[] {
  return [...registry.keys()];
}

// 传输实例按「传输方式 + 端点 + 令牌」缓存，避免 WS 每次请求重连
let cached: { key: string; transport: AgentTransport } | null = null;

function transportFor(config: AgentConfig): AgentTransport {
  const key = `${config.transport}|${config.endpoint}|${config.token}`;
  if (cached?.key === key) return cached.transport;
  const factory = registry.get(config.transport) ?? registry.get('http-sse')!;
  cached?.transport.dispose();
  const transport = factory(config);
  cached = { key, transport };
  return transport;
}

/** 释放缓存的连接（设置变更 / 扩展卸载时调用） */
export function disposeAgentTransport(): void {
  cached?.transport.dispose();
  cached = null;
}

/**
 * 强制探测一次并把结果写入运行时状态（设置页「测试连接」用）。
 * 未配置返回 null。
 */
export async function probeAgent(settings: Settings): Promise<AgentProbeResult | null> {
  const config = resolveAgentConfig(settings);
  if (!config) return null;
  const result = await transportFor(config).probe();
  if (result.ok) await markAgentUp();
  else await markAgentDown(result.detail ?? '健康探测失败');
  return result;
}

/**
 * 确保 Agent 可用（必要时探测）。
 * 熔断冷却中直接返回 false，避免每次请求都等超时。
 */
export async function ensureAgentReady(settings: Settings, options: { force?: boolean } = {}): Promise<boolean> {
  const config = resolveAgentConfig(settings);
  if (!config) return false;

  const state = await getAgentRuntime();
  if (!options.force && isCircuitOpen(state)) return false;
  if (!options.force && !shouldProbe(state, settings)) return state.status === 'up';

  const probe = await probeAgent(settings);
  return probe?.ok === true;
}

/**
 * 单题请求本地 Agent。
 * 失败时写熔断状态并抛出 AgentError（业务层据 kind 决策是否回退云端）。
 */
export async function askAgent(
  settings: Settings,
  req: AgentRequest,
  onEvent: (event: AgentEvent) => void,
  signal?: AbortSignal,
): Promise<AgentAnswer> {
  const config = resolveAgentConfig(settings);
  if (!config) {
    throw new AgentError({ kind: 'config', message: '本地 Agent 未启用或端点未配置', retryable: false });
  }
  if (!(await ensureAgentReady(settings))) {
    const state = await getAgentRuntime();
    throw new AgentError({
      kind: 'network',
      message: state.lastError
        ? `本地 Agent 不可用：${state.lastError}`
        : `本地 Agent 不可用，请检查 ${config.endpoint} 是否已启动`,
      retryable: true,
    });
  }

  const transport = transportFor(config);
  try {
    const answer = await transport.ask(req, onEvent, signal);
    await markAgentUp();
    return answer;
  } catch (err) {
    const classified = err instanceof AgentError ? err : new AgentError(classifyError(err));
    // 用户主动取消不计入熔断
    if (classified.kind !== 'aborted') await markAgentDown(classified.message);
    throw classified;
  }
}
