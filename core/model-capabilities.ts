/**
 * 模型多模态能力数据库与识别（纯函数，无外部依赖）。
 *
 * 用途：用户在 options 页输入解析/视觉模型名时，实时判定该模型是否支持图片输入（多模态），
 * 取代在供应商选项上手工标注"原生多模态/请接入视觉API"的静态备注。
 *
 * 匹配优先级：别名 → 精确 ID → 模型族前缀（最长优先）→ 名称特征启发式 → 未知。
 * 未知不猜测（返回 null），由调用方回落到供应商级默认（presets.providerSupportsVision）。
 *
 * 扩展方式（无需改算法）：
 * - 新模型：往 MODELS 加一行精确条目，或往 FAMILIES 加一条前缀（同一族的版本变体自动覆盖）
 * - 更新状态：改对应条目的 multimodal 即可
 *
 * 更新策略（2026-09-12 用户决策 = 方案 A）：库随扩展版本内置发布，无运行时拉取。
 * 时效性跟随发版节奏；发版 checklist 应包含核对 MODELS/FAMILIES 是否有新模型需要登记。
 */
import { t } from './i18n';

export interface ModelInfo {
  /** 规范化模型 ID（小写、连字符分隔；归一化规则见 normalizeModelName） */
  id: string;
  /** 供应商标注（展示用，如 DeepSeek / OpenAI / Ollama 本地） */
  vendor: string;
  /** 是否支持图片输入（多模态） */
  multimodal: boolean;
  /** 补充说明（展示在 UI 状态行） */
  note?: string;
}

export interface FamilyInfo {
  /** 模型族前缀（规范化形态），如 qwen-vl / glm-4.6v / deepseek-v4.1 */
  prefix: string;
  multimodal: boolean;
  note?: string;
}

export interface ModelCapability {
  /** true=多模态 / false=纯文本 / null=未收录（不猜测） */
  multimodal: boolean | null;
  /** 判定来源 */
  match: 'exact' | 'family' | 'heuristic' | 'none';
  /** 参与判定的规范化模型名 */
  normalized: string;
  /** 命中的库内条目（exact 为模型 ID，family 为前缀） */
  matchedKey?: string;
  note?: string;
}

// ============ 精确条目（点名的关键模型/易混模型必须逐条登记） ============
export const MODELS: ModelInfo[] = [
  // ---- DeepSeek（v4.1 起支持多模态；chat/reasoner/r1/v3 为纯文本） ----
  { id: 'deepseek-v4.1-flash', vendor: 'DeepSeek', multimodal: true, note: 'v4.1 起支持视觉输入' },
  { id: 'deepseek-chat', vendor: 'DeepSeek', multimodal: false },
  { id: 'deepseek-reasoner', vendor: 'DeepSeek', multimodal: false },
  { id: 'deepseek-v3', vendor: 'DeepSeek', multimodal: false },
  // ---- 智谱 GLM（5.2 为纯文本；5.3-Flash / 4.6V 系列为多模态） ----
  { id: 'glm-5.2', vendor: '智谱', multimodal: false, note: '纯文本；多模态用 glm-4.6v 系或 glm-5.3-flash' },
  { id: 'glm-5.3', vendor: '智谱', multimodal: false },
  { id: 'glm-5.1', vendor: '智谱', multimodal: false },
  { id: 'glm-4.7-flash', vendor: '智谱', multimodal: false },
  { id: 'glm-4.6', vendor: '智谱', multimodal: false },
  { id: 'glm-4-long', vendor: '智谱', multimodal: false },
  // ---- 通义千问（文本旗舰与视觉系并存） ----
  { id: 'qwen-plus', vendor: '通义', multimodal: false },
  { id: 'qwen-turbo', vendor: '通义', multimodal: false },
  { id: 'qwen-max', vendor: '通义', multimodal: false },
  { id: 'qwen-vl-plus', vendor: '通义', multimodal: true },
  { id: 'qwen-vl-max', vendor: '通义', multimodal: true },
  // ---- Moonshot Kimi ----
  { id: 'moonshot-v1-8k', vendor: 'Moonshot', multimodal: false },
  { id: 'moonshot-v1-32k', vendor: 'Moonshot', multimodal: false },
  { id: 'moonshot-v1-128k', vendor: 'Moonshot', multimodal: false },
  { id: 'kimi-k2', vendor: 'Moonshot', multimodal: false },
  { id: 'kimi-latest', vendor: 'Moonshot', multimodal: true },
  // ---- OpenAI / Anthropic / Google 代表型号 ----
  { id: 'gpt-4', vendor: 'OpenAI', multimodal: false },
  { id: 'gpt-3.5-turbo', vendor: 'OpenAI', multimodal: false },
];

