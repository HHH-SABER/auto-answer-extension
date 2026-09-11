import { describe, it, expect } from 'vitest';
import { checkAnswerConsistency, extractAllAnswerLetters } from './answer-check';

const CHOICE_OPTIONS = ['A. 超文本标记语言', 'B. 超文本传输协议', 'C. 层叠样式表', 'D. 结构化查询语言'];

describe('extractAllAnswerLetters', () => {
  it('前缀形式 "A. 内容"', () => {
    expect(extractAllAnswerLetters('A. 超文本标记语言')).toEqual(['A']);
  });
  it('裸字母 "A"', () => {
    expect(extractAllAnswerLetters('A')).toEqual(['A']);
  });
  it('多选 "AB" / "A、C"', () => {
    expect(extractAllAnswerLetters('AB')).toEqual(['A', 'B']);
    expect(extractAllAnswerLetters('A、C')).toEqual(['A', 'C']);
  });
  it('非字母答案返回空', () => {
    expect(extractAllAnswerLetters('正确')).toEqual([]);
    expect(extractAllAnswerLetters('')).toEqual([]);
  });
});

describe('checkAnswerConsistency', () => {
  it('答案字母存在于选项 → 一致', () => {
    expect(checkAnswerConsistency('A', CHOICE_OPTIONS)).toEqual({ consistent: true });
    expect(checkAnswerConsistency('C. 层叠样式表', CHOICE_OPTIONS)).toEqual({ consistent: true });
  });

  it('多选字母均存在 → 一致', () => {
    expect(checkAnswerConsistency('AB', CHOICE_OPTIONS)).toEqual({ consistent: true });
  });

  it('答案字母不在选项范围 → 不一致并给出原因', () => {
    const check = checkAnswerConsistency('E', CHOICE_OPTIONS);
    expect(check.consistent).toBe(false);
    expect(check.reason).toContain('E');
  });

  it('多选中部分字母不存在 → 不一致', () => {
    const check = checkAnswerConsistency('AZ', CHOICE_OPTIONS);
    expect(check.consistent).toBe(false);
  });

  it('答案内容与某选项匹配（含子串）→ 一致', () => {
    expect(checkAnswerConsistency('超文本标记语言', CHOICE_OPTIONS)).toEqual({ consistent: true });
    expect(checkAnswerConsistency('层叠样式表（CSS）', CHOICE_OPTIONS)).toEqual({ consistent: true });
  });

  it('判断题选项（正确/错误）按内容匹配', () => {
    expect(checkAnswerConsistency('正确', ['正确', '错误'])).toEqual({ consistent: true });
    const check = checkAnswerConsistency('对', ['正确', '错误']);
    expect(check.consistent).toBe(false); // "对" 不等于 "正确"，单字不参与子串匹配
  });

  it('内容型答案与任何选项都不匹配 → 不一致', () => {
    const check = checkAnswerConsistency('超文本传输安全协议', CHOICE_OPTIONS);
    expect(check.consistent).toBe(false);
    expect(check.reason).toContain('不匹配');
  });

  it('无选项（填空/简答）→ 跳过核对', () => {
    expect(checkAnswerConsistency('任意答案', [])).toEqual({ consistent: true });
  });

  it('空答案 → 不一致', () => {
    expect(checkAnswerConsistency('', CHOICE_OPTIONS).consistent).toBe(false);
    expect(checkAnswerConsistency('  ', CHOICE_OPTIONS).consistent).toBe(false);
  });
});
