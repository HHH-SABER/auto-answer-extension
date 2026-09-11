/**
 * 提示词构建（纯函数，从 providers.ts 拆出）。
 */

export function buildPrompt(question: string, options: string[]): string {
  const optionsText =
    options.length > 0
      ? '\n选项:\n' + options.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`).join('\n')
      : '';
  return [
    '你是答题助手。请回答下面的题目，并严格按以下 JSON 格式输出，不要输出任何其他内容：',
    '{"answer":"<正确选项字母或答案内容>","explanation":"<中文解析>"}',
    `题目: ${question}${optionsText}`,
  ].join('\n');
}

/** 视觉模型提示词：以截图内容为准读取题目 */
export function buildVisionPrompt(question: string, options: string[]): string {
  const optionsText =
    options.length > 0
      ? '\n选项:\n' + options.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`).join('\n')
      : '';
  const refText = question.trim() ? `\n题干参考文字（可能不完整，以图片为准）: ${question}` : '';
  return [
    '请仔细读取图片中的题目文字（以图片内容为准），然后回答该题目。',
    '严格按以下 JSON 格式输出，不要输出任何其他内容：',
    '{"answer":"<正确选项字母或答案内容>","explanation":"<中文解析>"}',
    `${refText}${optionsText}`,
  ].join('\n');
}

/** D2 批量提示词：同页多题合并为一次请求，answers 数组与题目顺序一一对应 */
export function buildBatchPrompt(items: Array<{ question: string; options: string[] }>): string {
  const sections = items.map((item, i) => {
    const optionsText =
      item.options.length > 0
        ? '\n' + item.options.map((opt, j) => `${String.fromCharCode(65 + j)}. ${opt}`).join('\n')
        : '';
    return `第 ${i + 1} 题:\n${item.question}${optionsText}`;
  });
  return [
    `你是答题助手。下面共有 ${items.length} 道题目，请逐题回答。`,
    '严格按以下 JSON 格式输出，不要输出任何其他内容：',
    `{"answers":[{"answer":"<正确选项字母或答案内容>","explanation":"<中文解析>"}, ...]}`,
    'answers 数组必须与题目顺序一一对应，且长度等于题目数量。',
    '',
    sections.join('\n\n'),
  ].join('\n');
}
