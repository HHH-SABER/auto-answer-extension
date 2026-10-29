import { describe, it, expect } from 'vitest';
import {
  cleanText,
  extractOptionLetter,
  stripOptionPrefix,
  normalizeForCompare,
  normalizeQuestionKey,
  stripQuestionNoise,
} from './text';

describe('cleanText', () => {
  it('保留正常中文不被改写（回归测试：旧版有害映射会把"在"改成"再"、"天"改成"夫"）', () => {
    expect(cleanText('我现在在天安门广场')).toBe('我现在在天安门广场');
    expect(cleanText('天天向上好好学习')).toBe('天天向上好好学习');
    expect(cleanText('一去二三里')).toBe('一去二三里');
  });

  it('全角 ASCII 转半角（含全角标点，属有意归一化）', () => {
    expect(cleanText('ＡＢＣ１２３')).toBe('ABC123');
    expect(cleanText('（１＋２）')).toBe('(1+2)');
    expect(cleanText('天天向上，好好学习')).toBe('天天向上,好好学习');
  });

  it('移除零宽字符与替换字符', () => {
    expect(cleanText('a\u200Bb\uFEFFc\uFFFdd')).toBe('abcd');
  });

  it('移除私有区字符（雨课堂乱码占位）', () => {
    expect(cleanText('题\uE003目')).toBe('题目');
  });

  it('各类空白归一为普通空格并合并', () => {
    expect(cleanText('a\u00A0\u3000\u2000b   c')).toBe('a b c');
  });

  it('移除 HTML 标签', () => {
    expect(cleanText('<b>答案</b>是A')).toBe('答案是A');
  });

  it('移除控制字符但保留换行内容（换行会被合并为空格）', () => {
    expect(cleanText('a\x01b')).toBe('ab');
    expect(cleanText('第一行\n第二行')).toBe('第一行 第二行');
  });

  it('空值安全', () => {
    expect(cleanText('')).toBe('');
    expect(cleanText(undefined as unknown as string)).toBe(undefined);
  });
});

describe('extractOptionLetter', () => {
  it('识别常见选项前缀', () => {
    expect(extractOptionLetter('A. 超文本标记语言')).toBe('A');
    expect(extractOptionLetter('b、层叠样式表')).toBe('B');
    expect(extractOptionLetter('C）第三个')).toBe('C');
    expect(extractOptionLetter('D：选项')).toBe('D');
  });

  it('非选项文本返回 null', () => {
    expect(extractOptionLetter('以下哪个是前端框架')).toBeNull();
    expect(extractOptionLetter('')).toBeNull();
    expect(extractOptionLetter('选项A的内容')).toBeNull();
  });
});

describe('stripOptionPrefix', () => {
  it('移除字母前缀', () => {
    expect(stripOptionPrefix('A. 超文本标记语言')).toBe('超文本标记语言');
    expect(stripOptionPrefix('B、选项二')).toBe('选项二');
  });

  it('移除数字前缀', () => {
    expect(stripOptionPrefix('1. 第一项')).toBe('第一项');
  });

  it('无前缀文本原样返回', () => {
    expect(stripOptionPrefix('正确')).toBe('正确');
  });
});

describe('normalizeForCompare', () => {
  it('小写并去空白', () => {
    expect(normalizeForCompare('Hello  World')).toBe('helloworld');
  });
});

describe('normalizeQuestionKey', () => {
  it('去除标点与空白并小写', () => {
    expect(normalizeQuestionKey('1. 什么是HTML的全称？（10分）')).toBe(
      '1什么是html的全称10分',
    );
  });

  it('全角数字与半角数字归一为同一 key', () => {
    expect(normalizeQuestionKey('１．题目一')).toBe(normalizeQuestionKey('1. 题目一'));
  });
});

describe('stripQuestionNoise（题干噪音清理）', () => {
  it('剔除雨课堂答题卡导航（展开1/20 + 题号序列）', () => {
    const raw = '展开1/20 题 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 2.单选题 （1分）"党.始终拥有坚实基础"是中国共产党优秀特质。';
    expect(stripQuestionNoise(raw)).toBe('单选题 （1分）"党.始终拥有坚实基础"是中国共产党优秀特质。');
  });

  it('保留题目中正常的数字与分数', () => {
    const raw = '某班级有 45 名学生，其中 3 人请假，出勤率是多少？';
    expect(stripQuestionNoise(raw)).toBe(raw);
  });

  it('少于 4 个连续题号时不误删', () => {
    const raw = '题 1 2 3 分别是哪三个选项？';
    expect(stripQuestionNoise(raw)).toBe(raw);
  });

  it('去掉答题卡/收起等按钮文字', () => {
    expect(stripQuestionNoise('收起 答题卡 10/20 下列说法正确的是')).toBe('下列说法正确的是');
  });

  it('去掉题干前的题型标签与题尾分值（社区脚本 tidyQuestion 同款处理）', () => {
    expect(stripQuestionNoise('【单选题】下列说法正确的是（5.0 分）')).toBe('下列说法正确的是');
    expect(stripQuestionNoise('(多选题) 下列属于错误的是（2分）')).toBe('下列属于错误的是');
  });

  it('空输入返回空串', () => {
    expect(stripQuestionNoise('')).toBe('');
  });
});
