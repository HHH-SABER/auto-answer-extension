import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, getSettings, initializeSettings, saveSettings } from './settings';

/**
 * 设置持久化契约（storage.sync 存配置 / storage.local 存密钥）。
 * mock wxt/browser 双存储区，验证本地模型配置等字段的保存与读回。
 */
const stores = vi.hoisted(() => {
  const makeArea = () => {
    const data: Record<string, unknown> = {};
    return {
      data,
      get: vi.fn(async (keys: string | string[] | Record<string, unknown> | null) => {
        if (keys === null) return { ...data };
        const keyList =
          typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
        const out: Record<string, unknown> = {};
        for (const k of keyList) if (k in data) out[k] = data[k];
        return out;
      }),
      set: vi.fn(async (obj: Record<string, unknown>) => {
        Object.assign(data, structuredClone(obj));
      }),
    };
  };
  return { sync: makeArea(), local: makeArea() };
});

vi.mock('wxt/browser', () => ({
  browser: { storage: { sync: stores.sync, local: stores.local } },
}));

beforeEach(() => {
  for (const area of [stores.sync, stores.local]) {
    for (const k of Object.keys(area.data)) delete area.data[k];
    area.get.mockClear();
    area.set.mockClear();
  }
});

describe('initializeSettings（首次运行默认值）', () => {
  it('空存储写入全部默认值；密钥不入 sync', async () => {
    await initializeSettings();

    const written = stores.sync.data;
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      if (key === 'apiKey' || key === 'visionApiKey' || key === 'agentToken') continue;
      expect(written[key]).toEqual(value);
    }
    expect(written.apiKey).toBeUndefined();
    expect(written.visionApiKey).toBeUndefined();
    expect(written.agentToken).toBeUndefined();
  });

  it('已有值不覆盖（不重置用户配置）', async () => {
    stores.sync.data.providerId = 'glm';
    stores.sync.data.localParseEnabled = true;
    await initializeSettings();

    expect(stores.sync.data.providerId).toBe('glm');
    expect(stores.sync.data.localParseEnabled).toBe(true);
    // 缺失的键仍补默认
    expect(stores.sync.data.localVisionEnabled).toBe(false);
  });
});

describe('getSettings（读取与迁移）', () => {
  it('空存储返回默认设置，密钥为空串', async () => {
    const s = await getSettings();
    expect(s).toEqual({ ...DEFAULT_SETTINGS, apiKey: '', visionApiKey: '' });
  });

  it('旧版字段迁移：apiType/customEndpoint/customModel → providerId/baseUrl/modelName', async () => {
    stores.sync.data.apiType = 'custom';
    stores.sync.data.customEndpoint = 'https://legacy.example.com/v1';
    stores.sync.data.customModel = 'legacy-model';

    const s = await getSettings();
    expect(s.providerId).toBe('custom');
    expect(s.baseUrl).toBe('https://legacy.example.com/v1');
    expect(s.modelName).toBe('legacy-model');
  });

  it('非法 providerId 回退 qwen', async () => {
    stores.sync.data.providerId = 'not-a-provider';
    expect((await getSettings()).providerId).toBe('qwen');
  });
});

describe('saveSettings + getSettings（保存读回契约）', () => {
  it('本地模型配置保存后完整读回（存 storage.sync）', async () => {
    await saveSettings({
      localParseEnabled: true,
      localParseBaseUrl: 'http://127.0.0.1:11434/v1',
      localParseModel: 'qwen2.5:7b',
      localVisionEnabled: true,
      localVisionBaseUrl: 'http://127.0.0.1:1234/v1',
      localVisionModel: 'qwen2.5vl:7b',
    });

    const s = await getSettings();
    expect(s.localParseEnabled).toBe(true);
    expect(s.localParseBaseUrl).toBe('http://127.0.0.1:11434/v1');
    expect(s.localParseModel).toBe('qwen2.5:7b');
    expect(s.localVisionEnabled).toBe(true);
    expect(s.localVisionBaseUrl).toBe('http://127.0.0.1:1234/v1');
    expect(s.localVisionModel).toBe('qwen2.5vl:7b');
    // 本地模型字段在 sync 区
    expect(stores.sync.data.localParseBaseUrl).toBe('http://127.0.0.1:11434/v1');
  });

  it('密钥拆分存储：apiKey/visionApiKey 落 storage.local，不入 sync', async () => {
    await saveSettings({ apiKey: 'sk-parse', visionApiKey: 'sk-vision' });

    expect(stores.local.data.apiKey).toBe('sk-parse');
    expect(stores.local.data.visionApiKey).toBe('sk-vision');
    expect(stores.sync.data.apiKey).toBeUndefined();
    expect(stores.sync.data.visionApiKey).toBeUndefined();

    const s = await getSettings();
    expect(s.apiKey).toBe('sk-parse');
    expect(s.visionApiKey).toBe('sk-vision');
  });

  it('只写传入键：未传 isEnabled 时已有开关状态不被覆盖', async () => {
    stores.sync.data.isEnabled = false; // 用户已通过 Alt+S 禁用
    await saveSettings({ providerId: 'glm', localParseModel: 'm' });

    expect(stores.sync.data.isEnabled).toBe(false);
    expect(stores.sync.data.providerId).toBe('glm');
    expect((await getSettings()).isEnabled).toBe(false);
  });

  it('未传密钥时已存密钥不被清空', async () => {
    stores.local.data.apiKey = 'sk-keep';
    await saveSettings({ modelName: 'm' });

    expect(stores.local.data.apiKey).toBe('sk-keep');
    expect((await getSettings()).apiKey).toBe('sk-keep');
  });
});
