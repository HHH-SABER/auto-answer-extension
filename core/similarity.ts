/**
 * 文本相似度（纯函数，无浏览器依赖，可单测）。
 * 字符级（Levenshtein）为主；仅当两侧均可切分出多个词（英文/带空格文本）时
 * 混合词级 Jaccard（字符级 40% + 词级 60%）。
 *
 * 说明：中文题目经 normalizeQuestionKey 归一化后为无分隔符整串，
 * 词级相似度恒为 0/1（旧版因此退化为"仅精确命中"），故此场景只按字符级计算。
 */

function levenshteinDistance(str1: string, str2: string): number {
  const m = str1.length;
  const n = str2.length;

  // 滚动数组，空间 O(min(m,n))
  const short = m < n ? str1 : str2;
  const long = m < n ? str2 : str1;
  let prev = new Array(short.length + 1);
  let curr = new Array(short.length + 1);

  for (let j = 0; j <= short.length; j++) prev[j] = j;

  for (let i = 1; i <= long.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= short.length; j++) {
      const cost = short[j - 1] === long[i - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[short.length];
}

export function calculateSimilarity(text1: string, text2: string): number {
  if (!text1 && !text2) return 1;
  if (!text1 || !text2) return 0;

  // 字符级相似度
  const distance = levenshteinDistance(text1, text2);
  const maxLength = Math.max(text1.length, text2.length);
  const charSimilarity = 1 - distance / maxLength;

  // 词级相似度（Jaccard）：仅当两侧都能切分出多个词时参与（英文/带空格文本）
  const words1 = text1.split(/[\s,，.。;；!！?？、]/).filter((w) => w.length > 0);
  const words2 = text2.split(/[\s,，.。;；!！?？、]/).filter((w) => w.length > 0);

  if (words1.length > 1 && words2.length > 1) {
    const set1 = new Set(words1);
    const set2 = new Set(words2);
    const common = [...set1].filter((w) => set2.has(w)).length;
    const total = new Set([...set1, ...set2]).size;
    const wordSimilarity = total === 0 ? 0 : common / total;
    return charSimilarity * 0.4 + wordSimilarity * 0.6;
  }

  return charSimilarity;
}
