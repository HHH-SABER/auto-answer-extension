import { bench, describe } from 'vitest';
import { calculateSimilarity } from './similarity';
import { normalizeQuestionKey, cleanText } from './text';

/**
 * 性能基准补充：题库匹配热路径（相似度扫描逐条调用）。
 * 运行：npm run bench
 */

const longQuestion = '下列关于计算机网络分层模型中，负责端到端可靠传输并使用滑动窗口机制进行流量控制的说法正确的是：'.repeat(6);
const longQuestionEdited = longQuestion.replace('正确', '不正确');

describe('题库匹配热路径（约 480 字符中文）', () => {
  bench('normalizeQuestionKey（题库键归一化）', () => {
    normalizeQuestionKey(longQuestion);
  });

  bench('cleanText（文本归一化）', () => {
    cleanText(longQuestion);
  });

  bench('calculateSimilarity（Levenshtein 对比）', () => {
    calculateSimilarity(longQuestion, longQuestionEdited);
  });
});