// ============ 模型族前缀（同一族所有版本变体一次覆盖；匹配按前缀长度降序） ============
export const FAMILIES: FamilyInfo[] = [
  // DeepSeek
  { prefix: 'deepseek-v4.1', multimodal: true, note: 'v4.1 系列支持视觉输入' },
  { prefix: 'deepseek-r1', multimodal: false },
  // GLM：视觉系前缀更长，先于文本族命中（如 glm-4.6v 优先于 glm-4.6）
  { prefix: 'glm-5.3-flash', multimodal: true, note: '原生多模态' },
  { prefix: 'glm-4.6v', multimodal: true },
  { prefix: 'glm-4.1v', multimodal: true },
  { prefix: 'glm-4v', multimodal: true },
  { prefix: 'glm-ocr', multimodal: true },
  { prefix: 'glm-5', multimodal: false },
  { prefix: 'glm-4.7', multimodal: false },
  { prefix: 'glm-4.6', multimodal: false },
  { prefix: 'glm-4.5', multimodal: false },
  { prefix: 'glm-4', multimodal: false },
  // 通义
  { prefix: 'qwen-vl', multimodal: true },
  { prefix: 'qwen2-vl', multimodal: true },
  { prefix: 'qwen2.5-vl', multimodal: true },
  { prefix: 'qwen3-vl', multimodal: true },
  { prefix: 'qwen-omni', multimodal: true },
  { prefix: 'qwen2-omni', multimodal: true },
  { prefix: 'qwen2.5-omni', multimodal: true },
  { prefix: 'qwen3-omni', multimodal: true },
  { prefix: 'qvq', multimodal: true },
  { prefix: 'qwen2.5', multimodal: false },
  { prefix: 'qwen3', multimodal: false },
  { prefix: 'qwen2', multimodal: false },
  // OpenAI / Anthropic / Google
  { prefix: 'gpt-4o', multimodal: true },
  { prefix: 'gpt-4.1', multimodal: true },
  { prefix: 'gpt-4-turbo', multimodal: true },
  { prefix: 'gpt-4.5', multimodal: true },
  { prefix: 'gpt-5', multimodal: true },
  { prefix: 'o1', multimodal: true },
  { prefix: 'o3', multimodal: true },
  { prefix: 'o4-mini', multimodal: true },
  { prefix: 'gpt-4', multimodal: false },
  { prefix: 'gpt-3.5', multimodal: false },
  { prefix: 'claude-3', multimodal: true },
  { prefix: 'claude-sonnet-4', multimodal: true },
  { prefix: 'claude-opus-4', multimodal: true },
  { prefix: 'claude-haiku-4', multimodal: true },
  { prefix: 'claude-2', multimodal: false },
  { prefix: 'gemini', multimodal: true },
  // Moonshot
  { prefix: 'kimi-vl', multimodal: true },
  // 本地模型（Ollama / LM Studio 常见）
  { prefix: 'llava', multimodal: true },
  { prefix: 'minicpm-v', multimodal: true },
  { prefix: 'moondream', multimodal: true },
  { prefix: 'bakllava', multimodal: true },
  { prefix: 'internvl', multimodal: true },
  { prefix: 'llama3.2-vision', multimodal: true },
  { prefix: 'llama4', multimodal: true },
  { prefix: 'gemma3', multimodal: true },
  { prefix: 'llama3.2', multimodal: false },
  { prefix: 'llama3', multimodal: false },
  { prefix: 'gemma2', multimodal: false },
  { prefix: 'phi-3', multimodal: false },
  { prefix: 'phi-4', multimodal: false },
  { prefix: 'mistral', multimodal: false },
  // 字节豆包（视觉系后缀统一走启发式，文本系不登记以免误判）
  { prefix: 'doubao-vision', multimodal: true },
];

/** 简称别名（键为规范化形态；用于社区常见非正式写法） */
export const ALIASES: Record<string, string> = {
  gpt4o: 'gpt-4o',
  gpt41: 'gpt-4.1',
  ds4flash: 'deepseek-v4.1-flash',
};

