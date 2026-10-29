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

/**
 * 题干噪音清理：剔除页面导航/答题卡/题号条等被容器一并包进来的文本。
 *
 * 典型场景（雨课堂作业页）：题干元素外层包含「展开1/20 题 1 2 3 … 20」这样的答题卡导航，
 * 直接送进模型会污染题干、也会让题库匹配失效。这里只清「明确不是题干」的片段。
 */
export function stripQuestionNoise(text: string): string {
  if (!text) return '';

  let out = text;
  // 答题卡展开/收起与题号进度
  out = out.replace(/展开\s*\d+\s*\/\s*\d+/g, ' ');
  out = out.replace(/收起/g, ' ');
  out = out.replace(/答题卡/g, ' ');
  // 「题 1 2 3 … 20」连续题号序列（≥4 个数字才判定为导航）
  out = out.replace(/题(?:\s*\d{1,3}){4,}/g, ' ');
  // 独立的 "1/20" 进度
  out = out.replace(/(?:^|\s)\d{1,3}\s*\/\s*\d{1,3}(?=\s|$)/g, ' ');
  // 题干前的题号 + 题型词（如 "2.单选题" → "单选题"）
  out = out.replace(
    /^\s*\d{1,3}\s*[.、]\s*(?=(?:单选题|多选题|判断题|填空题|简答题|不定项|选择题))/,
    ' ',
  );
  // 题干前的题型标签（如「【单选题】」「(多选题)」）与题尾分值（如「（5.0 分）」）
  out = out.replace(/[【〔[(（]\s*(?:单选|多选|不定项|判断|填空|简答|问答|论述|名词解释|计算|分析|综合)\s*题?\s*[】〕\])）]/g, ' ');
  out = out.replace(/[（(]\s*\d+(?:\.\d+)?\s*分\s*[)）]\s*$/g, ' ');
  // 题号序列可能把「2.单选题」里的 2 也吃掉，留下孤立标点，统一清掉行首标点
  out = out.replace(/^[\s.、:：·]+/, '');
  // 考试页头部元信息（整页容器被误命中时的兜底清理）
  out = out.replace(/姓名\s*[：:]\s*\S+\s*学号\s*[：:]\s*\S+/g, ' ');
  out = out.replace(/题量\s*[：:]\s*\d+\s*满分\s*[：:]\s*[\d.]+/g, ' ');
  out = out.replace(/考试时间\s*[：:][^\n]{0,80}/g, ' ');
  // 倒计时（如 44' 43''）
  out = out.replace(/\d{1,3}\s*['′]\s*\d{1,2}\s*['′]{1,2}/g, ' ');
  // 考试页操作栏与答题卡状态文字（仅取题干中几乎不会出现的确定性词）
  out = out.replace(/(?:下一题|上一题|当前题目|已作答|未标记|已标记|标记画纸|收藏夹)/g, ' ');

  return out.replace(/\s+/g, ' ').trim();
}

/** 题库主键归一化：清理 + 去标点 + 小写 */
export function normalizeQuestionKey(question: string): string {
  return cleanText(question)
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();
}
