import { describe, expect, it } from 'vitest';
import { createSseParser } from './sse';

describe('SSE 分帧解析', () => {
  it('解析单个完整帧', () => {
    const parser = createSseParser();
    const events = parser.push('data: {"type":"stage","stage":"thinking"}\n\n');
    expect(events).toEqual([{ type: 'stage', stage: 'thinking', detail: undefined }]);
  });

  it('跨 chunk 断裂的帧被缓冲后补全', () => {
    const parser = createSseParser();
    expect(parser.push('data: {"type":"del')).toEqual([]);
    expect(parser.push('ta","answer":"A"}\n\n')).toEqual([{ type: 'delta', answer: 'A', explanation: undefined }]);
  });

  it('支持 CRLF 换行', () => {
    const parser = createSseParser();
    const events = parser.push('data: {"type":"delta","explanation":"解析"}\r\n\r\n');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'delta', explanation: '解析' });
  });

  it('多行 data 按换行拼接后解析', () => {
    const parser = createSseParser();
    const events = parser.push('data: {"type":"done",\ndata: "answer":"B","explanation":"因为"}\n\n');
    expect(events).toEqual([{ type: 'done', answer: 'B', explanation: '因为', confidence: undefined }]);
  });

  it('[DONE] 终止后不再解析后续内容', () => {
    const parser = createSseParser();
    parser.push('data: [DONE]\n\n');
    expect(parser.done).toBe(true);
    expect(parser.push('data: {"type":"delta","answer":"A"}\n\n')).toEqual([]);
  });

  it('非法 JSON 帧被丢弃且不抛错', () => {
    const parser = createSseParser();
    expect(() => parser.push('data: {oops\n\n')).not.toThrow();
    expect(parser.push('data: {"type":"delta","answer":"C"}\n\n')).toHaveLength(1);
  });

  it('忽略注释行与未知事件类型', () => {
    const parser = createSseParser();
    expect(parser.push(': keep-alive\n\n')).toEqual([]);
    expect(parser.push('data: {"type":"mystery","x":1}\n\n')).toEqual([]);
  });

  it('多个帧在同一次 push 中全部返回', () => {
    const parser = createSseParser();
    const chunk =
      'data: {"type":"stage","stage":"thinking"}\n\n' +
      'data: {"type":"delta","answer":"A"}\n\n' +
      'data: {"type":"done","answer":"A","explanation":"e"}\n\n';
    const events = parser.push(chunk);
    expect(events.map((e) => e.type)).toEqual(['stage', 'delta', 'done']);
  });

  it('error 事件保留错误分类与可重试标记', () => {
    const parser = createSseParser();
    const [event] = parser.push('data: {"type":"error","code":"timeout","message":"超时","retryable":true}\n\n');
    expect(event).toEqual({ type: 'error', code: 'timeout', message: '超时', retryable: true });
  });
});
