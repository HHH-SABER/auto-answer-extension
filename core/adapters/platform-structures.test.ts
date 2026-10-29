// @vitest-environment jsdom
/**
 * 各平台真实页面结构的适配器命中验证。
 * 选择器来源：ScriptCat 社区脚本（OCS / 雨课堂刷课助手 / Autovisor / 中国大学MOOC 自动完成助手）
 * 公开的页面结构；未逐项真机实测，因此适配器 verified 标记保持 false。
 */
import { afterEach, describe, expect, it } from 'vitest';
import { yuketangAdapter } from './yuketang';
import { zhihuishuAdapter } from './zhihuishu';
import { icourse163Adapter } from './icourse163';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('yuketangAdapter（新版雨课堂 .container-problem）', () => {
  it('题干/选项选择器命中，容器提取剔除选项', () => {
    document.body.innerHTML = `
      <div class="container-problem">
        <div class="subject-item J_order">1</div>
        <div class="item-type">单选题</div>
        <div class="problem-body">以下哪项是正确选项？</div>
        <div class="option-item">A. 选项一</div>
        <div class="option-item">B. 选项二</div>
      </div>`;

    expect(document.querySelector('.container-problem .problem-body')?.textContent).toContain('正确选项');
    expect(yuketangAdapter.questionSelectors).toContain('.container-problem .problem-body');
    expect(yuketangAdapter.optionSelectors).toContain('.option-item');

    const container = document.querySelector('.container-problem')!;
    const text = yuketangAdapter.extractQuestionText!(container);
    expect(text).toContain('正确选项');
    expect(text).not.toContain('选项一');
  });
});

describe('zhihuishuAdapter（考试/作业真实结构）', () => {
  it('.examPaper_subject：题干与 nodeLab 选项命中，提取剔除选项', () => {
    document.body.innerHTML = `
      <div class="examPaper_subject">
        <div class="subject_describe"><div>智慧树考试题干内容？</div></div>
        <div class="subject_node">
          <span class="nodeLab">A. 甲</span>
          <span class="nodeLab">B. 乙</span>
        </div>
      </div>`;

    expect(document.querySelector('.examPaper_subject .subject_describe > div')?.textContent).toContain('考试题干');
    expect(document.querySelectorAll('.subject_node .nodeLab')).toHaveLength(2);
    expect(zhihuishuAdapter.questionSelectors).toContain('.examPaper_subject .subject_describe > div');

    const container = document.querySelector('.examPaper_subject')!;
    const text = zhihuishuAdapter.extractQuestionText!(container);
    expect(text).toContain('考试题干');
    expect(text).not.toContain('A. 甲');
  });

  it('H5 作业 .questionBox：题干与选项列表命中', () => {
    document.body.innerHTML = `
      <div class="questionBox">
        <div class="questionTitle">H5 作业题干？</div>
        <ul class="option-list"><li>A. 甲</li><li>B. 乙</li></ul>
      </div>`;

    expect(document.querySelector('.questionBox .questionTitle')?.textContent).toContain('H5 作业题干');
    expect(document.querySelectorAll('.option-list > li')).toHaveLength(2);
    expect(zhihuishuAdapter.questionSelectors).toContain('.questionBox .questionTitle');
  });
});

describe('icourse163Adapter（真实结构 .u-questionItem）', () => {
  it('j-richTxt 题干与 choices 选项命中，容器提取剔除选项', () => {
    document.body.innerHTML = `
      <div class="u-questionItem">
        <div class="qaDescription"><div class="j-richTxt">MOOC 题干内容？</div></div>
        <div class="j-choicebox">
          <ul class="choices">
            <li><span class="optionCnt">A. 甲</span></li>
            <li><span class="optionCnt">B. 乙</span></li>
          </ul>
        </div>
      </div>`;

    expect(document.querySelector('.u-questionItem .qaDescription .j-richTxt')?.textContent).toContain('MOOC 题干');
    expect(document.querySelectorAll('.j-choicebox ul.choices > li')).toHaveLength(2);
    expect(icourse163Adapter.questionSelectors).toContain('.u-questionItem .qaDescription .j-richTxt');

    const container = document.querySelector('.u-questionItem')!;
    const text = icourse163Adapter.extractQuestionText!(container);
    expect(text).toContain('MOOC 题干');
    expect(text).not.toContain('A. 甲');
  });
});
