/**
 * 超星学习通（chaoxing.com）适配器。
 * 选择器依据社区脚本（OCS / ABC 学习通助手 / ChatGPT 学习通助手）公开的真实页面结构：
 * - 章节测验：.TiMu / .questionLi，题干 .fontLabel、题型 .newZy_TItle、选项 [class*="before-after"]
 * - 作业：.questionLi，题干 h3（其中 .colorShallow 为题号/题型）、选项 .answerBg .answer_p
 * - 考试：.questionLi，题干 .splitS-left .mark_name 或 :scope > h3，选项 .answerBg .answer_p
 * - 新版考试：.questionLi（单题容器）、[id*="sigleQuestionDiv"]
 * 未逐项真机实测（verified=false）；未命中时自动回落通用选择器与启发式评分。
 *
 * 注意：.questionLi 可能是整卷容器（如整卷预览页），由 core/detect 的
 * isPageLevelContainer 拒绝，不会把整页内容当题干。
 */
import type { PlatformAdapter } from './types';
import { textWithoutOptions } from './stem';

const OPTION_SELECTORS = [
  // 章节测验 / 作业 / 考试（社区脚本真实结构）
  '.answerBg .answer_p',
  '.stem_answer .answer_p',
  '.answerBg',
  '[class*="before-after"]',
  // 经典作业结构
  '.Zy_ulTop li',
  '.TiMu ul.answerList li',
  '.TiMu ul li',
  // 新版单题容器
  '.questionLi ul li',
  '.questionLi .option',
  '.questionLi .answerOption',
  '.questionLi .option-item',
  '.queBox li',
  '.queBox .option',
  'ul.mark_letter li',
];

export const chaoxingAdapter: PlatformAdapter = {
  id: 'chaoxing',
  label: '超星学习通',
  domains: ['chaoxing.com'],
  verified: false,
  questionSelectors: [
    // 经典作业：题干专属节点
    '.TiMu .Zy_TItle',
    '.TiMu .Zy_TItle .clearfix',
    // 章节测验
    '.questionLi .fontLabel',
    // 作业/考试题干（h3 内的 colorShallow 为题号/题型，题干在其后）
    '.questionLi h3',
    '.splitS-left .mark_name',
    '.questionLi .mark_name',
    '.questionLi .newZy_TItle',
    '.questionLi .subject',
    '.questionLi .Zy_TItle',
    // 新版单题容器（题干与选项同容器，由 extractQuestionText 剔除选项）
    '.questionLi',
    'div[class*="questionLi"]',
    '[id*="sigleQuestionDiv"]',
    '.queBox',
    '.singleQuesId',
    '[data-questionid]',
    '.TiMu',
  ],
  optionSelectors: OPTION_SELECTORS,
  extractQuestionText(element: Element): string {
    return textWithoutOptions(element, OPTION_SELECTORS);
  },
};
