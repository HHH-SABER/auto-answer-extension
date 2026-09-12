/**
 * 雨课堂（yuketang.cn / yuketang.com）适配器。
 * 雨课堂页面 DOM 使用 yt- 前缀类名家族（yt-question / yt-option 等），
 * 该家族已从通用选择器列表迁出（在其他平台上是纯噪音）。
 */
import type { PlatformAdapter } from './types';

export const yuketangAdapter: PlatformAdapter = {
  id: 'yuketang',
  label: '雨课堂 yuketang',
  domains: ['yuketang.cn', 'yuketang.com'],
  verified: true, // yt- 家族为雨课堂真实使用的类名前缀
  questionSelectors: [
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
  ],
  optionSelectors: [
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
  ],
};
