import { browser } from 'wxt/browser';
import type { Settings, ProviderId } from './types';

const PROVIDER_IDS: ProviderId[] = ['qwen', 'deepseek', 'moonshot', 'custom'];

export const DEFAULT_SETTINGS: Settings = {
  useThirdPartyAPI: true,
  providerId: 'qwen',
  baseUrl: '',
  modelName: '',
  apiKey: '',
  visionEnabled: true,
  visionModel: '',
  tieredModel: true,
  enableLocalDB: true,
  isEnabled: true,
  maxRetries: 3,
};

/**
 * 读取设置。
 * 注意：API 密钥保存在 storage.local（不随浏览器账号云同步），其余保存在 storage.sync。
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
    'tieredModel',
    // 旧版字段（迁移用）
    'apiType',
    'customEndpoint',
    'customModel',
  ])) as Record<string, unknown>;

  const localData = (await browser.storage.local.get(['apiKey'])) as Record<string, unknown>;

  const providerId: ProviderId = PROVIDER_IDS.includes(syncData.providerId as ProviderId)
    ? (syncData.providerId as ProviderId)
    : syncData.apiType === 'custom'
      ? 'custom'
      : 'qwen';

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
    tieredModel: syncData.tieredModel !== false,
    enableLocalDB: syncData.enableLocalDB !== false,
    isEnabled: syncData.isEnabled !== false,
    maxRetries: typeof syncData.maxRetries === 'number' ? syncData.maxRetries : 3,
  };
}

/** 保存设置（密钥写 local，其余写 sync） */
export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const { apiKey, ...syncPatch } = patch;
  const ops: Promise<unknown>[] = [];
  if (Object.keys(syncPatch).length > 0) {
    ops.push(browser.storage.sync.set(syncPatch));
  }
  if (apiKey !== undefined) {
    ops.push(browser.storage.local.set({ apiKey }));
  }
  await Promise.all(ops);
}

/** 首次运行时写入默认设置（不覆盖已有值） */
export async function initializeSettings(): Promise<void> {
  const existing = (await browser.storage.sync.get(Object.keys(DEFAULT_SETTINGS))) as Record<string, unknown>;
  const missing: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (key === 'apiKey') continue; // 密钥不入 sync
    if (!(key in existing)) missing[key] = value;
  }
  if (Object.keys(missing).length > 0) {
    await browser.storage.sync.set(missing);
  }
}
