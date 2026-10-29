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
import { isPageLevelContainer } from '../detect';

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

  it('提供题干提取覆盖（容器命中时剔除选项文本），不覆盖选项提取', () => {
    expect(typeof chaoxingAdapter.extractQuestionText).toBe('function');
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
  it('题干选择器：题干专属优先，.questionLi 单题容器在 .TiMu 兜底之前', () => {
    const q = chaoxingAdapter.questionSelectors;
    expect(q[0]).toBe('.TiMu .Zy_TItle');
    expect(q).toContain('.TiMu .Zy_TItle .clearfix');
    expect(q).toContain('.questionLi .subject');
    expect(q).toContain('.questionLi');
    // 社区脚本实测的作业/考试题干节点
    expect(q).toContain('.questionLi h3');
    expect(q).toContain('.splitS-left .mark_name');
    expect(q.indexOf('.questionLi')).toBeLessThan(q.indexOf('.TiMu'));
    expect(q[q.length - 1]).toBe('.TiMu');
  });

  it('选项选择器：覆盖经典结构与作业/考试真实结构，无跨平台前缀污染', () => {
    const o = chaoxingAdapter.optionSelectors;
    expect(o[0]).toBe('.answerBg .answer_p');
    expect(o).toContain('.Zy_ulTop li');
    expect(o).toContain('.TiMu ul.answerList li');
    expect(o).toContain('[class*="before-after"]');
    expect(o).toContain('ul.mark_letter li');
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

    // 选项主选择器命中全部选项（经典结构使用 .Zy_ulTop li）
    expect(document.querySelectorAll('.Zy_ulTop li')).toHaveLength(4);
    expect(chaoxingAdapter.optionSelectors).toContain('.Zy_ulTop li');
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
    // 通配选择器仅用于超星专属容器/选项（questionLi/TiMu/before-after），不引入跨平台前缀
    const wildcardQuestions = chaoxingAdapter.questionSelectors.filter((s) => s.includes('[class*='));
    expect(wildcardQuestions.length).toBeGreaterThan(0);
    expect(wildcardQuestions.every((s) => /questionLi|TiMu/.test(s))).toBe(true);
    expect(
      chaoxingAdapter.optionSelectors
        .filter((s) => s.includes('[class*='))
        .every((s) => /before-after/.test(s)),
    ).toBe(true);
  });
});

describe('chaoxingAdapter（新版考试页：题干提取与整页容器识别）', () => {
  const examDom = `
    <div class="exam-ans">
      <div class="exam-header">姓名：贺文 学号：2001800116 题量：20 满分：100.0 考试时间：2026-10-29 14:28 至 2026-10-29 23:59</div>
      <div class="question-list">
        <div class="questionLi">
          <div class="mark_item">1. (单选题, 5.0 分) 某一般纳税企业销售一批货物，以下信息不是必须体现在发票上的是（ ）。</div>
          <ul class="mark_letter">
            <li>A. 购买方的纳税人识别号</li>
            <li>B. 销售方的开户行及账号</li>
            <li>C. 货物或应税劳务的名称</li>
            <li>D. 销售方的法定代表人姓名</li>
          </ul>
        </div>
        <div class="questionLi">
          <div class="mark_item">2. (单选题, 5.0 分) 第二道测试题（ ）。</div>
          <ul class="mark_letter"><li>A. 甲</li><li>B. 乙</li></ul>
        </div>
      </div>
      <div class="answer-card">答题卡 下一题 当前题目 已作答</div>
    </div>`;

  it('整页外层容器被识别并拒绝，单题容器不被误判', () => {
    document.body.innerHTML = examDom;
    const page = document.querySelector('.exam-ans')!;
    const single = document.querySelectorAll('.questionLi')[0]!;
    expect(isPageLevelContainer(page)).toBe(true);
    expect(isPageLevelContainer(single)).toBe(false);
  });

  it('单题容器题干提取：保留问题，剔除 4 个选项文本', () => {
    document.body.innerHTML = examDom;
    const single = document.querySelectorAll('.questionLi')[0]!;
    const stem = chaoxingAdapter.extractQuestionText!(single);
    expect(stem).toContain('不是必须体现在发票上');
    expect(stem).not.toContain('购买方的纳税人识别号');
    expect(stem).not.toContain('销售方的法定代表人姓名');
  });

  it('选项选择器在该结构下命中 4 个选项', () => {
    document.body.innerHTML = examDom;
    const single = document.querySelectorAll('.questionLi')[0]!;
    const matched = single.querySelectorAll(chaoxingAdapter.optionSelectors.join(','));
    expect(matched).toHaveLength(4);
  });
});
