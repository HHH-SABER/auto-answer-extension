/**
 * 加密字体检测（雨课堂 / 学堂在线 / 超星系）。
 *
 * 背景：这些平台用自定义字体做「字形改码」——DOM 里的字符码位被替换（例如把「党」存成「0」），
 * 浏览器用加密字体把码位渲染成正确字形，于是页面看起来正常，但 innerText / 复制出来是乱码。
 * 这类文本无法通过清洗修复，只能改用「看渲染结果」的路径（截图 → 视觉模型 / OCR）。
 *
 * 判定依据（任一命中即视为加密字体）：
 * 1. 计算样式里的 font-family 命中已知加密字体命名（encrypted / cxsecret / obfuscat…）
 * 2. font-family 是哈希样式名，且该 family 确实来自页面 @font-face 声明（自定义字体）
 */

/** 已知加密字体命名特征 */
const ENCRYPTED_FONT_HINT = /encrypted|obfuscat|secret|scramble|shuffle|cxsecret/i;

/** 常见系统中文字体/无衬线兜底，出现这些说明没有走自定义字体 */
const COMMON_FONT_HINT =
  /(system-ui|-apple-system|blinkmacsystemfont|segoe|roboto|helvetica|arial|sans-serif|serif|monospace|pingfang|microsoft yahei|微软雅黑|simsun|宋体|simhei|黑体|dengxian|等线|noto|source han|思源)/i;

/** 哈希样式的字体名（如 a3f9c2、font_x8k2） */
const HASH_FONT_HINT = /^[a-z0-9_-]{5,}$/i;

/** 纯函数：字体名是否像加密字体 */
export function isEncryptedFontFamily(family: string): boolean {
  return ENCRYPTED_FONT_HINT.test(family ?? '');
}

export interface FontFaceInfo {
  /** 小写 family 名 */
  family: string;
  /** 是否用 base64 内联（雨课堂/学堂在线把加密字体直接内联在 style 里） */
  inline: boolean;
  /** @font-face 的 src 原文（用于取出字体 URL / dataURL 做字形还原） */
  src: string;
}

/** 收集页面 @font-face 声明（family + 是否内联 + src） */
export function collectFontFaces(doc: Document, limit = 400): FontFaceInfo[] {
  const faces = new Map<string, FontFaceInfo>();
  let scanned = 0;
  for (const sheet of Array.from(doc.styleSheets ?? [])) {
    const rules: CSSRuleList | null = (() => {
      try {
        return (sheet as CSSStyleSheet).cssRules ?? null;
      } catch {
        return null; // 跨域样式表不可读
      }
    })();
    if (!rules) continue;
    for (const rule of Array.from(rules)) {
      scanned++;
      if (scanned > limit) return [...faces.values()];
      if (typeof CSSFontFaceRule === 'undefined' || !(rule instanceof CSSFontFaceRule)) continue;
      const family = (rule.style.getPropertyValue('font-family') ?? '').replace(/["']/g, '').trim().toLowerCase();
      if (!family) continue;
      const src = rule.style.getPropertyValue('src') ?? '';
      const inline = /data:(?:application|font)\/[\w.+-]*font|data:font\/|base64/.test(src);
      const prev = faces.get(family);
      faces.set(family, { family, inline: inline || (prev?.inline ?? false), src: src || (prev?.src ?? '') });
    }
  }
  return [...faces.values()];
}

/** 收集页面 @font-face 声明的 family 名（小写；兼容旧调用） */
export function collectFontFaceFamilies(doc: Document, limit = 400): string[] {
  return collectFontFaces(doc, limit).map((f) => f.family);
}

/** 平台用于标记加密文本的类名（自身 / 祖先 / 后代任一命中即算） */
const ENCRYPTED_MARKER_SELECTORS = [
  '.font-cxsecret',
  '.xuetangx-com-encrypted-font',
  '.xuetangx-com-font-decrypting',
  '.xuetangx-com-font-decrypt-failed',
];

/**
 * 元素是否带平台加密标记类名。
 * 覆盖三种位置：元素自身、最近的祖先（题干容器被标记）、内部密文节点（选项被标记）。
 */
export function hasEncryptedMarkerClass(el: Element): boolean {
  const selector = ENCRYPTED_MARKER_SELECTORS.join(',');
  try {
    if (el.matches(selector)) return true;
    if (el.closest(selector)) return true;
    return el.querySelector(selector) !== null;
  } catch {
    return false;
  }
}

/**
 * 元素是否使用了加密字体。
 * @param faces 预先收集的 @font-face 信息（批量检测时复用，避免重复扫描样式表）
 */
export function hasEncryptedFont(el: Element | null, faces?: FontFaceInfo[] | string[]): boolean {
  if (!el) return false;
  try {
    // 社区脚本（学习通助手 / OCS 雨课堂）实测的加密标记类名：
    // 直接把密文节点标记出来，比按字体家族名推断更可靠
    if (hasEncryptedMarkerClass(el)) return true;

    const computed = el.ownerDocument.defaultView?.getComputedStyle(el).fontFamily ?? '';
    if (!computed) return false;
    if (isEncryptedFontFamily(computed)) return true;

    const declared = (faces ?? collectFontFaces(el.ownerDocument)).map((f) =>
      typeof f === 'string' ? { family: f.toLowerCase(), inline: false } : f,
    );
    if (declared.length === 0) return false;

    const first = computed.split(',')[0]?.replace(/["']/g, '').trim().toLowerCase() ?? '';
    if (!first || COMMON_FONT_HINT.test(first)) return false;

    const face = declared.find((f) => f.family === first);
    if (!face) return false;

    // 已知加密命名 / base64 内联字体（雨课堂特征）/ 哈希家族名
    return isEncryptedFontFamily(face.family) || face.inline || HASH_FONT_HINT.test(first);
  } catch {
    return false;
  }
}

/**
 * 文本是否明显被字形改码污染（仅作日志/兜底信号，不单独触发截图路径）。
 * 例：`"0.始终拥有坚实基础"是中国共产党优秀特质` —— 中文句子中出现孤立 ASCII 字符。
 */
export function looksGarbled(text: string): boolean {
  const value = String(text ?? '');
  if (value.length < 12) return false;
  const compact = value.replace(/\s+/g, '');
  const cjk = (compact.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  if (cjk < 8) return false;
  // 前后都不是 ASCII 字母数字 → 孤立字符（"5G" 这种连续串不算）
  const isolated = compact.match(/(?<![0-9A-Za-z])[0-9A-Za-z](?![0-9A-Za-z])/g) ?? [];
  return isolated.length >= 1 && cjk / compact.length >= 0.75;
}
