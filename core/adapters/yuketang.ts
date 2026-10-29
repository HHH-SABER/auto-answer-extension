/**
 * 雨课堂（yuketang.cn / yuketang.com）适配器。
 *
 * 两代页面结构：
 * - 旧版：yt- 前缀类名家族（yt-question / yt-option 等），已从通用选择器迁出
 * - 新版：.container-problem（单题容器）+ .subject-item（题目选项卡）+ .problem-body /
 *   .problem-content / .item-body（题干），实测线索来自 OCS 与雨课堂刷课助手
 *   （加密字体页面使用 .xuetangx-com-encrypted-font / .xuetangx-com-font-decrypting）
 */
import type { PlatformAdapter } from './types';
import { textWithoutOptions } from './stem';

const OPTION_SELECTORS = [
  // 新版：选项行与常见 item 命名
  '.option-item',
  '.answer-item',
  '[class*="option-item"]',
  '[class*="answer-item"]',
  // 旧版 yt- 家族
  '.yt-option',
  '.yt-choice',
  '.yt-answer',
  '.yt-option-item',
  '.yt-choice-item',
  '.yt-answer-option',
  '.yt-option-label',
  '.yt-choice-label',
  '.yt-option-text',
  '.yt-choice-text',
  '.yt-answer-text',
  '.yt-option-main',
  '.yt-choice-main',
  '.yt-option-wrapper',
  '.yt-choice-wrapper',
  '.yt-option-box',
  '.yt-choice-box',
  '.yt-radio-option',
  '.yt-checkbox-option',
  '.yt-true-false-option',
  '.yt-multiple-choice-option',
  '.yt-single-choice-option',
  '.yt-judgment-option',
  '[class*="yt-option"]',
  '[class*="yt-choice"]',
  '[class*="yt-answer"]',
];

export const yuketangAdapter: PlatformAdapter = {
  id: 'yuketang',
  label: '雨课堂 yuketang',
  domains: ['yuketang.cn', 'yuketang.com'],
  verified: true,
  questionSelectors: [
    // 新版：题干节点（.item-type 的父级 / .problem-body 等）
    '.container-problem .item-body',
    '.container-problem .problem-content',
    '.container-problem .question-content',
    '.container-problem .problem-main',
    '.container-problem .problem-body',
    '.container-problem .question-body',
    // 旧版 yt- 家族
    '.yt-question-main',
    '.yt-question-stem',
    '.yt-question-content',
    '.yt-exam-question',
    '.yt-practice-question',
    '.yt-assessment-question',
    '.yt-quiz-question',
    '.yt-exam-item .yt-question',
    '.yt-stem-content',
    '.yt-question-description',
    '[class*="yt-question"]',
    // 单题容器兜底（题干与选项同容器，由 extractQuestionText 剔除选项）
    '.container-problem',
  ],
  optionSelectors: OPTION_SELECTORS,
  extractQuestionText(element: Element): string {
    return textWithoutOptions(element, OPTION_SELECTORS);
  },
};
