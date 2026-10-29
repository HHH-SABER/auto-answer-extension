// @vitest-environment jsdom
/**
 * 端到端测试：v1.13.0 UI 改版的用户交互动线。
 *
 * 与 options-persistence.test.ts（持久化链路）互补，本文件以用户视角驱动真实页面：
 *   看到版本徽章 → 切换供应商看密钥链接/模型判定联动 → 修改配置看到未保存标记
 *   → 点击吸底保存 → 状态胶囊反馈 → 重新打开页面回填。
 * 结构冒烟断言同时保护改版后的 5 卡片信息架构不被误删。
 */
import 'fake-indexeddb/auto'; // main.ts → question-bank 模块加载即建 IDB store
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ENABLED_PLATFORMS_KEY, PLATFORMS } from '../core/platforms';
import { setLocaleOverride } from '../core/i18n';

const PLATFORM_COUNT = PLATFORMS.length;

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
    runtime: { getManifest: vi.fn(() => ({ version: '9.9.9' })) },
  },
}));

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const select = (id: string) => el<HTMLSelectElement>(id);
const dispatchLoaded = () => document.dispatchEvent(new Event('DOMContentLoaded'));

/** 模拟用户操作（事件必须冒泡：未保存标记挂在 .container 上做委托） */
const type = (id: string, value: string) => {
  input(id).value = value;
  input(id).dispatchEvent(new Event('input', { bubbles: true }));
};
const choose = (id: string, value: string) => {
  select(id).value = value;
  select(id).dispatchEvent(new Event('change', { bubbles: true }));
};
const toggle = (id: string, checked: boolean) => {
  input(id).checked = checked;
  input(id).dispatchEvent(new Event('change', { bubbles: true }));
};

/** 归零表单与状态（不动 storage） */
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
  choose('provider-id', 'qwen');
  choose('vision-provider-id', 'glm');
  el('save-btn').classList.remove('is-dirty');
  el('status').textContent = '';
}

/** 表单 + 存储全量重置（beforeEach 用例隔离） */
function resetPage(): void {
  resetForm();
  for (const area of [stores.sync, stores.local]) {
    for (const k of Object.keys(area.data)) delete area.data[k];
    area.get.mockClear();
    area.set.mockClear();
  }
  stores.permissions.contains.mockClear();
  stores.permissions.request.mockClear();
}

