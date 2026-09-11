/**
 * 答案-选项一致性校验（纯函数，可单测）。
 * 对 API 返回的答案做本地核查：答案字母/内容是否能在选项集合中找到对应。
 * 不一致时标记 lowConfidence，UI 显示"仅供参考"角标——不做静默丢弃。
 */
import { extractOptionLetter, stripOptionPrefix, normalizeForCompare } from './text';

export interface AnswerCheck {
  consistent: boolean;
  reason?: string;
}

/** 从答案文本中提取全部选项字母（支持 "A"、"AB"、"A、C" 及 "A. xxx" 前缀形式） */
export function extractAllAnswerLetters(answer: string): string[] {
  if (!answer) return [];
  const trimmed = answer.trim();

  // 独立字母串：如 "AB" / "ABC"（无分隔符连写）
  if (/^[A-Ja-j]{2,3}$/.test(trimmed)) {
    return (trimmed.match(/[A-Ja-j]/g) ?? []).map((l) => l.toUpperCase());
  }
  // 带分隔符多选：如 "A,B" / "A、C"
  if (/^[A-Ja-j](?:\s*[、,，]\s*[A-Ja-j])+$/.test(trimmed)) {
    return (trimmed.match(/[A-Ja-j]/g) ?? []).map((l) => l.toUpperCase());
  }
  // "A. 内容" 前缀形式
  const prefixed = extractOptionLetter(trimmed);
  if (prefixed) return [prefixed];
  // 答案本身就是一个独立字母
  if (/^[A-Ja-j]$/.test(trimmed)) return [trimmed.toUpperCase()];
  return [];
}

export function checkAnswerConsistency(answer: string, options: string[]): AnswerCheck {
  if (!answer || !answer.trim()) return { consistent: false, reason: '答案为空' };

  // 无选项（填空/简答）→ 无法核对，直接通过
  if (options.length === 0) return { consistent: true };

  const optionLetters = options
    .map((o) => extractOptionLetter(o))
    .filter((l): l is string => !!l);

  const answerLetters = extractAllAnswerLetters(answer);
  if (answerLetters.length > 0 && optionLetters.length > 0) {
    const set = new Set(optionLetters);
    const missing = answerLetters.filter((l) => !set.has(l));
    if (missing.length === 0) return { consistent: true };
    return {
      consistent: false,
      reason: `答案选项 ${missing.join('')} 不在题目选项 ${optionLetters.join('')} 中`,
    };
  }

  // 内容匹配（判断题"正确/错误"、内容型答案、选项无字母前缀等场景）
  const ans = normalizeForCompare(stripOptionPrefix(answer));
  if (!ans) return { consistent: true };
  for (const opt of options) {
    const content = normalizeForCompare(stripOptionPrefix(opt));
    if (!content) continue;
    if (
      ans === content ||
      (ans.length >= 2 && content.includes(ans)) ||
      (content.length >= 2 && ans.includes(content))
    ) {
      return { consistent: true };
    }
  }
  return { consistent: false, reason: '答案内容与任何选项均不匹配' };
}
