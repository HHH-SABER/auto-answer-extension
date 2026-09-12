/**
 * 学堂在线（xuetangx.com）适配器。
 * 选择器依据公开页面结构推断，未经真实页面实测（verified=false）；
 * 未命中时自动回落通用选择器与启发式评分。
 */
import type { PlatformAdapter } from './types';

export const xuetangxAdapter: PlatformAdapter = {
  id: 'xuetangx',
  label: '学堂在线',
  domains: ['xuetangx.com'],
  questionSelectors: ['.xuetangx-question .title'],
  optionSelectors: ['.xuetangx-question .option-item'],
};