const EXACT_MAP = new Map(MODELS.map((m) => [m.id, m]));
const SORTED_FAMILIES = [...FAMILIES].sort((a, b) => b.prefix.length - a.prefix.length);

/** 名称中的视觉特征词（启发式兜底，要求词边界/数字邻接，避免子串误伤） */
const VISION_HINT = /(?:^|[-_.]|[0-9])(?:vl|vision|omni|ocr)(?:[-_.]|[0-9]|$)/;

/**
 * 模型名归一化：
 * - 小写、下划线转连字符、去除首尾空白
 * - 去组织前缀（"qwen/qwen2.5-vl" → "qwen2.5-vl"，取最后一段路径）
 * - 去 Ollama 风格标签（"qwen2.5vl:7b" → "qwen2.5vl"）
 * - 去日期后缀（"-0809" / "-20250801"）
 */
export function normalizeModelName(raw: string): string {
  let n = (raw ?? '').trim().toLowerCase();
  if (!n) return '';
  n = n.replace(/_/g, '-');
  const slash = n.lastIndexOf('/');
  if (slash >= 0) n = n.slice(slash + 1);
  const colon = n.indexOf(':');
  if (colon > 0) n = n.slice(0, colon);
  n = n.replace(/-{2,}/g, '-');
  // 去日期/编号后缀（-0809 / -20250801；4 位以下短编号如 -8k/-72b 不受影响）
  n = n.replace(/[-.]?\d{4,8}$/, '');
  return n.replace(/-+$/, '');
}

/** 前缀命中要求词边界（后随字符为结尾或连字符）；版本号中的"."不是边界（glm-4v 不得吞 glm-4.6v 之类，qwen2 不得吞 qwen2.5vl） */
function boundaryOk(name: string, prefixLen: number): boolean {
  const c = name[prefixLen];
  return c === undefined || c === '-';
}

/**
 * 识别模型是否多模态。
 * 不抛错；未收录时 multimodal=null（调用方回落供应商级默认）。
 */
export function detectModelMultimodal(raw: string): ModelCapability {
  const normalized = normalizeModelName(raw);
  if (!normalized) return { multimodal: null, match: 'none', normalized };

  const aliased = ALIASES[normalized] ?? normalized;

  const exact = EXACT_MAP.get(aliased);
  if (exact) {
    return { multimodal: exact.multimodal, match: 'exact', normalized, matchedKey: exact.id, note: exact.note };
  }

  const family = SORTED_FAMILIES.find((f) => aliased.startsWith(f.prefix) && boundaryOk(aliased, f.prefix.length));
  if (family) {
    return { multimodal: family.multimodal, match: 'family', normalized, matchedKey: family.prefix, note: family.note };
  }

  if (VISION_HINT.test(aliased)) {
    return { multimodal: true, match: 'heuristic', normalized };
  }

  return { multimodal: null, match: 'none', normalized };
}

/** 能力判定 → 单行 UI 状态文案（✓ 多模态 / ✗ 纯文本 / ？未收录） */
export interface CapabilityLine {
  text: string;
  level: 'ok' | 'warn';
}

/**
 * 把 detectModelMultimodal 结果渲染为单行状态文案。
 * @param visionField 视觉模型字段场景：判定为纯文本时给出"图片题将失败"强提示
 *   （视觉链路发纯文本模型必失败，警示力度需高于解析字段）
 */
export function formatCapabilityLine(name: string, visionField = false): CapabilityLine {
  const cap = detectModelMultimodal(name);
  // 库内 note（如"原生多模态"）为模型数据，不做 i18n；仅拼接分隔符
  const notePart = cap.note ? ` · ${cap.note}` : '';
  switch (cap.multimodal) {
    case true:
      if (cap.match === 'heuristic') {
        return { text: t('model.cap.okHeuristic', name), level: 'ok' };
      }
      return { text: t('model.cap.ok', name, notePart), level: 'ok' };
    case false:
      if (visionField) {
        return { text: t('model.cap.textOnlyVision', name, notePart), level: 'warn' };
      }
      return { text: t('model.cap.textOnly', name, notePart), level: 'warn' };
    default:
      return { text: t('model.cap.unknown', name), level: 'warn' };
  }
}
