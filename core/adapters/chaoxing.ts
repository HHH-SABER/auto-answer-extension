/**
 * 超星学习通（chaoxing.com）适配器。
 * 选择器依据超星作业/考试页公开结构（.TiMu / .Zy_TItle / .Zy_ulTop）推断，
 * 未经真实页面实测（verified=false）；未命中时自动回落通用选择器与启发式评分。
 */
import type { PlatformAdapter } from './types';

export const chaoxingAdapter: PlatformAdapter = {
  id: 'chaoxing',
  label: '超星学习通',
  domains: ['chaoxing.com'],
  verified: false,
  questionSelectors: [
    '.TiMu .Zy_TItle',
    '.TiMu .Zy_TItle .clearfix',
    '.questionLi .subject',
    '.TiMu',
  ],
  optionSelectors: [
    '.Zy_ulTop li',
    '.TiMu ul.answerList li',
    '.TiMu ul li',
    '.questionLi ul li',
  ],
};
