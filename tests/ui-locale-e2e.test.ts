// @vitest-environment jsdom
/**
 * 端到端测试：v1.16.0 i18n 双语切换 + 面板暗色模式。
 *
 * - options 双语动线：en 环境打开页面（静态结构/占位符/按钮全英文）→ 保存出英文状态胶囊
 *   → zh 环境重开页面 → 回落中文 → 保存出中文状态胶囊（模拟用户改系统语言后重开）
 * - popup 首个 E2E：applyI18n 静态套用 + ANSWER_FOUND/低置信渲染 + 开关状态文案
 * - 面板暗色：shadow 样式表含 prefers-color-scheme 配色块与统一主色（CSS 渲染本身由浏览器保证）
 */
import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
    runtimeListeners: [] as Array<(msg: unknown) => unknown>,
    tabsMessages: [] as Array<{ tabId: number; msg: unknown }>,
  };
});

vi.mock('wxt/browser', () => ({
  browser: {
    storage: { sync: stores.sync, local: stores.local },
    permissions: stores.permissions,
    runtime: {
      getManifest: vi.fn(() => ({ version: '9.9.9' })),
      openOptionsPage: vi.fn(async () => undefined),
      getURL: vi.fn((path: string) => `chrome-extension://test-id${path}`),
      sendMessage: vi.fn(async (msg: { type?: string }) => {
        switch (msg?.type) {
          case 'GET_STATUS':
            return { enabled: true };
          case 'TOGGLE_EXTENSION':
            return { success: true, result: true };
          default:
            return undefined;
        }
      }),
      onMessage: {
        addListener: (fn: (msg: unknown) => unknown) => stores.runtimeListeners.push(fn),
      },
    },
    tabs: {
      query: vi.fn(async () => [{ id: 1 }]),
      sendMessage: vi.fn(async (tabId: number, msg: unknown) => {
        stores.tabsMessages.push({ tabId, msg });
        return undefined;
      }),
      create: vi.fn(async () => undefined),
    },
  },
}));

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => el<HTMLInputElement>(id);
const dispatchLoaded = () => document.dispatchEvent(new Event('DOMContentLoaded'));

function injectBody(file: 'options' | 'popup'): void {
  const html = readFileSync(
    resolve(import.meta.dirname, `../entrypoints/${file}/index.html`),
    'utf8',
  );
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
}

/** options 表单归零（不动 storage） */
function resetOptionsForm(): void {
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
  for (const id of ['custom-base-url', 'model-name', 'api-key', 'vision-api-key', 'vision-model']) {
    input(id).value = '';
  }
  el('save-btn').classList.remove('is-dirty');
  el('status').textContent = '';
}

beforeAll(async () => {
  injectBody('options');
  await import('../entrypoints/options/main');
});

// ============================================================
// Part 1：options 双语切换动线
// ============================================================
describe('E2E：options 双语切换（模拟用户修改系统语言后重开页面）', () => {
  beforeEach(() => {
    for (const k of Object.keys(stores.sync.data)) delete stores.sync.data[k];
    for (const k of Object.keys(stores.local.data)) delete stores.local.data[k];
    stores.sync.set.mockClear();
    stores.local.set.mockClear();
  });

  it('en 环境：静态结构/占位符/保存按钮全英文，保存出英文状态胶囊', async () => {
    setLocaleOverride('en');
    resetOptionsForm();
    dispatchLoaded();

    await vi.waitFor(() => {
      expect(el('ext-version').textContent).toBe('v9.9.9');
    });
    expect(el<HTMLInputElement>('model-name').getAttribute('placeholder')).toBe(
      'Empty = preset default (e.g. qwen-max / deepseek-chat)',
    );
    expect(el('save-btn').textContent).toBe('Save settings');
    // 卡片分区标题为英文
    const headings = [...document.querySelectorAll('.card h2')].map((h) => h.textContent ?? '');
    expect(headings.some((x) => x.includes('Parsing'))).toBe(true);
    expect(headings.some((x) => x.includes('Vision model API'))).toBe(true);

    type('api-key', 'sk-en');
    el('save-btn').click();
    await vi.waitFor(() => {
      expect(el('status').textContent).toBe('Settings saved');
    });
    expect(stores.local.data.apiKey).toBe('sk-en');
  });

  it('zh 环境：重开页面回落中文，保存出中文状态胶囊', async () => {
    setLocaleOverride('zh');
    resetOptionsForm();
    dispatchLoaded();

    await vi.waitFor(() => {
      expect(el<HTMLInputElement>('model-name').getAttribute('placeholder')).toBe(
        '留空使用预设默认（如 qwen-max / deepseek-chat）',
      );
    });
    expect(el('save-btn').textContent).toBe('保存设置');
    const headings = [...document.querySelectorAll('.card h2')].map((h) => h.textContent ?? '');
    expect(headings.some((x) => x.includes('解析设置'))).toBe(true);

    type('api-key', 'sk-zh');
    el('save-btn').click();
    await vi.waitFor(() => {
      expect(el('status').textContent).toBe('设置已保存');
    });
  });

  function type(id: string, value: string): void {
    input(id).value = value;
    input(id).dispatchEvent(new Event('input', { bubbles: true }));
  }
});

