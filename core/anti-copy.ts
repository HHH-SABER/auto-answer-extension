/**
 * 覆盖目标学习平台的防复制限制（仅在支持的平台启用）。
 * 说明：全局劫持事件可能影响站点正常功能，P2 计划改为按需提取，
 * 此版本保持与旧版一致的行为。
 */

export function overrideAntiCopyStyles(): void {
  const style = document.createElement('style');
  style.textContent = `
    *, *::before, *::after {
      user-select: text !important;
      -webkit-user-select: text !important;
    }
    body, html {
      user-select: text !important;
      -webkit-user-select: text !important;
    }
    .no-select, .anti-copy, .unselectable {
      user-select: text !important;
      -webkit-user-select: text !important;
    }
    input, textarea, select {
      user-select: text !important;
      -webkit-user-select: text !important;
    }
  `;
  document.head.appendChild(style);
  console.log('[anti-copy] 防复制样式已覆盖');
}

export function overrideAntiCopyEvents(): void {
  const eventsToOverride = ['copy', 'cut', 'selectstart', 'contextmenu'];

  for (const eventType of eventsToOverride) {
    // 捕获阶段拦截，阻止页面的防复制监听器执行
    document.addEventListener(
      eventType,
      (event) => {
        event.stopPropagation();
        if (eventType !== 'contextmenu') {
          event.preventDefault = () => {};
        }
      },
      true,
    );
  }

  console.log('[anti-copy] 防复制事件已覆盖');
}
