/**
 * 提示词构建（纯函数，从 providers.ts 拆出）。
 *
 * 约束来源：社区答题脚本（学习通助手 / 雨课堂刷课助手）的经验——
 * 明确告知「选项数量与字母范围」，可显著降低小模型越界作答（返回 E/F 或整段文字），
 * OCR/字体还原场景也可避免把识别错的字母当成选项。
 */

/** 选项文本的规范化：去掉 "A." 前缀，便于模型按位置理解 */
function optionLine(opt: string, index: number): string {
  const letter = String.fromCharCode(65 + index);
  return `${letter}. ${opt}`;
}

/** 是否为判断题（选项为 对/错、正确/错误、√/× 等） */
export function isJudgmentOptions(options: string[]): boolean {
  if (options.length !== 2) return false;
  // 去掉选项字母前缀（A. / B、/ C) / D: / "A 内容"），但单个字母本身（T/F）不剥除
  const normalized = options.map((o) =>
    o.replace(/^[A-Za-z](?:[.、)）:：]\s*|\s+(?=\S))\s*/, '').trim(),
  );
  const pair = normalized.join('');
  return /^(对错|错对|正确错误|错误正确|是否|否是|√×|×√|TF|FT|TrueFalse|FalseTrue)$/i.test(pair);
}

/** 作答范围约束（选择题限定字母范围，判断题限定对/错，其余按内容作答） */
export function buildAnswerConstraint(options: string[]): string {
  if (options.length === 0) {
    return '本题无选项，请在 answer 中填写简洁的答案内容（如填空答案、简答要点）。';
  }
  if (isJudgmentOptions(options)) {
    return `本题是判断题（共 2 个选项），answer 只能是「对」或「错」中的一个字。`;
  }
  const maxLetter = String.fromCharCode(65 + options.length - 1);
  return `本题共有 ${options.length} 个选项，answer 必须是 A 到 ${maxLetter} 之间的单个字母（多选可写多个字母，如 "ACD"）。`;
}

export function buildPrompt(question: string, options: string[]): string {
  const optionsText =
    options.length > 0 ? '\n选项:\n' + options.map(optionLine).join('\n') : '';
  return [
    '你是答题助手。请回答下面的题目，并严格按以下 JSON 格式输出，不要输出任何其他内容：',
    '{"answer":"<正确选项字母或答案内容>","explanation":"<中文解析>"}',
    buildAnswerConstraint(options),
    `题目: ${question}${optionsText}`,
  ].join('\n');
}

/** 视觉模型提示词：以截图内容为准读取题目 */
export function buildVisionPrompt(question: string, options: string[]): string {
  const optionsText =
    options.length > 0 ? '\n选项:\n' + options.map(optionLine).join('\n') : '';
  const refText = question.trim() ? `\n题干参考文字（可能不完整，以图片为准）: ${question}` : '';
  return [
    '请仔细读取图片中的题目文字（以图片内容为准），然后回答该题目。',
    '若识别到的选项字母有误，请忽略错误字母，按图片中选项的先后顺序映射为 A/B/C/D。',
    '严格按以下 JSON 格式输出，不要输出任何其他内容：',
    '{"answer":"<正确选项字母或答案内容>","explanation":"<中文解析>"}',
    buildAnswerConstraint(options),
    `${refText}${optionsText}`,
  ].join('\n');
}

/** D2 批量提示词：同页多题合并为一次请求，answers 数组与题目顺序一一对应 */
export function buildBatchPrompt(items: Array<{ question: string; options: string[] }>): string {
  const sections = items.map((item, i) => {
    const optionsText =
      item.options.length > 0 ? '\n' + item.options.map(optionLine).join('\n') : '';
    return `第 ${i + 1} 题:\n${item.question}${optionsText}\n（${buildAnswerConstraint(item.options)}）`;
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
