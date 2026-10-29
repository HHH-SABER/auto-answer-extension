/**
 * SSE 分帧解析（纯函数，无 DOM / 无网络依赖，可直接在 node 环境单测）。
 *
 * 支持：
 * - 跨 chunk 断裂（缓冲未完成的帧）
 * - CRLF / LF 两种换行
 * - 多行 `data:` 累积（按规范用 \n 拼接）
 * - 注释行（以 `:` 开头）与 `event:` / `id:` 字段忽略
 * - `data: [DONE]` 终止标记
 * - 未知事件类型忽略（前向兼容，DSH 后续可扩展事件）
 */
import type { AgentErrorCode, AgentEvent } from './protocol';

export interface SseParser {
  /** 喂入一段增量文本，返回解析出的完整事件 */
  push(chunk: string): AgentEvent[];
  /** 是否已收到 [DONE] 终止标记 */
  readonly done: boolean;
}

const FRAME_SEPARATOR = /\r?\n\r?\n/;

/** 校验并归一化事件对象（非法结构直接丢弃，避免污染上层状态机） */
function normalizeEvent(raw: unknown): AgentEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  switch (obj.type) {
    case 'stage': {
      const stage = obj.stage;
      if (stage !== 'connecting' && stage !== 'thinking' && stage !== 'answering') return null;
      return { type: 'stage', stage, detail: typeof obj.detail === 'string' ? obj.detail : undefined };
    }
    case 'delta':
      return {
        type: 'delta',
        answer: typeof obj.answer === 'string' ? obj.answer : undefined,
        explanation: typeof obj.explanation === 'string' ? obj.explanation : undefined,
      };
    case 'done': {
      if (typeof obj.answer !== 'string') return null;
      return {
        type: 'done',
        answer: obj.answer,
        explanation: typeof obj.explanation === 'string' ? obj.explanation : '',
        confidence: typeof obj.confidence === 'number' ? obj.confidence : undefined,
      };
    }
    case 'error': {
      const code: AgentErrorCode = typeof obj.code === 'string' ? (obj.code as AgentErrorCode) : 'unknown';
      return {
        type: 'error',
        code,
        message: typeof obj.message === 'string' ? obj.message : '本地 Agent 返回错误',
        retryable: obj.retryable === true,
      };
    }
    default:
      return null;
  }
}

/** 解析单个 SSE 帧的 data 负载 */
function parseFrame(frame: string): { events: AgentEvent[]; done: boolean } {
  const dataLines: string[] = [];
  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue; // 空行 / 注释
    if (line.startsWith('data:')) {
      // 规范：冒号后可有一个前导空格
      dataLines.push(line.slice(5).replace(/^ /, ''));
    }
    // event:/id:/retry: 本协议不使用
  }
  if (dataLines.length === 0) return { events: [], done: false };

  const payload = dataLines.join('\n').trim();
  if (payload === '[DONE]') return { events: [], done: true };

  try {
    const event = normalizeEvent(JSON.parse(payload));
    return { events: event ? [event] : [], done: false };
  } catch {
    // 非法 JSON 帧：丢弃（不抛错，避免一条脏帧中断整个流）
    return { events: [], done: false };
  }
}

export function createSseParser(): SseParser {
  let buffer = '';
  let finished = false;

  return {
    get done() {
      return finished;
    },
    push(chunk: string): AgentEvent[] {
      if (finished) return [];
      buffer += chunk;

      const events: AgentEvent[] = [];
      let match = FRAME_SEPARATOR.exec(buffer);
      while (match) {
        const frame = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        const parsed = parseFrame(frame);
        events.push(...parsed.events);
        if (parsed.done) {
          finished = true;
          buffer = '';
          return events;
        }
        match = FRAME_SEPARATOR.exec(buffer);
      }
      return events;
    },
  };
}
