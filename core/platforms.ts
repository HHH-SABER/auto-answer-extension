/**
 * F5：平台注册表——内容脚本注入的平台清单（单一事实来源）。
 * background（动态注册/注销）与 options（平台管理 UI）共用。
 * 注入模式：runtime registration（chrome.scripting.registerContentScripts，persistAcrossSessions）。
 */

export interface PlatformDef {
  id: string;
  label: string;
  matches: string[];
}

export const PLATFORMS: PlatformDef[] = [
  {
    id: 'yuketang',
    label: '雨课堂（yuketang）',
    matches: ['*://*.yuketang.cn/*', '*://*.yuketang.com/*'],
  },
  {
    id: 'rainclassroom',
    label: '雨课堂（rainclassroom）',
    matches: ['*://*.rainclassroom.cn/*', '*://*.rainclassroom.com/*'],
  },
  {
    id: 'xuetangx',
    label: '学堂在线',
    matches: ['*://*.xuetangx.com/*'],
  },
  {
    id: 'zhihuishu',
    label: '智慧树',
    matches: ['*://*.zhihuishu.com/*'],
  },
  {
    id: 'icourse163',
    label: '中国大学MOOC',
    matches: ['*://*.icourse163.org/*'],
  },
  {
    id: 'chaoxing',
    label: '超星学习通',
    matches: ['*://*.chaoxing.com/*'],
  },
  {
    id: 'imooc',
    label: '慕课网',
    matches: ['*://*.imooc.com/*'],
  },
  {
    id: 'study163',
    label: '网易云课堂',
    matches: ['*://*.study.163.com/*'],
  },
  {
    id: 'bilibili',
    label: '哔哩哔哩',
    matches: ['*://*.bilibili.com/*'],
  },
];

/** 启用平台列表的 storage key（storage.sync） */
export const ENABLED_PLATFORMS_KEY = 'enabledPlatforms';

/** 默认全开（与历史版本行为一致，老用户无感升级） */
export function normalizeEnabledPlatforms(value: unknown): string[] {
  if (Array.isArray(value)) {
    const valid = new Set(PLATFORMS.map((p) => p.id));
    const filtered = value.filter((id): id is string => typeof id === 'string' && valid.has(id));
    return PLATFORMS.filter((p) => filtered.includes(p.id)).map((p) => p.id);
  }
  return PLATFORMS.map((p) => p.id); // 缺省 = 全部启用
}

/** 收集当前启用平台的全部 match 模式 */
export function enabledPlatformMatches(enabledIds: string[]): string[] {
  return PLATFORMS.filter((p) => enabledIds.includes(p.id)).flatMap((p) => p.matches);
}
