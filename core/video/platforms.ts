/**
 * 视频平台注册表（倍速 / 自动连播 / 后台保活的站点适配）。
 *
 * 选择器为初版推测（verified: false），需在真机逐站校准后置 true。
 * 未命中的站点一律使用 generic 兜底（纯文本匹配「下一节」类按钮）。
 */
import type { VideoPlatformDef } from './types';

export const VIDEO_PLATFORMS: VideoPlatformDef[] = [
  {
    id: 'imooc',
    label: '慕课网',
    domains: ['imooc.com'],
    playerRoot: ['.video-wrap', '#video-container', '.course-video', '.js-video'],
    nextButton: ['.js-next', '.next-btn', '[data-action="next"]', 'a[title*="下一"]'],
    chapterList: ['.course-chapter li', '.chapter-list li', '.js-chapter-item'],
    isSPA: true,
    verified: false,
  },
  {
    id: 'icourse163',
    label: '中国大学MOOC',
    domains: ['icourse163.org'],
    playerRoot: ['.mvideo', '#video', '.j-video', '.course-video'],
    nextButton: ['.nextBtn', '.u-btn-next', '.js-next', 'a[title*="下一"]'],
    chapterList: ['.j-chapterList li', '.course-chapter li', '.u-list li'],
    isSPA: false,
    verified: false,
  },
  {
    id: 'study163',
    label: '网易云课堂',
    domains: ['study.163.com'],
    playerRoot: ['.j-courseVideo', '#video', '.video-box', '.course-video'],
    nextButton: ['.u-btn-next', '.next-btn', '.js-next'],
    chapterList: ['.j-chapter li', '.chapter-list li', '.u-list li'],
    isSPA: true,
    verified: false,
  },
  {
    id: 'bilibili',
    label: '哔哩哔哩',
    domains: ['bilibili.com'],
    playerRoot: ['#bilibili-player', '.bpx-player-container'],
    nextButton: ['.bpx-player-ctrl-next'],
    chapterList: ['.list-box li', '.video-pod__item', '.cur-list li'],
    isSPA: true,
    verified: false,
  },
];

/** 站点级通用兜底（无平台适配时使用） */
export const GENERIC_VIDEO_PLATFORM: VideoPlatformDef = {
  id: 'generic',
  label: '通用',
  domains: [],
  nextButton: [],
  chapterList: [],
  isSPA: false,
  verified: true,
};

/** 精确后缀匹配：bilibili.com 命中 www.bilibili.com，不命中 notbilibili.com */
export function hostMatchesDomain(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase();
  const target = domain.toLowerCase();
  return host === target || host.endsWith(`.${target}`);
}

/** 按 hostname 解析站点适配；未命中返回 generic */
export function resolveVideoPlatform(hostname: string): VideoPlatformDef {
  return VIDEO_PLATFORMS.find((p) => p.domains.some((d) => hostMatchesDomain(hostname, d))) ?? GENERIC_VIDEO_PLATFORM;
}
