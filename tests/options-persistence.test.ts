// @vitest-environment jsdom
/**
 * 集成测试：options 页设置持久化链路（v1.11.1 回归防护）。
 *
 * 与 core/settings.test.ts（存储层契约单测）互补，本文件驱动真实 index.html 结构：
 *   表单收集（formSettings）→ save() 剔除 isEnabled/maxRetries → saveSettings 落盘
 *   → 重新打开页面 loadSettings 回填表单。
 *
 * 关键回归：options 保存不得覆盖 isEnabled/maxRetries（否则 Alt+S 禁用状态被静默清除）。
 */
import 'fake-indexeddb/auto'; // main.ts → question-bank 模块加载即建 IDB store，jsdom 需 polyfill
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getSettings } from '../core/settings';
import { setLocaleOverride } from '../core/i18n';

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
  return {
    sync: makeArea(),
    local: makeArea(),
    permissions: {
      contains: vi.fn(async () => true),
      request: vi.fn(async () => true),
    },
  };
});

vi.mock('wxt/browser', () => ({
  browser: {
    storage: { sync: stores.sync, local: stores.local },
    permissions: stores.permissions,
    // main.ts 页头版本徽章读取 manifest 版本
    runtime: { getManifest: vi.fn(() => ({ version: '0.0.0-test' })) },
  },
}));

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const dispatchLoaded = () => document.dispatchEvent(new Event('DOMContentLoaded'));

/** 模拟用户勾选复选框：程序赋值不触发 change，需手动派发（分区显隐由 change 监听器驱动） */
function check(id: string, checked: boolean): void {
  input(id).checked = checked;
  input(id).dispatchEvent(new Event('change'));
}

/** 重置表单（jsdom 跨用例共享同一 DOM，显式归零保证用例独立） */
function resetForm(): void {
  for (const id of [
    'api-enabled',
    'enable-local-db',
    'tiered-model-enabled',
    'vision-enabled',
    'vision-independent',
    'local-parse-enabled',
    'local-vision-enabled',
  ]) {
    input(id).checked = false;
  }
  for (const id of [
    'custom-base-url',
    'model-name',
    'api-key',
    'vision-custom-base-url',
    'vision-api-key',
    'vision-model',
    'local-parse-base-url',
    'local-parse-model',
    'local-vision-base-url',
    'local-vision-model',
  ]) {
    input(id).value = '';
  }
  el<HTMLSelectElement>('provider-id').value = 'qwen';
  el<HTMLSelectElement>('vision-provider-id').value = 'glm';
  el<HTMLElement>('status').textContent = '';
}

