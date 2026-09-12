// @vitest-environment jsdom
/**
 * 超星学习通适配器单元测试。
 * - 元数据契约（id/domains/verified 标记）
 * - hostname 解析（主站/子域命中，相似域不误命中）
 * - 选择器内容契约（题干优先级、无跨平台前缀污染）
 * - jsdom 模拟超星题目 DOM：验证选择器真实可命中（作业 .TiMu 结构 + 新版考试 .questionLi 结构）
 */
import { afterEach, describe, expect, it } from 'vitest';
import { chaoxingAdapter } from './chaoxing';
import { resolveAdapterByHostname } from './index';
import { PLATFORMS } from '../platforms';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('chaoxingAdapter（元数据契约）', () => {
  it('id 与 PLATFORMS 注册一致，域名为 chaoxing.com，未实测标记 verified=false', () => {
    const platform = PLATFORMS.find((p) => p.id === 'chaoxing');
    expect(platform).toBeDefined();
    expect(chaoxingAdapter.id).toBe('chaoxing');
    expect(chaoxingAdapter.label).toBe('超星学习通');
    expect(chaoxingAdapter.domains).toEqual(['chaoxing.com']);
    expect(chaoxingAdapter.verified).toBe(false);
  });

  it('无文本提取覆盖（回落通用 enhancedTextExtraction）', () => {
    expect(chaoxingAdapter.extractQuestionText).toBeUndefined();
    expect(chaoxingAdapter.extractOptionText).toBeUndefined();
  });
});

describe('chaoxingAdapter（hostname 解析）', () => {
  it('主站与业务子域（i/mooc1/mooc2-ans）均命中 chaoxing', () => {
    for (const host of ['chaoxing.com', 'i.chaoxing.com', 'mooc1.chaoxing.com', 'mooc2-ans.chaoxing.com']) {
      expect(resolveAdapterByHostname(host)?.id).toBe('chaoxing');
    }
  });

  it('相似域与其他平台不误命中', () => {
    expect(resolveAdapterByHostname('notchaoxing.com')).toBeNull();
    expect(resolveAdapterByHostname('chaoxing.com.evil.io')).toBeNull();
    expect(resolveAdapterByHostname('www.yuketang.cn')?.id).toBe('yuketang');
  });
});

describe('chaoxingAdapter（选择器内容契约）', () => {
  it('题干选择器：题干专属优先，.TiMu 容器兜底在末位', () => {
    const q = chaoxingAdapter.questionSelectors;
    expect(q[0]).toBe('.TiMu .Zy_TItle');
    expect(q).toContain('.TiMu .Zy_TItle .clearfix');
    expect(q).toContain('.questionLi .subject');
    expect(q[q.length - 1]).toBe('.TiMu');
  });

  it('选项选择器：覆盖 Zy_ulTop 与 answerList，无 yt- 等跨平台前缀污染', () => {
    const o = chaoxingAdapter.optionSelectors;
    expect(o[0]).toBe('.Zy_ulTop li');
    expect(o).toContain('.TiMu ul.answerList li');
    expect(o.some((s) => s.includes('yt-'))).toBe(false);
  });

  it('所有选择器为非空字符串', () => {
    for (const s of [...chaoxingAdapter.questionSelectors, ...chaoxingAdapter.optionSelectors]) {
      expect(typeof s).toBe('string');
      expect(s.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('chaoxingAdapter（jsdom 模拟超星 DOM 命中验证）', () => {
  it('作业/考试经典结构（.TiMu）：题干选择器命中题干而非整容器，选项选择器命中 4 个选项', () => {
    document.body.innerHTML = `
      <div class="TiMu" data-question-id="101">
        <div class="Zy_TItle"><div class="clearfix">1. 超星测试题干：下列哪项正确？</div></div>
        <ul class="Zy_ulTop">
          <li>A. 选项一</li>
          <li>B. 选项二</li>
          <li>C. 选项三</li>
          <li>D. 选项四</li>
        </ul>
      </div>`;

    // 题干专属选择器命中题干节点（而非包含选项的 .TiMu 整容器）
    const stem = document.querySelector(chaoxingAdapter.questionSelectors[0]!);
    expect(stem?.textContent).toContain('下列哪项正确');
    expect(stem?.textContent).not.toContain('选项四');

    // 题干专属优先于兜底容器：query 主选择器不等于 .TiMu
    expect(chaoxingAdapter.questionSelectors[0]).not.toBe('.TiMu');

    // 选项主选择器命中全部选项
    expect(document.querySelectorAll(chaoxingAdapter.optionSelectors[0]!)).toHaveLength(4);
  });

  it('新版考试结构（.questionLi）：题干与选项选择器均可命中', () => {
    document.body.innerHTML = `
      <div class="questionLi">
        <div class="subject">2. 新版考试题干内容？</div>
        <ul>
          <li>A. 甲</li>
          <li>B. 乙</li>
        </ul>
      </div>`;

    const subject = document.querySelector('.questionLi .subject');
    expect(subject?.textContent).toContain('新版考试题干');
    expect(document.querySelectorAll('.questionLi ul li')).toHaveLength(2);
    // 适配器登记了该结构的选择器
    expect(chaoxingAdapter.questionSelectors).toContain('.questionLi .subject');
    expect(chaoxingAdapter.optionSelectors).toContain('.questionLi ul li');
  });

  it('非超星页面结构不会被超星专属选择器误命中', () => {
    document.body.innerHTML = `
      <div class="yt-question-main">雨课堂题目内容</div>
      <div class="Zy_ulTop_fake">伪造节点</div>`;

    // .TiMu .Zy_TItle / .Zy_ulTop li 均不命中
    expect(document.querySelector('.TiMu .Zy_TItle')).toBeNull();
    expect(document.querySelectorAll('.Zy_ulTop li')).toHaveLength(0);
    // .Zy_ulTop_fake 因类名前缀相同可能被 '.Zy_ulTop li' 之外的宽匹配误伤，
    // 但超星选择器均为精确类名组合，不使用 [class*=] 通配
    expect(chaoxingAdapter.questionSelectors.every((s) => !s.includes('[class*='))).toBe(true);
    expect(chaoxingAdapter.optionSelectors.every((s) => !s.includes('[class*='))).toBe(true);
  });
});
