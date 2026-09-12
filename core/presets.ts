import type { ProviderId } from './types';

/**
 * B1 供应商预设（均走 OpenAI 兼容协议）。
 * 独立于 providers.ts（不引入 AI SDK），供 content 脚本与链路解析（chains.ts）轻量引用。
 */
export interface ProviderPreset {
  label: string;
  baseUrl: string;
  /** D2 一级模型（便宜档，日常请求默认） */
  model: string;
  /** D2 二级模型（强模型，低置信升级时使用；空串 = 无升级，维持一级） */
  strongModel: string;
  visionModel: string;
  /** 需要授权的域名模式；null = custom（按用户 baseUrl 运行时推导） */
  originPattern: string | null;
}

export const PROVIDER_PRESETS: Record<ProviderId, ProviderPreset> = {
  qwen: {
    label: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    strongModel: 'qwen-max',
    visionModel: 'qwen-vl-plus',
    originPattern: 'https://dashscope.aliyuncs.com/*',
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    strongModel: 'deepseek-reasoner',
    // DeepSeek 平台暂无视觉模型（providerSupportsVision=false），图片题走本地 OCR 兜底
    visionModel: '',
    originPattern: 'https://api.deepseek.com/*',
  },
  moonshot: {
    label: 'Moonshot Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    strongModel: 'moonshot-v1-32k',
    visionModel: 'moonshot-v1-8k-vision-preview',
    originPattern: 'https://api.moonshot.cn/*',
  },
  glm: {
    label: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4.7-flash',
    strongModel: 'glm-5.3',
    visionModel: 'glm-4.6v-flash',
    originPattern: 'https://open.bigmodel.cn/*',
  },
  custom: {
    label: '自定义（OpenAI 兼容）',
    baseUrl: '',
    model: '',
    strongModel: '',
    visionModel: '',
    originPattern: null,
  },
};

/** 无视觉模型的供应商预设：图片题不发截图，直接走本地 OCR 兜底（background 侧再剥图兜底） */
const NO_VISION_PROVIDERS: readonly ProviderId[] = ['deepseek'];

/** 供应商预设是否支持视觉（读图）；custom 按用户端点能力视为支持 */
export function providerSupportsVision(providerId: ProviderId): boolean {
  return !NO_VISION_PROVIDERS.includes(providerId);
}
