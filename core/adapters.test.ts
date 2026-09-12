import { describe, expect, it } from 'vitest';
import {
  getAdapterById,
  getActiveAdapter,
  mergeSelectors,
  resolveAdapterByHostname,
} from './adapters';
import { yuketangAdapter } from './adapters/yuketang';
import { PLATFORMS } from './platforms';
import { GENERIC_OPTION_SELECTORS, GENERIC_QUESTION_SELECTORS } from './detect';

describe('resolveAdapterByHostname（域名 → 适配器）', () => {
  it('六个平台域名各自解析到正确适配器（含裸域与子域）', () => {
    expect(resolveAdapterByHostname('yuketang.cn')?.id).toBe('yuketang');
    expect(resolveAdapterByHostname('www.yuketang.cn')?.id).toBe('yuketang');
    expect(resolveAdapterByHostname('learn.yuketang.com')?.id).toBe('yuketang');
    expect(resolveAdapterByHostname('www.rainclassroom.cn')?.id).toBe('rainclassroom');
    expect(resolveAdapterByHostname('www.xuetangx.com')?.id).toBe('xuetangx');
    expect(resolveAdapterByHostname('www.zhihuishu.com')?.id).toBe('zhihuishu');
    expect(resolveAdapterByHostname('www.icourse163.org')?.id).toBe('icourse163');
    expect(resolveAdapterByHostname('mooc1.chaoxing.com')?.id).toBe('chaoxing');
  });

  it('大小写不敏感', () => {
    expect(resolveAdapterByHostname('WWW.YUKETANG.CN')?.id).toBe('yuketang');
  });

  it('后缀相似但非目标域名不误命中（notyuketang.cn）', () => {
    expect(resolveAdapterByHostname('notyuketang.cn')).toBeNull();
    expect(resolveAdapterByHostname('yuketang.cn.evil.com')).toBeNull();
    expect(resolveAdapterByHostname('example.com')).toBeNull();
  });
});

describe('适配器注册表契约', () => {
  it('覆盖 PLATFORMS 全部平台且 ID 一致（防注册遗漏）', () => {
    for (const p of PLATFORMS) {
      const adapter = getAdapterById(p.id);
      expect(adapter, `缺少平台适配器: ${p.id}`).not.toBeNull();
      expect(adapter!.id).toBe(p.id);
    }
  });

  it('雨课堂 rainclassroom 复用 yuketang 的 yt-* 选择器（同源同 DOM）', () => {
    expect(getAdapterById('rainclassroom')!.questionSelectors).toEqual(yuketangAdapter.questionSelectors);
    expect(getAdapterById('rainclassroom')!.optionSelectors).toEqual(yuketangAdapter.optionSelectors);
  });

  it('yt-* 家族已迁出通用选择器列表（B3 核心清理）', () => {
    expect(GENERIC_QUESTION_SELECTORS.some((s) => s.includes('yt-'))).toBe(false);
    expect(GENERIC_OPTION_SELECTORS.some((s) => s.includes('yt-'))).toBe(false);
    expect(yuketangAdapter.questionSelectors.some((s) => s.includes('yt-'))).toBe(true);
  });

  it('各适配器域名互不重叠（注册表无歧义解析）', () => {
    const domains = PLATFORMS.flatMap((p) => {
      const a = getAdapterById(p.id)!;
      return a.domains.map((d) => ({ d, id: a.id }));
    });
    const seen = new Map<string, string>();
    for (const { d, id } of domains) {
      expect(seen.has(d), `域名 ${d} 被多个适配器声明`).toBe(false);
      seen.set(d, id);
    }
  });
});

describe('mergeSelectors（适配器优先 + 去重）', () => {
  it('平台选择器前置，通用保持相对顺序', () => {
    const merged = mergeSelectors(['.yt-question-main', '[class*="yt-question"]'], [
      '.question',
      '[class*="question"]',
    ]);
    expect(merged).toEqual(['.yt-question-main', '[class*="yt-question"]', '.question', '[class*="question"]']);
  });

  it('重复选择器去重（通用列表中已迁出的条目不会重复扫描）', () => {
    const merged = mergeSelectors(['.a', '.b'], ['.b', '.c']);
    expect(merged).toEqual(['.a', '.b', '.c']);
  });

  it('适配器为空（zhihuishu 占位）时退化为去重后的通用列表（顺带消除通用列表历史内部重复）', () => {
    const merged = mergeSelectors([], GENERIC_QUESTION_SELECTORS);
    expect(merged).toEqual([...new Set(GENERIC_QUESTION_SELECTORS)]);
    expect(merged.length).toBeLessThan(GENERIC_QUESTION_SELECTORS.length); // '.question-content' 历史重复被清理
  });
});

describe('getActiveAdapter（运行时入口）', () => {
  it('非浏览器上下文（无 location）安全返回 null', () => {
    // vitest node 环境无 location；jsdom 环境下 localhost 不匹配任何平台
    expect(getActiveAdapter()).toBeNull();
  });
});
