/**
 * B3 平台适配器：接口定义。
 *
 * 每个学习平台一个适配器模块，持有该平台专属的题目/选项选择器（按优先级有序）。
 * 检测顺序（见 core/detect.ts）：平台适配器选择器 → 通用选择器 → 启发式评分兜底。
 * 新增平台 = 新增一个适配器模块并在 index.ts 注册，通用启发式零改动。
 */

export interface PlatformAdapter {
  /** 平台 ID（与 core/platforms.ts PLATFORMS 的 id 一致） */
  id: string;
  /** 人类可读名（日志用） */
  label: string;
  /** 匹配的域名后缀（不含前导点；hostname === domain 或 hostname.endsWith('.' + domain)） */
  domains: string[];
  /** 平台专属题干选择器（优先级有序，先具体后通配） */
  questionSelectors: string[];
  /** 平台专属选项选择器（优先级有序） */
  optionSelectors: string[];
  /** 选择器是否经过真实页面实测（false = 依据公开结构推断，未实测） */
  verified?: boolean;
  /** 题干文本提取覆盖（默认通用增强提取 enhancedTextExtraction） */
  extractQuestionText?(el: Element): string;
  /** 选项文本提取覆盖 */
  extractOptionText?(el: Element): string;
}
