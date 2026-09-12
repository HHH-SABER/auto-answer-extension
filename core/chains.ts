/**
 * 解析/视觉双链路解析（纯函数，无 AI SDK 依赖）。
 *
 * 视觉链路与解析供应商解耦，按优先级解析：
 *   1. 本地视觉模型（localVisionEnabled）
 *   2. 独立视觉 API（visionIndependent）
 *   3. 跟随解析供应商（仅原生多模态预设；DeepSeek 等无视觉模型 → 不可用）
 *
 * 解析链路：本地解析模型（localParseEnabled）> 云供应商/自定义。
 * 本地端点（Ollama / LM Studio / vLLM 等 OpenAI 兼容服务）无需 API 密钥。
 */
import type { Settings } from './types';
import { PROVIDER_PRESETS, providerSupportsVision } from './presets';
import { t } from './i18n';

export interface ChainConfig {
  baseUrl: string;
  /** 本地端点无需密钥（空串），由 providers 层注入占位符通过 SDK 校验 */
  apiKey: string;
  model: string;
  /** 来源标注（如 通义千问 / 本地视觉模型；随用户语言） */
  label: string;
  /** 本地端点标记：免密钥校验 */
  local: boolean;
}

/** 供应商预设 → 来源标注键（custom 不走此处） */
function providerLabelKey(providerId: string): 'provider.qwen' | 'provider.deepseek' | 'provider.moonshot' | 'provider.glm' {
  switch (providerId) {
    case 'deepseek':
      return 'provider.deepseek';
    case 'moonshot':
      return 'provider.moonshot';
    case 'glm':
      return 'provider.glm';
    default:
      return 'provider.qwen';
  }
}

/** 解析链路：本地解析优先，其次云供应商/自定义；配置不完整返回 null */
export function resolveParsingChain(settings: Settings): ChainConfig | null {
  if (settings.localParseEnabled) {
    if (!settings.localParseBaseUrl.trim() || !settings.localParseModel.trim()) return null;
    return {
      baseUrl: settings.localParseBaseUrl.trim(),
      apiKey: '',
      model: settings.localParseModel.trim(),
      label: t('provider.localParse'),
      local: true,
    };
  }
  if (settings.providerId === 'custom') {
    if (!settings.baseUrl.trim() || !settings.modelName.trim()) return null;
    return {
      baseUrl: settings.baseUrl.trim(),
      apiKey: settings.apiKey,
      model: settings.modelName.trim(),
      label: t('provider.thirdParty'),
      local: false,
    };
  }
  const preset = PROVIDER_PRESETS[settings.providerId];
  const model = settings.modelName.trim() || preset.model;
  if (!model) return null;
  return {
    baseUrl: preset.baseUrl,
    apiKey: settings.apiKey,
    model,
    label: t(providerLabelKey(settings.providerId)),
    local: false,
  };
}

/** 视觉链路：本地视觉 > 独立视觉 API > 跟随解析供应商；不可用返回 null */
export function resolveVisionChain(settings: Settings): ChainConfig | null {
  // 1. 本地视觉模型
  if (settings.localVisionEnabled) {
    if (!settings.localVisionBaseUrl.trim() || !settings.localVisionModel.trim()) return null;
    return {
      baseUrl: settings.localVisionBaseUrl.trim(),
      apiKey: '',
      model: settings.localVisionModel.trim(),
      label: t('provider.localVision'),
      local: true,
    };
  }
  // 2. 独立视觉 API（与解析供应商解耦）
  if (settings.visionIndependent) {
    if (settings.visionProviderId === 'custom') {
      if (!settings.visionCustomBaseUrl.trim() || !settings.visionModel.trim()) return null;
      return {
        baseUrl: settings.visionCustomBaseUrl.trim(),
        apiKey: settings.visionApiKey,
        model: settings.visionModel.trim(),
        label: t('provider.thirdParty'),
        local: false,
      };
    }
    const preset = PROVIDER_PRESETS[settings.visionProviderId];
    if (!preset) return null;
    const model = settings.visionModel.trim() || preset.visionModel;
    if (!model) return null; // 无视觉模型的供应商（如 DeepSeek）
    return {
      baseUrl: preset.baseUrl,
      apiKey: settings.visionApiKey,
      model,
      label: t(providerLabelKey(settings.visionProviderId)),
      local: false,
    };
  }
  // 3. 跟随解析供应商：仅本地解析关闭 + 原生多模态时可用
  if (settings.localParseEnabled) return null;
  if (settings.providerId === 'custom') {
    if (!settings.baseUrl.trim() || !settings.visionModel.trim()) return null;
    return {
      baseUrl: settings.baseUrl.trim(),
      apiKey: settings.apiKey,
      model: settings.visionModel.trim(),
      label: t('provider.thirdParty'),
      local: false,
    };
  }
  if (!providerSupportsVision(settings.providerId)) return null;
  const preset = PROVIDER_PRESETS[settings.providerId];
  const model = settings.visionModel.trim() || preset.visionModel;
  if (!model) return null;
  return {
    baseUrl: preset.baseUrl,
    apiKey: settings.apiKey,
    model,
    label: t(providerLabelKey(settings.providerId)),
    local: false,
  };
}

