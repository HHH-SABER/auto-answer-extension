import { browser } from 'wxt/browser';
import type { Settings, ProviderId } from './types';
import { isAgentConfigured } from './agent/config';

const PROVIDER_IDS: ProviderId[] = ['qwen', 'deepseek', 'moonshot', 'glm', 'custom'];
const AGENT_MODES: Settings['agentMode'][] = ['off', 'fallback', 'preferred', 'only'];

export const DEFAULT_SETTINGS: Settings = {
  useThirdPartyAPI: true,
  providerId: 'qwen',
  baseUrl: '',
  modelName: '',
  apiKey: '',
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
  maxRetries: 3,
  agentEnabled: false,
  agentMode: 'fallback',
  agentTransport: 'http-sse',
  agentEndpoint: 'http://127.0.0.1:8765',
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

/**
 * 读取设置。
 * 注意：API 密钥（解析与视觉）保存在 storage.local（不随浏览器账号云同步），其余保存在 storage.sync。
 * 迁移：旧版 apiType/customEndpoint/customModel → providerId/baseUrl/modelName。
 */
export async function getSettings(): Promise<Settings> {
  const syncData = (await browser.storage.sync.get([
    'useThirdPartyAPI',
    'providerId',
    'enableLocalDB',
    'isEnabled',
    'maxRetries',
    'baseUrl',
    'modelName',
    'visionEnabled',
    'visionModel',
    'visionIndependent',
    'visionProviderId',
    'visionCustomBaseUrl',
    'localParseEnabled',
    'localParseBaseUrl',
    'localParseModel',
    'localVisionEnabled',
    'localVisionBaseUrl',
    'localVisionModel',
    'tieredModel',
    'agentEnabled',
    'agentMode',
    'agentTransport',
    'agentEndpoint',
    'agentTimeoutMs',
    'agentHealthCheckSec',
    'videoControlEnabled',
    'videoDefaultRate',
    'videoRateStep',
    'videoAutoNext',
    'videoKeepPlaying',
    'videoResumeAcrossPages',
    'videoShowOverlay',
    // 旧版字段（迁移用）
    'apiType',
    'customEndpoint',
    'customModel',
  ])) as Record<string, unknown>;

  const localData = (await browser.storage.local.get(['apiKey', 'visionApiKey', 'agentToken'])) as Record<
    string,
    unknown
  >;

  const providerId: ProviderId = PROVIDER_IDS.includes(syncData.providerId as ProviderId)
    ? (syncData.providerId as ProviderId)
    : syncData.apiType === 'custom'
      ? 'custom'
      : 'qwen';

  const visionProviderId: ProviderId = PROVIDER_IDS.includes(syncData.visionProviderId as ProviderId)
    ? (syncData.visionProviderId as ProviderId)
    : 'glm';

  const baseUrl =
    typeof syncData.baseUrl === 'string' && syncData.baseUrl
      ? syncData.baseUrl
      : syncData.apiType === 'custom' && typeof syncData.customEndpoint === 'string'
        ? syncData.customEndpoint
        : '';

  const modelName =
    typeof syncData.modelName === 'string' && syncData.modelName
      ? syncData.modelName
      : syncData.apiType === 'custom' && typeof syncData.customModel === 'string'
        ? syncData.customModel
        : '';

  return {
    useThirdPartyAPI: syncData.useThirdPartyAPI !== false,
    providerId,
    baseUrl,
    modelName,
    apiKey: typeof localData.apiKey === 'string' ? localData.apiKey : '',
    visionEnabled: syncData.visionEnabled !== false,
    visionModel: typeof syncData.visionModel === 'string' ? syncData.visionModel : '',
    visionIndependent: syncData.visionIndependent === true,
    visionProviderId,
    visionCustomBaseUrl: typeof syncData.visionCustomBaseUrl === 'string' ? syncData.visionCustomBaseUrl : '',
    visionApiKey: typeof localData.visionApiKey === 'string' ? localData.visionApiKey : '',
    localParseEnabled: syncData.localParseEnabled === true,
    localParseBaseUrl: typeof syncData.localParseBaseUrl === 'string' ? syncData.localParseBaseUrl : '',
    localParseModel: typeof syncData.localParseModel === 'string' ? syncData.localParseModel : '',
    localVisionEnabled: syncData.localVisionEnabled === true,
    localVisionBaseUrl: typeof syncData.localVisionBaseUrl === 'string' ? syncData.localVisionBaseUrl : '',
    localVisionModel: typeof syncData.localVisionModel === 'string' ? syncData.localVisionModel : '',
    tieredModel: syncData.tieredModel !== false,
    enableLocalDB: syncData.enableLocalDB !== false,
    isEnabled: syncData.isEnabled !== false,
    maxRetries: typeof syncData.maxRetries === 'number' ? syncData.maxRetries : 3,
    agentEnabled: syncData.agentEnabled === true,
    agentMode: AGENT_MODES.includes(syncData.agentMode as Settings['agentMode'])
      ? (syncData.agentMode as Settings['agentMode'])
      : 'fallback',
    agentTransport: syncData.agentTransport === 'ws' ? 'ws' : 'http-sse',
    agentEndpoint:
      typeof syncData.agentEndpoint === 'string' && syncData.agentEndpoint
        ? syncData.agentEndpoint
        : DEFAULT_SETTINGS.agentEndpoint,
    agentToken: typeof localData.agentToken === 'string' ? localData.agentToken : '',
    agentTimeoutMs:
      typeof syncData.agentTimeoutMs === 'number' && syncData.agentTimeoutMs > 0
        ? syncData.agentTimeoutMs
        : DEFAULT_SETTINGS.agentTimeoutMs,
    agentHealthCheckSec:
      typeof syncData.agentHealthCheckSec === 'number' && syncData.agentHealthCheckSec > 0
        ? syncData.agentHealthCheckSec
        : DEFAULT_SETTINGS.agentHealthCheckSec,
    videoControlEnabled: syncData.videoControlEnabled !== false,
    videoDefaultRate:
      typeof syncData.videoDefaultRate === 'number' && syncData.videoDefaultRate > 0
        ? syncData.videoDefaultRate
        : 1,
    videoRateStep:
      typeof syncData.videoRateStep === 'number' && syncData.videoRateStep > 0
        ? syncData.videoRateStep
        : 0.25,
    videoAutoNext: syncData.videoAutoNext !== false,
    videoKeepPlaying: syncData.videoKeepPlaying !== false,
    videoResumeAcrossPages: syncData.videoResumeAcrossPages !== false,
    videoShowOverlay: syncData.videoShowOverlay !== false,
  };
}

/**
 * 是否具备「任何可用的答题后端」。
 * 集中判定的原因：该判断原先在 background/content 中重复三份，接入 Agent 后极易漏改。
 */
export function isAnsweringEnabled(settings: Settings): boolean {
  return (
    settings.useThirdPartyAPI ||
    settings.localParseEnabled ||
    settings.localVisionEnabled ||
    isAgentConfigured(settings)
  );
}

/** 保存设置（密钥写 local，其余写 sync） */
export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const { apiKey, visionApiKey, agentToken, ...syncPatch } = patch;
  const ops: Promise<unknown>[] = [];
  if (Object.keys(syncPatch).length > 0) {
    ops.push(browser.storage.sync.set(syncPatch));
  }
  const localPatch: Record<string, string> = {};
  if (apiKey !== undefined) localPatch.apiKey = apiKey;
  if (visionApiKey !== undefined) localPatch.visionApiKey = visionApiKey;
  if (agentToken !== undefined) localPatch.agentToken = agentToken;
  if (Object.keys(localPatch).length > 0) {
    ops.push(browser.storage.local.set(localPatch));
  }
  await Promise.all(ops);
}

/** 首次运行时写入默认设置（不覆盖已有值） */
export async function initializeSettings(): Promise<void> {
  const existing = (await browser.storage.sync.get(Object.keys(DEFAULT_SETTINGS))) as Record<string, unknown>;
  const missing: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (key === 'apiKey' || key === 'visionApiKey' || key === 'agentToken') continue; // 密钥不入 sync
    if (!(key in existing)) missing[key] = value;
  }
  if (Object.keys(missing).length > 0) {
    await browser.storage.sync.set(missing);
  }
}
