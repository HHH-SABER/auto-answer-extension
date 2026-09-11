import { describe, it, expect } from 'vitest';
import { calculateSimilarity } from './similarity';
import { normalizeQuestionKey } from './text';

/** 题库匹配的真实用法：先归一化再比较 */
const bankSim = (a: string, b: string) => calculateSimilarity(normalizeQuestionKey(a), normalizeQuestionKey(b));

describe('calculateSimilarity（题库匹配场景：归一化后比较）', () => {
  it('完全相同得 1', () => {
    expect(bankSim('什么是HTML的全称？', '什么是HTML的全称')).toBe(1);
  });

  it('标点/空白/全角差异不影响匹配（均归一化为同一 key）', () => {
    expect(bankSim('1. 什么是HTML的全称？', '１、什么是HTML的全称')).toBe(1);
  });

  it('单字符差异（OCR 级别）仍高于题库阈值 0.7', () => {
    expect(bankSim('什么是HTML的全称', '什么是HTNL的全称')).toBeGreaterThan(0.7);
  });

  it('完全不同的题目低于阈值 0.7', () => {
    expect(bankSim('谈谈对计算机网络分层的理解', '简述线性代数中特征值的定义')).toBeLessThan(0.7);
  });

  it('空字符串处理', () => {
    expect(calculateSimilarity('', '')).toBe(1);
    expect(calculateSimilarity('', 'abc')).toBe(0);
  });
});

describe('calculateSimilarity（英文/带空格文本：词级参与）', () => {
  it('词序不同的英文仍得到较高相似度', () => {
    expect(calculateSimilarity('what is html', 'html is what')).toBeGreaterThan(0.5);
  });

  it('完全不同的英文单词得低分', () => {
    expect(calculateSimilarity('tcp protocol', 'database index')).toBeLessThan(0.5);
  });
});
