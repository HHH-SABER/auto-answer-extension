import { describe, expect, it, vi } from 'vitest';
import { handleCommand } from './commands';

function makeDeps() {
  return {
    toggle: vi.fn().mockResolvedValue(undefined),
    triggerRecognition: vi.fn().mockResolvedValue(undefined),
  };
}

describe('handleCommand', () => {
  it('toggle-enabled 调用 toggle', async () => {
    const deps = makeDeps();
    const handled = await handleCommand('toggle-enabled', deps);
    expect(handled).toBe(true);
    expect(deps.toggle).toHaveBeenCalledTimes(1);
    expect(deps.triggerRecognition).not.toHaveBeenCalled();
  });

  it('trigger-recognition 调用 triggerRecognition', async () => {
    const deps = makeDeps();
    const handled = await handleCommand('trigger-recognition', deps);
    expect(handled).toBe(true);
    expect(deps.triggerRecognition).toHaveBeenCalledTimes(1);
    expect(deps.toggle).not.toHaveBeenCalled();
  });

  it('未知命令返回 false 且不调用任何依赖', async () => {
    const deps = makeDeps();
    const handled = await handleCommand('unknown-command', deps);
    expect(handled).toBe(false);
    expect(deps.toggle).not.toHaveBeenCalled();
    expect(deps.triggerRecognition).not.toHaveBeenCalled();
  });

  it('依赖抛错时向上传播（不吞错）', async () => {
    const deps = makeDeps();
    deps.toggle.mockRejectedValueOnce(new Error('storage failed'));
    await expect(handleCommand('toggle-enabled', deps)).rejects.toThrow('storage failed');
  });
});
