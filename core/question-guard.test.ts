import { describe, expect, it } from 'vitest';
import { looksLikeQuestion } from './question-guard';

describe('looksLikeQuestion（自动识别准入）', () => {
  it('带字母前缀的选项 → 是题目', () => {
    expect(looksLikeQuestion('马克思主义中国化最新成果是什么', ['A. 邓小平理论', 'B. 三个代表', 'C. 科学发展观', 'D. 习近平新时代'])).toBe(true);
  });

  it('无字母但题干含「单选题」且选项较短 → 是题目', () => {
    expect(looksLikeQuestion('单选题 党的最高理想和最终目标是', ['实现共产主义', '实现现代化', '实现小康'])).toBe(true);
  });

  it('视频页长段落 + 无选项 → 不是题目', () => {
    const longText = '这是一门开放共享的形势与政策课。'.repeat(40);
    expect(looksLikeQuestion(longText, [])).toBe(false);
  });

  it('长段落即使被误判出两个「选项」也不认', () => {
    const longText = '自2023年起清华大学利用自主开发的雨课堂在线课堂面向全国高校免费开放。'.repeat(20);
    expect(looksLikeQuestion(longText, ['学时安排', '学分要求'])).toBe(false);
  });

  it('超长题干一律不认', () => {
    expect(looksLikeQuestion('啊'.repeat(700), ['A. x', 'B. y'])).toBe(false);
  });

  it('只有一个选项不认', () => {
    expect(looksLikeQuestion('下列哪项正确？', ['A. 唯一选项'])).toBe(false);
  });

  it('题干过长但有字母选项 → 不认（长文阅读理解交给手动触发）', () => {
    const longText = '阅读以下材料并回答问题。'.repeat(60);
    expect(looksLikeQuestion(longText, ['A. 甲', 'B. 乙'])).toBe(false);
  });

  it('短题干 + 最多两个短选项 → 是题目', () => {
    expect(looksLikeQuestion('中国共产党的宗旨是', ['为人民服务', '发展经济'])).toBe(true);
  });
});
