import { describe, expect, it } from 'vitest';
import { buildAnswerConstraint, buildBatchPrompt, buildPrompt, buildVisionPrompt, isJudgmentOptions } from './prompt';

/**
 * 提示词约束（借鉴社区答题脚本）：明确选项数量/字母范围，
 * 降低小模型越界作答（返回 E/F、整段文字）与判断题误答。
 */
describe('isJudgmentOptions', () => {
  it('常见判断题选项对（含前缀/全角）识别为判断题', () => {
    expect(isJudgmentOptions(['对', '错'])).toBe(true);
    expect(isJudgmentOptions(['A. 正确', 'B. 错误'])).toBe(true);
    expect(isJudgmentOptions(['√', '×'])).toBe(true);
    expect(isJudgmentOptions(['T', 'F'])).toBe(true);
  });

  it('普通两选项选择题不误判', () => {
    expect(isJudgmentOptions(['甲方案', '乙方案'])).toBe(false);
    expect(isJudgmentOptions(['对', '错', '不确定'])).toBe(false);
  });
});

describe('buildAnswerConstraint', () => {
  it('选择题给出选项数量与字母上界', () => {
    expect(buildAnswerConstraint(['甲', '乙', '丙', '丁'])).toContain('共有 4 个选项');
    expect(buildAnswerConstraint(['甲', '乙', '丙', '丁'])).toContain('A 到 D');
    expect(buildAnswerConstraint(['甲', '乙'])).toContain('A 到 B');
  });

  it('判断题固定输出 对/错', () => {
    expect(buildAnswerConstraint(['对', '错'])).toContain('只能是「对」或「错」');
  });

  it('无选项时要求填写答案内容', () => {
    expect(buildAnswerConstraint([])).toContain('无选项');
  });
});

describe('buildPrompt / buildVisionPrompt / buildBatchPrompt', () => {
  it('解析提示词含 JSON 格式与范围约束', () => {
    const prompt = buildPrompt('下列哪项正确？', ['甲', '乙', '丙']);
    expect(prompt).toContain('{"answer"');
    expect(prompt).toContain('共有 3 个选项');
    expect(prompt).toContain('A 到 C');
    expect(prompt).toContain('C. 丙');
  });

  it('视觉提示词强调以图片为准并容忍 OCR 字母错误', () => {
    const prompt = buildVisionPrompt('题干', ['甲', '乙']);
    expect(prompt).toContain('以图片为准');
    expect(prompt).toContain('按图片中选项的先后顺序映射为 A/B/C/D');
  });

  it('批量提示词逐题携带范围约束且要求数组顺序对齐', () => {
    const prompt = buildBatchPrompt([
      { question: '第一题', options: ['甲', '乙'] },
      { question: '第二题', options: ['对', '错'] },
    ]);
    expect(prompt).toContain('共有 2 道题目');
    expect(prompt).toContain('A 到 B');
    expect(prompt).toContain('对」或「错');
    expect(prompt).toContain('answers 数组必须与题目顺序一一对应');
  });
});