/** 视觉链路是否已接入（配置完整且密钥就绪）；content 脚本据此决定图片题是否截图 */
export function isVisionConfigured(settings: Settings): boolean {
  const chain = resolveVisionChain(settings);
  return !!chain && (chain.local || !!chain.apiKey);
}

/** D2：可用强模型名（本地/自定义不分级；用户覆盖等于强模型时无升级意义） */
export function strongModelFor(settings: Settings): string | null {
  if (settings.localParseEnabled) return null;
  if (settings.providerId === 'custom') return null;
  const preset = PROVIDER_PRESETS[settings.providerId];
  if (!preset.strongModel) return null;
  const tier1 = settings.modelName.trim() || preset.model;
  return preset.strongModel !== tier1 ? preset.strongModel : null;
}

/** D2：是否存在可用的二级升级模型 */
export function hasStrongModel(settings: Settings): boolean {
  return settings.tieredModel && strongModelFor(settings) !== null;
}

/** 解析链路来源标注（background 批量结果 / providers finish 共用） */
export function parsingLabel(settings: Settings): string {
  if (settings.localParseEnabled) return t('provider.localParse');
  return settings.providerId === 'custom' ? t('provider.thirdParty') : t(providerLabelKey(settings.providerId));
}

/** 答案来源标注：视觉链路不分级（无视觉强模型预设，升级即重问同一模型） */
export function sourceLabel(settings: Settings, visionChain: ChainConfig | null, tier: 1 | 2): string {
  const base = visionChain ? visionChain.label : parsingLabel(settings);
  const visionSuffix = visionChain && !visionChain.local ? t('chain.suffix.vision') : '';
  const tierSuffix = !visionChain && tier === 2 ? t('chain.suffix.strong') : '';
  return `${base}${tierSuffix}${visionSuffix}`;
}

export interface VisionStatus {
  level: 'ok' | 'warn';
  /** 接入状态与场景提示（options 页状态指示） */
  text: string;
}

/** 视觉接入状态（options 页指示器；提示语为产品文案，测试精确断言） */
export function getVisionStatus(settings: Settings): VisionStatus {
  if (settings.localVisionEnabled) {
    const chain = resolveVisionChain(settings);
    return chain
      ? { level: 'ok', text: t('vision.status.ok', chain.label, chain.model) }
      : { level: 'warn', text: t('vision.status.warnLocalIncomplete') };
  }
  if (settings.visionIndependent) {
    const chain = resolveVisionChain(settings);
    if (chain && (chain.local || chain.apiKey)) {
      return { level: 'ok', text: t('vision.status.okIndependent', chain.label, chain.model) };
    }
    return settings.visionProviderId === 'custom'
      ? { level: 'warn', text: t('vision.status.warnIndependentCustom') }
      : { level: 'warn', text: t('vision.status.warnIndependentKey') };
  }
  // 跟随解析供应商
  if (settings.localParseEnabled) {
    return { level: 'warn', text: t('vision.status.warnNoVision') };
  }
  if (settings.providerId === 'custom') {
    return resolveVisionChain(settings)
      ? { level: 'ok', text: t('vision.status.okShared') }
      : { level: 'warn', text: t('vision.status.warnCustomNoModel') };
  }
  if (providerSupportsVision(settings.providerId)) {
    const chain = resolveVisionChain(settings)!;
    return { level: 'ok', text: t('vision.status.okNative', chain.label, chain.model) };
  }
  return { level: 'warn', text: t('vision.status.warnNoVision') };
}
