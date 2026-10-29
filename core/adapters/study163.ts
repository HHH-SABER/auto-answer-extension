/**
 * 网易云课堂（study.163.com）适配器。
 * 选择器为初版推测（未经实测）；未命中时回落通用选择器。
 */
import type { PlatformAdapter } from './types';

export const study163Adapter: PlatformAdapter = {
  id: 'study163',
  label: '网易云课堂',
  domains: ['study.163.com'],
  questionSelectors: ['.j-question', '.question-content', '.exam-question'],
  optionSelectors: ['.j-option', '.option-item'],
};
