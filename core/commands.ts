/**
 * 全局快捷键命令路由（纯逻辑，可单测）。
 * 命令定义见 wxt.config.ts 的 manifest.commands：
 * - toggle-enabled: 启用/禁用插件（默认 Alt+S）
 * - trigger-recognition: 重新识别当前题目（默认 Alt+A）
 */

export interface CommandDeps {
  /** 切换启用/禁用（由 background 提供：写 storage 并触发广播） */
  toggle: () => Promise<void>;
  /** 触发活动标签页重新识别（由 background 提供） */
  triggerRecognition: () => Promise<void>;
}

export async function handleCommand(command: string, deps: CommandDeps): Promise<boolean> {
  switch (command) {
    case 'toggle-enabled':
      await deps.toggle();
      return true;
    case 'trigger-recognition':
      await deps.triggerRecognition();
      return true;
    default:
      return false;
  }
}
