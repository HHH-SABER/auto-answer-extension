/**
 * 视频控制类型定义（与 core/adapters/types.ts 同风格，但字段面向播放器）。
 */

export interface VideoPlatformDef {
  id: string;
  label: string;
  /** 精确后缀匹配（防 notbilibili.com 一类误判） */
  domains: string[];
  /** 播放器根节点选择器：限定查找范围，避免命中广告/预览 */
  playerRoot?: string[];
  /** 下一节控件选择器（按优先级） */
  nextButton?: string[];
  /** 课程目录项选择器（用于「当前项的下一个兄弟」兜底） */
  chapterList?: string[];
  /** 是否为单页应用（路由切换不销毁文档） */
  isSPA: boolean;
  /** 选择器是否已实测校准（false = 初版推测，需真机验证） */
  verified?: boolean;
}

/** 视频控制运行时配置（由 Settings 投影而来） */
export interface VideoControlConfig {
  enabled: boolean;
  defaultRate: number;
  rateStep: number;
  autoNext: boolean;
  keepPlaying: boolean;
  resumeAcrossPages: boolean;
  showOverlay: boolean;
}

/** 控制条渲染状态 */
export interface OverlayState {
  rate: number;
  /** 加减步进（默认 0.25） */
  step?: number;
  autoNext: boolean;
  keepPlaying: boolean;
  remainingText: string;
  expanded: boolean;
}
