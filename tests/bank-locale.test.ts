// @vitest-environment jsdom
/**
 * bank 题库管理页 i18n 端到端：
 * - 真实 index.html 的 data-i18n 静态文案（标题/搜索框/过滤/导出/清空/页脚）在 zh/en 下正确渲染
 * - 动态文案（统计/空态）走 t() 键（main.ts 在 zh 下真实加载，空库态文本为中文）
 */
import 'fake-indexeddb/auto'; // main.ts → question-bank 模块加载即建 IDB store
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { applyI18n, setLocaleOverride } from '../core/i18n';

const HTML = readFileSync(resolve(import.meta.dirname, '../entrypoints/bank/index.html'), 'utf8');
const bodyHtml = HTML.slice(HTML.indexOf('<body>') + 6, HTML.lastIndexOf('</body>'));
const mount = () => {
  document.body.innerHTML = bodyHtml;
};

const h1 = () => document.querySelector('h1')!.textContent;
const search = () => (document.getElementById('search') as HTMLInputElement).placeholder;
const filterBtn = (i: number) => document.querySelectorAll('.filter-btn')[i]!.textContent;
const exportJson = () => document.getElementById('export-json')!.textContent;
const clearBtn = () => document.getElementById('clear-bank')!.textContent;
const footer = () => document.querySelector('footer')!.textContent;

describe('bank 页静态 data-i18n 双语渲染', () => {
  beforeAll(() => {
    setLocaleOverride('zh');
    mount();
    applyI18n(document);
  });

  it('zh：标题/搜索框/过滤/导出/清空/页脚为中文', () => {
    setLocaleOverride('zh');
    applyI18n(document);
    expect(h1()).toBe('题库管理');
    expect(search()).toBe('搜索题目或答案…');
    expect(filterBtn(0)).toBe('全部');
    expect(filterBtn(1)).toBe('错题本');
    expect(filterBtn(2)).toBe('今日复习');
    expect(exportJson()).toBe('导出 JSON');
    expect(clearBtn()).toBe('清空题库');
    expect(footer()).toContain('数据仅保存在本机浏览器');
  });

  it('en：切换语言后渲染为英文', () => {
    setLocaleOverride('en');
    applyI18n(document);
    expect(h1()).toBe('Question Bank');
    expect(search()).toBe('Search questions or answers…');
    expect(filterBtn(0)).toBe('All');
    expect(filterBtn(1)).toBe('Wrong book');
    expect(filterBtn(2)).toBe('Due today');
    expect(exportJson()).toBe('Export JSON');
    expect(clearBtn()).toBe('Clear bank');
    expect(footer()).toContain('Data stays in this browser');
  });
});

describe('bank 页 main.ts 加载（zh 固定语言）', () => {
  it('真实加载后静态文案套用、空题库空态为中文', async () => {
    setLocaleOverride('zh');
    mount();
    await import('../entrypoints/bank/main');
    expect(h1()).toBe('题库管理');
    expect(exportJson()).toBe('导出 JSON');
    // 空库 → list 渲染 t('bank.empty')（zh）
    await vi.waitFor(
      () => {
        const empty = document.querySelector('.empty');
        expect(empty?.textContent).toContain('保存到题库');
      },
      { timeout: 2000 },
    );
  });
});