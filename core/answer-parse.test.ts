import { describe, it, expect } from 'vitest';
import { parseAnswerResponse, parseAnswerFallbackText, parseModelOutput } from './answer-parse';

describe('parseAnswerResponse', () => {
  it('解析纯 JSON', () => {
    expect(parseAnswerResponse('{"answer":"A","explanation":"HTML是超文本标记语言"}')).toEqual({
      answer: 'A',
      explanation: 'HTML是超文本标记语言',
    });
  });

  it('解析 markdown 代码块包裹的 JSON', () => {
    const raw = '好的，以下是答案：\n```json\n{"answer":"B","explanation":"解析内容"}\n```';
    expect(parseAnswerResponse(raw)).toEqual({ answer: 'B', explanation: '解析内容' });
  });

  it('解析夹杂自然语言的 JSON 片段', () => {
    const raw = '答案是 {"answer":"C","explanation":"因为..."} 请参考';
    expect(parseAnswerResponse(raw)).toEqual({ answer: 'C', explanation: '因为...' });
  });

  it('解析值中包含花括号的 JSON（贪婪提取）', () => {
    const raw = '{"answer":"B","explanation":"集合 {1,2} 的性质"}';
    expect(parseAnswerResponse(raw)).toEqual({ answer: 'B', explanation: '集合 {1,2} 的性质' });
  });

  it('answer 为空时返回 null', () => {
    expect(parseAnswerResponse('{"answer":"","explanation":"x"}')).toBeNull();
  });

  it('无 answer 字段返回 null', () => {
    expect(parseAnswerResponse('{"foo":"bar"}')).toBeNull();
  });

  it('垃圾输入返回 null', () => {
    expect(parseAnswerResponse('服务器繁忙')).toBeNull();
    expect(parseAnswerResponse('')).toBeNull();
  });
});

describe('parseAnswerFallbackText', () => {
  it('提取"答案：/解析："格式的自由文本', () => {
    const result = parseAnswerFallbackText('答案：A. 超文本标记语言\n解析：HTML 全称是 HyperText Markup Language。');
    expect(result).toEqual({
      answer: 'A. 超文本标记语言',
      explanation: 'HTML 全称是 HyperText Markup Language。',
    });
  });

  it('无"答案："时返回 null', () => {
    expect(parseAnswerFallbackText('这个选项是对的')).toBeNull();
  });
});

describe('parseModelOutput', () => {
  it('JSON 优先', () => {
    expect(parseModelOutput('{"answer":"D","explanation":"e"}')).toEqual({
      answer: 'D',
      explanation: 'e',
    });
  });

  it('非 JSON 时回退到自由文本提取', () => {
    expect(parseModelOutput('答案：正确\n解析：因为...')).toEqual({
      answer: '正确',
      explanation: '因为...',
    });
  });

  it('均失败时抛错', () => {
    expect(() => parseModelOutput('无法回答')).toThrow('无法解析模型返回内容');
  });
});
