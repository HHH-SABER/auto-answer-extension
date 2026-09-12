/**
 * 雨课堂（rainclassroom.cn / rainclassroom.com）适配器。
 * 与 yuketang 同源同 DOM 约定（yt- 前缀类名），选择器直接复用雨课堂适配器。
 */
import type { PlatformAdapter } from './types';
import { yuketangAdapter } from './yuketang';

export const rainclassroomAdapter: PlatformAdapter = {
  ...yuketangAdapter,
  id: 'rainclassroom',
  label: '雨课堂 rainclassroom',
  domains: ['rainclassroom.cn', 'rainclassroom.com'],
};
