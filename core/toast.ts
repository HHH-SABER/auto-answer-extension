/**
 * 页面内 toast 控制器（框架无关，host 注入渲染实现，可单测）。
 * 单实例语义：新 toast 替换旧 toast 并重置自动隐藏计时器。
 * 错误类 toast 默认显示更久（3s），其余 1.5s。
 */

export type ToastType = 'info' | 'success' | 'error';

export interface ToastHost {
  show(message: string, type: ToastType): void;
  hide(): void;
}

export class ToastController {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly defaultMs: number;
  private readonly errorMs: number;

  constructor(
    private readonly host: ToastHost,
    options: { defaultMs?: number; errorMs?: number } = {},
  ) {
    this.defaultMs = options.defaultMs ?? 1500;
    this.errorMs = options.errorMs ?? 3000;
  }

  show(message: string, type: ToastType = 'info', duration?: number): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.host.show(message, type);
    const ms = duration ?? (type === 'error' ? this.errorMs : this.defaultMs);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.host.hide();
    }, ms);
  }

  /** 立即隐藏并取消计时器（页面卸载/清理时使用） */
  dispose(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.host.hide();
  }
}
