import { describe, expect, it } from 'vitest';
import { AgentError, classifyError, isFallbackWorthy } from './errors';

const statusError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { statusCode: status });

describe('错误分类', () => {
  it('401/403 归为 auth 且不重试', () => {
    const c = classifyError(statusError(401));
    expect(c.kind).toBe('auth');
    expect(c.retryable).toBe(false);
    expect(c.message).toContain('密钥');
  });

  it('429 归为 rateLimit 且可重试', () => {
    const c = classifyError(statusError(429));
    expect(c.kind).toBe('rateLimit');
    expect(c.retryable).toBe(true);
  });

  it('5xx 归为 server 且可重试', () => {
    const c = classifyError(statusError(503));
    expect(c.kind).toBe('server');
    expect(c.retryable).toBe(true);
  });

  it('AbortError 归为 aborted', () => {
    const c = classifyError(new DOMException('aborted', 'AbortError'));
    expect(c.kind).toBe('aborted');
    expect(isFallbackWorthy(c)).toBe(false);
  });

  it('TimeoutError 归为 timeout 且可重试', () => {
    const c = classifyError(new DOMException('timeout', 'TimeoutError'));
    expect(c.kind).toBe('timeout');
    expect(c.retryable).toBe(true);
  });

  it('Failed to fetch 归为 network', () => {
    const c = classifyError(new TypeError('Failed to fetch'));
    expect(c.kind).toBe('network');
    expect(isFallbackWorthy(c)).toBe(true);
  });

  it('ECONNREFUSED 归为 network', () => {
    const c = classifyError(new Error('connect ECONNREFUSED 127.0.0.1:8765'));
    expect(c.kind).toBe('network');
  });

  it('配置缺失归为 config', () => {
    const c = classifyError(new Error('解析模型未配置或配置不完整，请在设置中检查'));
    expect(c.kind).toBe('config');
    expect(c.retryable).toBe(false);
  });

  it('未知错误保留原文案', () => {
    const c = classifyError(new Error('奇怪的错误'));
    expect(c.kind).toBe('unknown');
    expect(c.message).toBe('奇怪的错误');
  });

  it('AgentError.from 幂等', () => {
    const first = AgentError.from(new TypeError('Failed to fetch'));
    const second = AgentError.from(first);
    expect(second).toBe(first);
    expect(first.kind).toBe('network');
  });
});
