// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyI18n,
  getLocale,
  resolveLocale,
  setLocaleOverride,
  t,
  type MessageKey,
} from './i18n';

afterEach(() => {
  setLocaleOverride(null);
});

describe('resolveLocale（语言解析）', () => {
  it('zh 前缀 → zh，其余 → en', () => {
    expect(resolveLocale('zh-CN')).toBe('zh');
    expect(resolveLocale('zh')).toBe('zh');
    expect(resolveLocale('en-US')).toBe('en');
    expect(resolveLocale('fr')).toBe('en');
    expect(resolveLocale(undefined)).toBe('en');
    expect(resolveLocale(null)).toBe('en');
  });
});

describe('getLocale / setLocaleOverride', () => {
  it('override 优先；null 恢复自动解析（测试环境 navigator=en-US → en）', () => {
    setLocaleOverride('zh');
    expect(getLocale()).toBe('zh');
    setLocaleOverride(null);
    expect(getLocale()).toBe('en');
    setLocaleOverride('en');
    expect(getLocale()).toBe('en');
  });
});

describe('t（取文案 + 占位符）', () => {
  it('zh：占位符按顺序替换', () => {
    setLocaleOverride('zh');
    expect(t('panel.batchHint', 5, 4)).toContain('本页共 5 题，已解析 4 题');
    expect(t('options.bankSize', 12)).toBe('当前本地题库：12 条');
  });

  it('en：同一键位输出英文', () => {
    setLocaleOverride('en');
    expect(t('panel.title')).toBe('Question Bank Assistant');
    expect(t('panel.batchHint', 5, 4)).toContain('5 questions on this page, 4 resolved');
  });

  it('override 影响后续 t() 调用（内容脚本按用户语言渲染）', () => {
    setLocaleOverride('zh');
    expect(t('panel.qLabel')).toBe('题目');
    setLocaleOverride('en');
    expect(t('panel.qLabel')).toBe('Question');
  });
});

describe('词典契约（防键位漂移）', () => {
  it('核心键在 zh/en 下均为真实文案（非键名回落）', () => {
    const probeKeys: MessageKey[] = ['panel.title', 'popup.title', 'options.title', 'options.keyHint.custom'];
    for (const key of probeKeys) {
      setLocaleOverride('zh');
      expect(t(key), `zh 异常: ${key}`).not.toBe(key);
      setLocaleOverride('en');
      expect(t(key), `en 异常: ${key}`).not.toBe(key);
    }
  });

  it('HTML 中 data-i18n / data-i18n-placeholder / data-i18n-html 引用的键全部存在于词典', () => {
    const sources = [
      { file: '../entrypoints/options/index.html', langs: ['zh', 'en'] },
      { file: '../entrypoints/popup/index.html', langs: ['zh', 'en'] },
    ] as const;

    const usedKeys = new Set<string>();
    for (const { file } of sources) {
      const html = readFileSync(resolve(import.meta.dirname, file), 'utf8');
      for (const m of html.matchAll(/data-i18n(?:-placeholder|-html)?="([^"]+)"/g)) {
        usedKeys.add(m[1]!);
      }
    }
    expect(usedKeys.size).toBeGreaterThan(40); // 改版后的页面文案规模守门

    for (const key of usedKeys) {
      setLocaleOverride('zh');
      expect(t(key as MessageKey), `zh 缺键: ${key}`).not.toBe(key);
      setLocaleOverride('en');
      expect(t(key as MessageKey), `en 缺键: ${key}`).not.toBe(key);
    }
  });
});

describe('applyI18n（静态 HTML 批量套用）', () => {
  it('textContent / placeholder / html 三类属性分别套用', () => {
    document.body.innerHTML = `
      <span data-i18n="panel.title"></span>
      <input data-i18n-placeholder="options.model.placeholder" />
      <div data-i18n-html="options.keyHint.custom"></div>`;
    setLocaleOverride('zh');
    applyI18n(document);

    expect(document.querySelector('span')!.textContent).toBe('题库助手');
    expect(document.querySelector('input')!.getAttribute('placeholder')).toBe(
      '留空使用预设默认（如 qwen-max / deepseek-chat）',
    );
    expect(document.querySelector('div')!.innerHTML).toContain('自定义供应商的密钥');
  });
});
