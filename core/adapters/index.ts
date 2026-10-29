/**
 * B3 平台适配器注册表。
 *
 * - resolveAdapterByHostname：按 hostname 后缀解析适配器（纯函数，可单测）
 * - getActiveAdapter：内容脚本运行时入口（取当前页面 hostname）
 * - mergeSelectors：适配器选择器在前、通用在后、按字符串去重
 */
import type { PlatformAdapter } from './types';
import { yuketangAdapter } from './yuketang';
import { rainclassroomAdapter } from './rainclassroom';
import { xuetangxAdapter } from './xuetangx';
import { zhihuishuAdapter } from './zhihuishu';
import { icourse163Adapter } from './icourse163';
import { chaoxingAdapter } from './chaoxing';
import { imoocAdapter } from './imooc';
import { study163Adapter } from './study163';
import { bilibiliAdapter } from './bilibili';

export type { PlatformAdapter } from './types';

const ADAPTER_LIST: PlatformAdapter[] = [
  yuketangAdapter,
  rainclassroomAdapter,
  xuetangxAdapter,
  zhihuishuAdapter,
  icourse163Adapter,
  chaoxingAdapter,
  imoocAdapter,
  study163Adapter,
  bilibiliAdapter,
];

/** 按平台 ID 取适配器（找不到返回 null） */
export function getAdapterById(id: string): PlatformAdapter | null {
  return ADAPTER_LIST.find((a) => a.id === id) ?? null;
}

/** hostname 精确等于 domain 或以 "." + domain 结尾（防 notyuketang.cn 误命中） */
function matchesDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/** 按 hostname 解析平台适配器；非目标平台返回 null（调用方回落通用检测） */
export function resolveAdapterByHostname(hostname: string): PlatformAdapter | null {
  const h = hostname.toLowerCase();
  return ADAPTER_LIST.find((a) => a.domains.some((d) => matchesDomain(h, d))) ?? null;
}

/** 内容脚本运行时入口：当前页面的适配器 */
export function getActiveAdapter(): PlatformAdapter | null {
  const hostname = typeof location !== 'undefined' ? location.hostname : '';
  return hostname ? resolveAdapterByHostname(hostname) : null;
}

/**
 * 合并平台专属与通用选择器：平台优先、去重、保持相对顺序。
 * （适配器选择器整体前置 = 平台精确选择器先于通配模式命中，是 B3 的核心收益）
 */
export function mergeSelectors(platformSelectors: string[], genericSelectors: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const selector of [...platformSelectors, ...genericSelectors]) {
    if (seen.has(selector)) continue;
    seen.add(selector);
    out.push(selector);
  }
  return out;
}
