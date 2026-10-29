/**
 * 中国大学MOOC（icourse163.org）适配器。
 *
 * 选择器依据社区脚本（中国大学MOOC 自动完成助手 / NeoMooc）公开的真实结构：
 * - 题目项：.u-questionItem
 * - 题干：.qaDescription .j-richTxt / .j-title .j-richTxt
 * - 选项：.j-choicebox ul.choices > li（文本 .optionCnt），新版 Element UI 用
 *   .ant-radio-wrapper / .ant-checkbox-wrapper
 * 未逐项真机实测（verified=false）；未命中时回落通用选择器与启发式。
 */
import type { PlatformAdapter } from './types';
import { textWithoutOptions } from './stem';

const OPTION_SELECTORS = [
  '.j-choicebox ul.choices > li',
  '.u-questionItem ul.choices > li',
  'ul.choices > li',
  '.u-questionItem .optionCnt',
  '.ant-radio-wrapper',
  '.ant-checkbox-wrapper',
  '.m-question-option',
  // 旧推断选择器（保留兜底）
  '.icourse-question .choice-item',
];

export const icourse163Adapter: PlatformAdapter = {
  id: 'icourse163',
  label: '中国大学MOOC',
  domains: ['icourse163.org'],
  verified: false,
  questionSelectors: [
    '.u-questionItem .qaDescription .j-richTxt',
    '.u-questionItem .j-title .j-richTxt',
    '.u-questionItem .j-richTxt',
    // 单题容器兜底（题干与选项同容器，由 extractQuestionText 剔除选项）
    '.u-questionItem',
    '.icourse-question .content',
  ],
  optionSelectors: OPTION_SELECTORS,
  extractQuestionText(element: Element): string {
    return textWithoutOptions(element, OPTION_SELECTORS);
  },
};
