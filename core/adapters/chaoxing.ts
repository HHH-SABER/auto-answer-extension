/**
 * 超星学习通（chaoxing.com）适配器。
 * 选择器依据超星作业（.TiMu）与新版考试页（.questionLi / .queBox / .singleQuesId /
 * [data-questionid]）公开结构推断，未经真实页面逐项实测（verified=false）；
 * 未命中时自动回落通用选择器与启发式评分。
 *
 * 新版考试页（exam-ans/exam/test/reVersionTestStartNew）的单题容器为 .questionLi，
 * 题干不一定有独立节点，因此以「单题容器 + 剔除选项文本」的方式提取，
 * 避免把整页容器选成题干（此前会导致考试头部信息/答题卡导航污染题干）。
 */
import type { PlatformAdapter } from './types';

const OPTION_SELECTORS = [
  '.Zy_ulTop li',
  '.TiMu ul.answerList li',
  '.TiMu ul li',
  '.questionLi ul li',
  '.questionLi .option',
  '.questionLi .answerOption',
  '.questionLi .option-item',
  '.queBox li',
  '.queBox .option',
  'ul.mark_letter li',
];

/** 从单题容器文本中剔除选项行（保留题干；选项文本重复时不误删其余内容） */
function stripOptionsFromText(element: Element, text: string): string {
  let out = text;
  try {
    element.querySelectorAll(OPTION_SELECTORS.join(',')).forEach((opt) => {
      const optionText = ((opt as HTMLElement).innerText ?? opt.textContent ?? '').trim();
      if (!optionText || optionText.length < 2) return;
      out = out.replace(optionText, ' ');
    });
  } catch {
    // 非法选择器/跨域节点：保持原文
  }
  return out;
}

export const chaoxingAdapter: PlatformAdapter = {
  id: 'chaoxing',
  label: '超星学习通',
  domains: ['chaoxing.com'],
  verified: false,
  questionSelectors: [
    '.TiMu .Zy_TItle',
    '.TiMu .Zy_TItle .clearfix',
    '.questionLi .subject',
    '.questionLi .Zy_TItle',
    // 新版考试单题容器（题干与选项同容器，由 extractQuestionText 剔除选项）
    '.questionLi',
    'div[class*="questionLi"]',
    '.queBox',
    '.singleQuesId',
    '[data-questionid]',
    '.TiMu',
  ],
  optionSelectors: OPTION_SELECTORS,
  extractQuestionText(element: Element): string {
    const raw = (element as HTMLElement).innerText || element.textContent || '';
    return stripOptionsFromText(element, raw);
  },
};