beforeAll(async () => {
  setLocaleOverride('zh'); // 断言中文 UI 文案，固定语言避免环境差异
  const html = readFileSync(resolve(import.meta.dirname, '../entrypoints/options/index.html'), 'utf8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
  await import('../entrypoints/options/main');
  dispatchLoaded();
});

beforeEach(() => {
  resetPage();
});

describe('UI 改版端到端：页面结构冒烟', () => {
  it('7 张分区卡片与关键控件齐备，吸底保存栏存在', () => {
    const cards = document.querySelectorAll('.card');
    expect(cards).toHaveLength(7);
    const headings = [...document.querySelectorAll('.card h2')].map((h) => h.textContent ?? '');
    expect(headings.some((t) => t.includes('解析设置'))).toBe(true);
    expect(headings.some((t) => t.includes('视觉模型 API'))).toBe(true);
    expect(headings.some((t) => t.includes('本地模型接入'))).toBe(true);
    expect(headings.some((t) => t.includes('本地 Agent'))).toBe(true);
    expect(headings.some((t) => t.includes('视频控制'))).toBe(true);
    expect(headings.some((t) => t.includes('平台注入管理'))).toBe(true);
    expect(headings.some((t) => t.includes('题库与数据'))).toBe(true);

    const saveBar = document.querySelector('.save-bar');
    expect(saveBar).not.toBeNull();
    expect(saveBar!.contains(el('save-btn'))).toBe(true);
    // 开关组件（自定义 toggle）已应用
    expect(input('api-enabled').classList.contains('switch-input')).toBe(true);
  });
});

describe('UI 改版端到端：版本徽章与密钥提示联动', () => {
  it('版本徽章读取 manifest；密钥获取链接随解析供应商切换', async () => {
    dispatchLoaded();
    await vi.waitFor(() => {
      expect(el('ext-version').textContent).toBe('v9.9.9');
    });

    // 默认 qwen → DashScope
    await vi.waitFor(() => {
      expect(el('api-key-hint').textContent).toContain('DashScope 控制台');
    });

    choose('provider-id', 'deepseek');
    expect(el('api-key-hint').textContent).toContain('DeepSeek 开放平台');

    choose('provider-id', 'glm');
    expect(el('api-key-hint').textContent).toContain('BigModel 控制台');

    choose('provider-id', 'custom');
    expect(el('api-key-hint').textContent).toContain('服务提供方发放');
  });
});

describe('UI 改版端到端：模型能力实时判定动线', () => {
  it('默认空模型名 → 预设默认判定；输入即判定；DeepSeek 多模态命中时提示接入方式', async () => {
    dispatchLoaded();
    // 默认 qwen + 空模型名 → 显示预设默认 qwen-plus 为纯文本
    await vi.waitFor(() => {
      expect(el('model-status').textContent).toContain('qwen-plus');
    });
    expect(el('model-status').className).toContain('warn');

    // 输入多模态模型（DeepSeek 无视觉端点）→ ✓ 多模态 + 引导接入视觉 API
    choose('provider-id', 'deepseek');
    type('model-name', 'deepseek-v4.1-flash');
    expect(el('model-status').className).toContain('ok');
    expect(el('model-status').textContent).toContain('多模态');
    expect(el('model-status').textContent).toContain('视觉模型 API');

    // 输入纯文本模型 → ✗
    type('model-name', 'glm-5.2');
    expect(el('model-status').className).toContain('warn');
    expect(el('model-status').textContent).toContain('纯文本');

    // 清空 → 回落预设默认
    type('model-name', '');
    expect(el('model-status').textContent).toContain('未填写，使用默认');
  });

  it('视觉模型误填纯文本模型 → 强提示图片题将失败', () => {
    type('vision-model', 'glm-5.2');
    expect(el('vision-model-status').className).toContain('warn');
    expect(el('vision-model-status').textContent).toContain('图片题将失败');
  });
});

describe('UI 改版端到端：未保存标记动线', () => {
  it('初始无标记；配置字段变更出现小圆点；保存后消失', async () => {
    dispatchLoaded();
    await vi.waitFor(() => {
      expect(el('model-status').textContent).not.toBe('');
    });
    expect(el('save-btn').classList.contains('is-dirty')).toBe(false);

    type('api-key', 'sk-test');
    expect(el('save-btn').classList.contains('is-dirty')).toBe(true);

    el('save-btn').click();
    await vi.waitFor(() => {
      expect(el('status').textContent).toBe('设置已保存');
    });
    expect(el('save-btn').classList.contains('is-dirty')).toBe(false);
  });

  it('平台开关即时生效，不触发未保存标记', () => {
    dispatchLoaded();
    const firstRow = document.querySelector<HTMLInputElement>('#platform-list .platform-row input[type="checkbox"]');
    expect(firstRow).not.toBeNull();
    firstRow!.checked = false;
    firstRow!.dispatchEvent(new Event('change'));

    expect(el('save-btn').classList.contains('is-dirty')).toBe(false);
    // 即时落盘：sync 中平台列表更新为「全部 - 1」个
    const enabled = stores.sync.data[ENABLED_PLATFORMS_KEY] as string[];
    expect(enabled).toHaveLength(PLATFORM_COUNT - 1);
  });
});

describe('UI 改版端到端：多卡片完整保存流', () => {
  it('跨卡片配置 → 保存 → 重新打开页面回填（round-trip）', async () => {
    // 卡片一：解析
    type('api-key', 'sk-parse');
    // 卡片二：独立视觉
    toggle('vision-independent', true);
    choose('vision-provider-id', 'moonshot');
    type('vision-api-key', 'vk-moon');
    // 卡片三：本地解析
    toggle('local-parse-enabled', true);
    type('local-parse-base-url', 'http://127.0.0.1:11434/v1');
    type('local-parse-model', 'qwen2.5:7b');

    // 分区联动：独立视觉与本地解析节展开
    expect(el('vision-independent-section').style.display).toBe('block');
    expect(el('local-parse-section').style.display).toBe('block');

    el('save-btn').click();
    await vi.waitFor(() => {
      expect(el('status').textContent).toBe('设置已保存');
    });
    expect(el('status').className).toContain('success');

    // 存储侧：配置入 sync、密钥入 local
    expect(stores.sync.data.visionIndependent).toBe(true);
    expect(stores.sync.data.visionProviderId).toBe('moonshot');
    expect(stores.sync.data.localParseEnabled).toBe(true);
    expect(stores.local.data.apiKey).toBe('sk-parse');
    expect(stores.local.data.visionApiKey).toBe('vk-moon');

    // 重新打开页面：仅重置表单（保留 storage），表单回填
    resetForm();
    dispatchLoaded();
    await vi.waitFor(() => {
      expect(input('local-parse-base-url').value).toBe('http://127.0.0.1:11434/v1');
    });
    expect(input('vision-api-key').value).toBe('vk-moon');
    expect(input('local-parse-model').value).toBe('qwen2.5:7b');
    expect(input('vision-independent').checked).toBe(true);
    expect(select('vision-provider-id').value).toBe('moonshot');
  });
});
