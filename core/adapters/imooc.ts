/**
 * 慕课网（imooc.com）适配器。
 * 该站主要用于视频课程，题目面板场景较少；选择器为初版推测（未经实测）。
 * 未命中时自动回落通用选择器与启发式评分。
 */
import type { PlatformAdapter } from './types';

export const imoocAdapter: PlatformAdapter = {
  id: 'imooc',
  label: '慕课网',
  domains: ['imooc.com'],
  questionSelectors: ['.question-content', '.exam-question .content'],
  optionSelectors: ['.question-option', '.choice-item'],
};