// ============================================================
// Part 2：popup 首个端到端（真实 popup HTML + main.ts）
// ============================================================
describe('E2E：popup（i18n 静态套用 + 通知渲染动线）', () => {
  beforeAll(async () => {
    injectBody('popup');
    await import('../entrypoints/popup/main');
    dispatchLoaded();
  });

  beforeEach(() => {
    setLocaleOverride('zh');
    stores.runtimeListeners.length = 0;
    // 重新注册：popup main 在 DOMContentLoaded 里 addListener；每次重开页面会追加
    // 为避免多份监听重复渲染，测试直接按需重触发即可（断言取任一监听器效果）
    dispatchLoaded();
  });

  it('applyI18n 静态套用：标题/开关/分区/按钮为中文，自动识别已触发', async () => {
    expect(document.querySelector('h1')!.textContent).toBe('智能题库助手');
    expect(document.querySelector('.switch-container span')!.textContent).toBe('启用插件');
    expect(el('manual-trigger').textContent).toBe('重新识别');
    expect(el('settings-btn').textContent).toBe('设置');
    expect(el('footer-status').textContent).toBe('欢迎使用');
    // 空态引导文案（改版后 span 化的多段组合）
    const guide = el('answer-result').textContent ?? '';
    expect(guide).toContain('尚未识别到题目');
    expect(guide).toContain('配置API');

    // 真实行为：popup 打开即自动触发识别（状态从「就绪」变为「正在重新识别...」）
    await vi.waitFor(() => {
      expect(el('status').textContent).toBe('正在重新识别...');
    });
    expect(stores.tabsMessages.some((m) => (m.msg as { type?: string }).type === 'MANUAL_RECOGNITION')).toBe(true);
  });

  it('ANSWER_FOUND 通知 → 渲染答案/解析/来源与低置信角标（中文标签）', () => {
    stores.runtimeListeners.forEach((fn) =>
      fn({
        type: 'ANSWER_FOUND',
        question: '什么是 HTML？',
        answer: 'A',
        explanation: '超文本标记语言',
        source: '通义千问',
        lowConfidence: true,
      }),
    );

    expect(el('current-question').textContent).toBe('什么是 HTML？');
    const result = el('answer-result').textContent ?? '';
    expect(result).toContain('答案:');
    expect(result).toContain('A');
    expect(result).toContain('解析:');
    expect(result).toContain('超文本标记语言');
    expect(result).toContain('来源: 通义千问');
    expect(document.querySelector('.low-confidence-badge')?.textContent).toContain('仅供参考');
    // 状态区与进度条联动
    expect(el('status').textContent).toContain('已找到答案 (通义千问)');
  });

  it('语言切到 en：静态文案经重开页面刷新为英文，通知渲染同步', () => {
    setLocaleOverride('en');
    dispatchLoaded();

    expect(document.querySelector('h1')!.textContent).toBe('Question Bank Assistant');
    expect(el('manual-trigger').textContent).toBe('Re-scan');
    expect(el('status').textContent).toBe('Ready');

    stores.runtimeListeners.forEach((fn) =>
      fn({ type: 'NO_ANSWER_FOUND' }),
    );
    expect(el('status').textContent).toBe('No answer found');
  });
});

// ============================================================
// Part 3：面板暗色模式结构断言
// ============================================================
describe('E2E：面板暗色模式（shadow 样式表结构）', () => {
  it('createPanel 后 shadow 样式包含 prefers-color-scheme 配色块与统一主色', async () => {
    injectBody('options');
    const { createPanel } = await import('../core/panel');
    const panel = createPanel();
    panel.show(
      { question: '测试题干？', answer: 'A', explanation: '解析', source: '测试' },
      {
        onSave: async () => undefined,
        onFeedbackWrong: async () => undefined,
        onRerun: () => undefined,
      },
    );

    const style = document.getElementById('aa-panel-host')!.shadowRoot!.querySelector('style')!;
    const css = style.textContent ?? '';
    // 暗色配色块存在且覆盖关键类
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain('.aa-answer, .aa-batch-a { background: #1d3327');
    // 主色统一 #3b6ef6（v1.13 设计体系）
    expect(css).toContain('#3b6ef6');
    expect(css).not.toContain('#4285f4');
    panel.destroy();
  });
});
