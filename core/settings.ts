import { browser } from 'wxt/browser';
import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  useThirdPartyAPI: true,
  apiType: 'qwen',
  apiKey: '',
  customEndpoint: '',
  customModel: '',
  visionEnabled: true,
  visionModel: 'qwen-vl-plus',
  enableLocalDB: true,
  isEnabled: true,
  maxRetries: 3,
};

/**
 * 读取设置。
 * 注意：API 密钥保存在 storage.local（不随浏览器账号云同步），其余保存在 storage.sync。
 */
export async function getSettings(): Promise<Settings> {
  const syncData = (await browser.storage.sync.get([
    'useThirdPartyAPI',
    'apiType',
    'enableLocalDB',
    'isEnabled',
    'maxRetries',
    'customEndpoint',
    'customModel',
    'visionEnabled',
    'visionModel',
  ])) as Record<string, unknown>;

  const localData = (await browser.storage.local.get(['apiKey'])) as Record<string, unknown>;

  return {
    useThirdPartyAPI: syncData.useThirdPartyAPI !== false,
    apiType: syncData.apiType === 'custom' ? 'custom' : 'qwen',
    apiKey: typeof localData.apiKey === 'string' ? localData.apiKey : '',
    customEndpoint: typeof syncData.customEndpoint === 'string' ? syncData.customEndpoint : '',
    customModel: typeof syncData.customModel === 'string' ? syncData.customModel : '',
    visionEnabled: syncData.visionEnabled !== false,
    visionModel:
      typeof syncData.visionModel === 'string' && syncData.visionModel
        ? syncData.visionModel
        : 'qwen-vl-plus',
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
