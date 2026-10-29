/**
 * 哔哩哔哩（bilibili.com）适配器。
 *
 * 说明：B 站以视频为主，插件在此站点的主要能力是视频控制（倍速/连播/保活）；
 * 题目选择器为「互动视频/课程测验」场景的推测值，未经实测。
 */
import type { PlatformAdapter } from './types';

export const bilibiliAdapter: PlatformAdapter = {
  id: 'bilibili',
  label: '哔哩哔哩',
  domains: ['bilibili.com'],
  questionSelectors: ['.quiz-question', '.question-content'],
  optionSelectors: ['.quiz-option', '.option-item'],
};
