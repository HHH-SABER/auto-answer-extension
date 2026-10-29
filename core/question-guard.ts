/**
 * 「这是不是一道题」的判定（用于自动识别的准入，避免视频页/公告页误弹面板）。
 *
 * 背景：启发式题干检测在课程视频页会把讲义段落当成题干，导致题库助手面板在非答题页弹出。
 * 这里用低成本特征做二次过滤：自动模式必须过这一关，手动触发（Alt+A）不受限制。
 */

/** 题干常见标志词 */
const QUESTION_MARKERS =
  /(单选题|多选题|判断题|填空题|简答题|选择题|不定项|单选题|下列|以下|哪一|哪个|哪些|正确的是|错误的是|不属于|属于|（）|\(\)|____|_{2,}|？|\?)/;

/** 选项常见前缀：A. / A、 / A) / A： */
const OPTION_LETTER = /^[A-HＡ-Ｈa-h][.、)）:：\s]/;

export interface QuestionLikeInput {
  text: string;
  options: string[];
}

/**
 * 判定是否像一道题：
 * - 必须至少有 2 个选项（视频页正文通常没有选项）
 * - 题干长度 4~600（超长段落一律视为非题目）
 * - 选项带字母前缀 / 题干含题目标志词 / 题干较长且选项都很短，三者满足其一
 */
export function looksLikeQuestion(text: string, options: string[]): boolean {
  const compact = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (compact.length < 4 || compact.length > 600) return false;

  const opts = (options ?? []).map((o) => String(o ?? '').trim()).filter(Boolean);
  if (opts.length < 2) return false;

  if (opts.filter((o) => OPTION_LETTER.test(o)).length >= 2) return true;
  if (QUESTION_MARKERS.test(compact)) return true;

  // 选择题的选项常常很短（如「党性 / 道德 / 纪律」），配合较长题干也算题目
  const allShort = opts.every((o) => o.length <= 30);
  return allShort && compact.length >= 8;
}
