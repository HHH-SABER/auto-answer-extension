import { beforeEach, describe, expect, it, vi } from 'vitest';
import { send } from './messaging';

const runtime = vi.hoisted(() => ({ sendMessage: vi.fn(), id: 'test-extension-id' as string | undefined }));

vi.mock('wxt/browser', () => ({ browser: { runtime } }));

beforeEach(() => {
  runtime.sendMessage.mockReset();
  runtime.id = 'test-extension-id';
});

describe('send（RPC 兜底）', () => {
  it('正常响应直接透传，不重试', async () => {
    runtime.sendMessage.mockResolvedValue({ success: true, result: { answer: 'A' } });

    const response = await send({ type: 'GET_ANSWER', question: 'q', options: [] });

    expect(response).toEqual({ success: true, result: { answer: 'A' } });
    expect(runtime.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('首次无响应 → 重试一次并返回成功结果', async () => {
    runtime.sendMessage
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ success: true, result: { answer: 'B' } });

    const response = await send({ type: 'GET_ANSWER', question: 'q', options: [] });

    expect(response).toEqual({ success: true, result: { answer: 'B' } });
    expect(runtime.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('连续两次无响应 → 抛出可读错误', async () => {
    runtime.sendMessage.mockResolvedValue(undefined);

    await expect(send({ type: 'GET_ANSWER', question: 'q', options: [] })).rejects.toThrow(
      /后台服务未响应（GET_ANSWER）/,
    );
    expect(runtime.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('扩展上下文已失效（runtime.id 为空）→ 提示刷新页面', async () => {
    runtime.sendMessage.mockResolvedValue(undefined);
    runtime.id = undefined;

    await expect(send({ type: 'GET_ANSWER', question: 'q', options: [] })).rejects.toThrow(
      /扩展已更新或重新加载，请刷新当前页面/,
    );
  });

  it('业务失败响应（success:false）原样透传，不重试', async () => {
    runtime.sendMessage.mockResolvedValue({ success: false, error: '未启用API解析' });

    const response = await send({ type: 'GET_ANSWER', question: 'q', options: [] });

    expect(response).toEqual({ success: false, error: '未启用API解析' });
    expect(runtime.sendMessage).toHaveBeenCalledTimes(1);
  });
});
