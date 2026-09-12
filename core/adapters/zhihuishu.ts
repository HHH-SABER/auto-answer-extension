/**
 * 智慧树（zhihuishu.com）适配器。
 * 暂无实测的平台专属选择器——注册空列表以占位（检测回落通用选择器与启发式），
 * 后续实测后把选择器补入本模块即可，检测链路零改动。
 */
import type { PlatformAdapter } from './types';

export const zhihuishuAdapter: PlatformAdapter = {
  id: 'zhihuishu',
  label: '智慧树',
  domains: ['zhihuishu.com'],
  questionSelectors: [],
  optionSelectors: [],
};
