/**
 * Agent 配置解析（纯函数，无 SDK / 无浏览器依赖，可被 content 脚本安全引用）。
 * 与 core/chains.ts 同风格：只做配置归一化，不做网络请求。
 */
import type { Settings } from '../types';

export interface AgentConfig {
  endpoint: string;
  token: string;
  transport: 'http-sse' | 'ws';
  timeoutMs: number;
}

/** 是否已启用且配置完整（地址非空即可，健康状态由运行时探测决定） */
export function isAgentConfigured(settings: Settings): boolean {
  if (!settings.agentEnabled) return false;
  if (settings.agentMode === 'off') return false;
  return typeof settings.agentEndpoint === 'string' && settings.agentEndpoint.trim().length > 0;
}

/** 解析可用配置；不完整返回 null */
export function resolveAgentConfig(settings: Settings): AgentConfig | null {
  if (!isAgentConfigured(settings)) return null;
  return {
    endpoint: settings.agentEndpoint.trim(),
    token: settings.agentToken ?? '',
    transport: settings.agentTransport === 'ws' ? 'ws' : 'http-sse',
    timeoutMs: settings.agentTimeoutMs > 0 ? settings.agentTimeoutMs : 60_000,
  };
}
