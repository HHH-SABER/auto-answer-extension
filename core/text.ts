/**
 * 文本归一化与比较工具（纯函数，无浏览器依赖，可单测）。
 *
 * 设计原则：只做"无损归一化"。
 * 历史版本中存在约 200 条字符级"OCR 纠错"映射（'在'→'再'、'天'→'夫' 等），
 * 它们无法区分 OCR 错字与正常文字，会把大量正确中文改写为错误内容，已移除。
 */

/** 清理文本：控制字符/零宽字符/私有区字符移除、空白归一、全角转半角、去 HTML 标签 */
export function cleanText(text: string): string {
  if (!text) return text;

  // 1. 移除控制字符（保留换行符、制表符）
  // eslint-disable-next-line no-control-regex -- 控制字符清洗正是本函数职责
  text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  // 2. 移除无法解码的替换字符、零宽字符与私有区字符（雨课堂乱码占位）
  text = text.replace(/\uFFFD+/g, '');
  text = text.replace(/[\u200B-\u200F\uFEFF\u2060\u180E]/g, '');
  text = text.replace(/[\uE000-\uF8FF]/g, '');

  // 3. 各类 Unicode 空白统一为普通空格
  text = text.replace(/[\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, ' ');

  // 4. 全角 ASCII（FF01-FF5E）统一转半角
  text = text.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));

  // 5. 移除 HTML 标签
  text = text.replace(/<[^>]+>/g, '');

  // 6. 合并空白并修剪
  text = text.replace(/\s+/g, ' ').trim();

  return text;
}

/** 从文本中提取选项字母（如 "A. xxx" / "A、" / "A）" → "A"） */
export function extractOptionLetter(text: string): string | null {
  if (!text) return null;
  const match = text.trim().match(/^([A-Ja-j])\s*[.、:：)）]/);
  return match ? match[1]!.toUpperCase() : null;
}

/** 移除选项前缀（字母或数字编号），返回纯内容文本 */
export function stripOptionPrefix(text: string): string {
  if (!text) return '';
  return text
    .trim()
    .replace(/^[A-Ja-j]\s*[.、:：)）]\s*/, '')
    .replace(/^\d+\s*[.、:：)）]\s*/, '')
    .trim();
}

/** 归一化文本用于比较（小写、去空白） */
export function normalizeForCompare(text: string): string {
  return (text || '').toLowerCase().replace(/\s+/g, '');
}

/** 题库主键归一化：清理 + 去标点 + 小写 */
export function normalizeQuestionKey(question: string): string {
  return cleanText(question)
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();
}
