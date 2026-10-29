import { describe, expect, it } from 'vitest';
import { createHttpSseTransport } from '../core/agent/transport/http-sse';
import type { AgentEvent } from '../core/agent/protocol';

/**
 * 本地 Agent 实连测试（需先启动 tools/local-agent-server.mjs）。
 * 默认跳过，联调时执行：AGENT_E2E=1 npx vitest run tests/agent-live.test.ts
 */
const ENABLED = process.env.AGENT_E2E === '1';

describe.skipIf(!ENABLED)('本地 Agent 实连（HTTP + SSE）', () => {
  const endpoint = process.env.AGENT_ENDPOINT ?? 'http://127.0.0.1:8765';

  it('健康探测返回 ok 与版本', async () => {
    const transport = createHttpSseTransport({ endpoint });
    const probe = await transport.probe();
    expect(probe.ok).toBe(true);
    expect(probe.version).toBeTruthy();
    expect(probe.latencyMs).toBeGreaterThanOrEqual(0);
  }, 15_000);

  it('答题返回答案与增量事件', async () => {
    const transport = createHttpSseTransport({ endpoint, timeoutMs: 15_000 });
    const events: AgentEvent[] = [];

    const answer = await transport.ask(
      { reqId: 'test-1', question: '1+1=?', options: ['1', '2', '3', '4'], locale: 'zh' },
      (event) => events.push(event),
    );

    expect(answer.answer).toBe('2');
    expect(answer.explanation.length).toBeGreaterThan(0);
    expect(events.some((e) => e.type === 'stage')).toBe(true);
    expect(events.some((e) => e.type === 'delta')).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(true);
  }, 20_000);

  it('端点不可达时分类为 network 错误', async () => {
    const transport = createHttpSseTransport({ endpoint: 'http://127.0.0.1:1', probeTimeoutMs: 1000 });
    const probe = await transport.probe();
    expect(probe.ok).toBe(false);
    expect(probe.detail).toBeTruthy();
  }, 10_000);
});
