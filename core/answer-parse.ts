/**
 * 模型返回内容解析（纯函数，无浏览器依赖，可单测）。
 * 优先严格 JSON；其次提取 {...} 片段（含 markdown 代码块）；
 * 最后兜底解析 "答案：/解析：" 自由文本。
 */

export interface ParsedAnswer {
  answer: string;
  explanation: string;
}

export function parseAnswerResponse(raw: string): ParsedAnswer | null {
  if (!raw) return null;

  // 按优先级构造候选：markdown 代码块 > 非贪婪 {...} > 贪婪 {...} > 原文
  const candidates: string[] = [];
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) candidates.push(fence[1]);
  const braceNonGreedy = raw.match(/\{[\s\S]*?\}/);
  if (braceNonGreedy?.[0]) candidates.push(braceNonGreedy[0]);
  const braceGreedy = raw.match(/\{[\s\S]*\}/);
  if (braceGreedy?.[0]) candidates.push(braceGreedy[0]);
  candidates.push(raw);

  for (const candidate of candidates) {
    try {
      const obj = JSON.parse(candidate.trim());
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        const answer = typeof obj.answer === 'string' ? obj.answer.trim() : '';
        if (answer) {
          const explanation = typeof obj.explanation === 'string' ? obj.explanation.trim() : '';
          return { answer, explanation };
        }
      }
    } catch {
      // 尝试下一个候选
    }
  }
  return null;
}

/** 兜底：从自由文本中提取 "答案：xxx / 解析：xxx" */
export function parseAnswerFallbackText(raw: string): ParsedAnswer | null {
  if (!raw) return null;
  const answerMatch = raw.match(/答案[：:]\s*([^\n\r]+)/i);
  if (!answerMatch) return null;
  const explanationMatch = raw.match(/解析[：:]\s*([\s\S]+)/i);
  return {
    answer: answerMatch[1]!.trim(),
    explanation: explanationMatch ? explanationMatch[1]!.trim() : '',
  };
}

/** 组合入口：先 JSON 后自由文本 */
export function parseModelOutput(raw: string): ParsedAnswer {
  const parsed = parseAnswerResponse(raw) ?? parseAnswerFallbackText(raw);
  if (parsed) return parsed;
  throw new Error('无法解析模型返回内容');
}
