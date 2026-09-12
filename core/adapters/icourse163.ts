/**
 * 中国大学MOOC（icourse163.org）适配器。
 * 选择器依据公开页面结构推断，未经真实页面实测（verified=false）；
 * 未命中时自动回落通用选择器与启发式评分。
 */
import type { PlatformAdapter } from './types';

export const icourse163Adapter: PlatformAdapter = {
  id: 'icourse163',
  label: '中国大学MOOC',
  domains: ['icourse163.org'],
  questionSelectors: ['.icourse-question .content'],
  optionSelectors: ['.icourse-question .choice-item'],
};