beforeAll(async () => {
  setLocaleOverride('zh'); // 断言中文 UI 文案，固定语言避免环境差异
  // 真实页面结构驱动（而非手拼 DOM）：标记与 main.ts 的 getElementById 契约同步验证
  const html = readFileSync(resolve(import.meta.dirname, '../entrypoints/options/index.html'), 'utf8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
  await import('../entrypoints/options/main'); // 模块加载期完成 elements 绑定与监听器注册
  dispatchLoaded(); // readyState 已 complete，手动触发初始化
});

beforeEach(() => {
  for (const area of [stores.sync, stores.local]) {
    for (const k of Object.keys(area.data)) delete area.data[k];
    area.get.mockClear();
    area.set.mockClear();
  }
  stores.permissions.contains.mockClear();
  stores.permissions.request.mockClear();
  resetForm();
});

describe('options 持久化集成（保存 → 存储 → 回填）', () => {
  it('打开选项页：storage 中的本地模型配置回填表单，视觉状态指示同步', async () => {
    stores.sync.data.providerId = 'deepseek';
    stores.sync.data.localParseEnabled = true;
    stores.sync.data.localParseBaseUrl = 'http://127.0.0.1:11434/v1';
    stores.sync.data.localParseModel = 'qwen2.5:7b';
    stores.sync.data.visionIndependent = false;

    dispatchLoaded();

    // loadSettings 异步回填：以本地解析端点出现为完成信号
    await vi.waitFor(() => {
      expect(input('local-parse-base-url').value).toBe('http://127.0.0.1:11434/v1');
    });
    expect(input('local-parse-enabled').checked).toBe(true);
    expect(input('local-parse-model').value).toBe('qwen2.5:7b');
    expect(el<HTMLSelectElement>('provider-id').value).toBe('deepseek');

    // 无多模态解析模型且未接入视觉 API → 明确警示（UI × chains 集成）
    const statusText = el<HTMLElement>('vision-status').textContent ?? '';
    expect(statusText).toContain('使用无多模态模型不接入视觉模型API无法使用');
  });

  it('保存：本地模型配置写入 sync，密钥写入 local，isEnabled/maxRetries 不被覆盖', async () => {
    // 模拟用户已通过 Alt+S 禁用扩展、重试次数已被修改
    stores.sync.data.isEnabled = false;
    stores.sync.data.maxRetries = 5;

    input('api-key').value = 'sk-parse';
    check('local-parse-enabled', true);
    input('local-parse-base-url').value = 'http://127.0.0.1:11434/v1';
    input('local-parse-model').value = 'qwen2.5:7b';
    check('local-vision-enabled', true);
    input('local-vision-base-url').value = 'http://127.0.0.1:1234/v1';
    input('local-vision-model').value = 'qwen2.5vl:7b';
    check('vision-independent', true);
    el<HTMLSelectElement>('vision-provider-id').value = 'glm';
    input('vision-api-key').value = 'sk-vision';

    el<HTMLButtonElement>('save-btn').click();

    // 保存完成的确定性信号：状态区显示成功文案
    await vi.waitFor(() => {
      expect(el<HTMLElement>('status').textContent).toBe('设置已保存');
    });

    // 非表单字段不被落盘覆盖（v1.11.1 回归核心断言）
    expect(stores.sync.data.isEnabled).toBe(false);
    expect(stores.sync.data.maxRetries).toBe(5);

    // 本地模型配置 → sync
    expect(stores.sync.data.localParseEnabled).toBe(true);
    expect(stores.sync.data.localParseBaseUrl).toBe('http://127.0.0.1:11434/v1');
    expect(stores.sync.data.localParseModel).toBe('qwen2.5:7b');
    expect(stores.sync.data.localVisionEnabled).toBe(true);
    expect(stores.sync.data.localVisionBaseUrl).toBe('http://127.0.0.1:1234/v1');
    expect(stores.sync.data.localVisionModel).toBe('qwen2.5vl:7b');
    expect(stores.sync.data.visionIndependent).toBe(true);

    // 密钥 → local（不随 sync 云同步）
    expect(stores.local.data.apiKey).toBe('sk-parse');
    expect(stores.local.data.visionApiKey).toBe('sk-vision');
    expect(stores.sync.data.apiKey).toBeUndefined();
    expect(stores.sync.data.visionApiKey).toBeUndefined();

    // 保存后分区显隐联动生效（独立视觉节展开）
    expect(el<HTMLElement>('vision-independent-section').style.display).toBe('block');
  });

  it('保存后重开页面：完整 round-trip，表单与存储一致', async () => {
    // 第一轮：填写并保存
    input('local-parse-enabled').checked = true;
    input('local-parse-base-url').value = 'http://127.0.0.1:11434/v1';
    input('local-parse-model').value = 'qwen2.5:7b';
    input('local-vision-enabled').checked = true;
    input('local-vision-base-url').value = 'http://127.0.0.1:1234/v1';
    input('local-vision-model').value = 'qwen2.5vl:7b';
    stores.sync.data.isEnabled = false;
    el<HTMLButtonElement>('save-btn').click();
    await vi.waitFor(() => {
      expect(el<HTMLElement>('status').textContent).toBe('设置已保存');
    });

    // 第二轮：模拟重新打开选项页（重新触发 DOMContentLoaded 初始化加载）
    resetForm();
    dispatchLoaded();
    await vi.waitFor(() => {
      expect(input('local-parse-base-url').value).toBe('http://127.0.0.1:11434/v1');
    });

    expect(input('local-parse-enabled').checked).toBe(true);
    expect(input('local-parse-model').value).toBe('qwen2.5:7b');
    expect(input('local-vision-enabled').checked).toBe(true);
    expect(input('local-vision-base-url').value).toBe('http://127.0.0.1:1234/v1');
    expect(input('local-vision-model').value).toBe('qwen2.5vl:7b');

    // 已接入本地视觉 → 状态指示为 ok（含模型名）
    const statusText = el<HTMLElement>('vision-status').textContent ?? '';
    expect(statusText).toContain('视觉API已接入');
    expect(statusText).toContain('qwen2.5vl:7b');

    // 存储侧终态：isEnabled 保持 false 未被保存动作重置
    expect((await getSettings()).isEnabled).toBe(false);
    expect(stores.sync.data.isEnabled).toBe(false);
  });
});
