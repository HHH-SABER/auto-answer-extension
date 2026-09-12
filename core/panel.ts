/**
 * B2：Shadow DOM 侧边面板（替代追加式解析框）。
 * - 样式完全隔离：面板 DOM 与 CSS 都在 shadow root 内，免疫目标站样式冲突
 * - 固定定位、可拖拽（表头拖动）、可折叠为小浮标
 * - 单实例：重复 show 更新内容并重置按钮状态
 * - E3：prefers-color-scheme 自动暗色（shadow 样式表支持媒体查询）；文案走 i18n
 *
 * 本模块除 clampPosition 外均为 DOM 副作用，不纳入单测（拖拽夹取逻辑除外）。
 */
import { t } from './i18n';

export interface PanelData {
  question: string;
  answer: string;
  explanation: string;
  source: string;
  /** A3 自校验未通过 → 面板显示"仅供参考"警告 */
  lowConfidence?: boolean;
  /** 图片题（截图经视觉模型识别） */
  fromImage?: boolean;
}

export interface PanelActions {
  /** 保存到题库；失败请 throw，面板会显示失败并恢复按钮 */
  onSave: () => Promise<void>;
  /** 答案有误 → 记入错题本；失败请 throw */
  onFeedbackWrong: () => Promise<void>;
  /** 重新识别 */
  onRerun: () => void;
}

export interface PanelHandle {
  show(data: PanelData, actions: PanelActions): void;
  /** E1：显示流式生成中的骨架，随后用 updateStreaming 渐进渲染 */
  showStreaming(question: string, opts?: { fromImage?: boolean }): void;
  /** E1：更新流式部分内容 */
  updateStreaming(partial: { answer?: string; explanation?: string }): void;
  /** 面板内错误态（保留骨架可重试） */
  showError(message: string): void;
  /** D2：批量结果列表（answer 为 null 表示该题未解析出） */
  showBatch(entries: PanelBatchEntry[]): void;
  hide(): void;
  destroy(): void;
}

/** D2 批量面板单条目 */
export interface PanelBatchEntry {
  question: string;
  answer: string | null;
  explanation: string;
  source: string;
  lowConfidence?: boolean;
}

/** 将浮层坐标夹取到视口内（防拖出屏幕） */
export function clampPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportW = window.innerWidth,
  viewportH = window.innerHeight,
): [number, number] {
  const maxX = Math.max(0, viewportW - width);
  const maxY = Math.max(0, viewportH - height);
  return [Math.min(Math.max(0, x), maxX), Math.min(Math.max(0, y), maxY)];
}

const PANEL_CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: -apple-system, 'Segoe UI', 'Microsoft YaHei', sans-serif; }

.aa-panel {
  position: fixed;
  top: 84px;
  right: 16px;
  width: 340px;
  max-width: calc(100vw - 24px);
  background: #ffffff;
  border: 1px solid #dadce0;
  border-radius: 10px;
  box-shadow: 0 6px 24px rgba(0,0,0,.18);
  z-index: 2147483647;
  overflow: hidden;
}
.aa-panel--collapsed .aa-body { display: none; }
.aa-panel--collapsed {
  width: auto;
  max-width: 240px;
}

.aa-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  background: linear-gradient(135deg, #3b6ef6, #2d5be0);
  color: #fff;
  cursor: move;
  user-select: none;
  touch-action: none;
}
.aa-title { font-size: 13px; font-weight: 600; flex: 1; }
.aa-btn-icon {
  width: 22px; height: 22px;
  border: none; border-radius: 6px;
  background: rgba(255,255,255,.2);
  color: #fff; font-size: 13px; line-height: 1;
  cursor: pointer; padding: 0;
}
.aa-btn-icon:hover { background: rgba(255,255,255,.35); }

.aa-body { padding: 10px 12px 12px; }
.aa-row { margin-bottom: 8px; }
.aa-label { font-size: 11px; color: #80868b; display: block; margin-bottom: 2px; }
.aa-question { font-size: 13px; line-height: 1.5; color: #202124; word-break: break-all; }
.aa-answer {
  font-size: 14px; font-weight: 700; color: #1b5e20;
  background: #e8f5e9; border-radius: 6px; padding: 6px 8px;
  word-break: break-all;
}
.aa-answer--low { background: #fff8e1; color: #b26a00; border: 1px solid #f9a825; }
.aa-explain { font-size: 12px; line-height: 1.6; color: #3c4043; word-break: break-all; white-space: pre-wrap; }
.aa-meta { font-size: 11px; color: #9aa0a6; margin-top: 6px; }

.aa-warn {
  font-size: 12px; font-weight: 600; color: #b26a00;
  background: #fff8e1; border: 1px solid #f9a825; border-radius: 6px;
  padding: 5px 8px; margin-bottom: 8px;
}
.aa-badge {
  display: inline-block; font-size: 10px; color: #fff;
  background: #9334e6; border-radius: 4px; padding: 1px 6px; margin-left: 6px;
}

.aa-ops { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.aa-op {
  padding: 5px 10px; font-size: 12px;
  border: 1px solid #dadce0; background: #fff; border-radius: 6px;
  cursor: pointer; color: #3c4043;
}
.aa-op:hover:not(:disabled) { background: #f1f3f4; }
.aa-op:disabled { cursor: default; opacity: .8; }
.aa-op--primary { background: #3b6ef6; border-color: #3b6ef6; color: #fff; }
.aa-op--primary:hover:not(:disabled) { background: #3263f0; }
.aa-op--warn { color: #c62828; border-color: #f2b8b5; }
.aa-op--done { background: #2e7d32; border-color: #2e7d32; color: #fff; }
.aa-loading {
  font-size: 13px; color: #3c4043; padding: 4px 0;
}

.aa-collapsed-label { font-size: 12px; padding: 6px 10px; display: none; }
.aa-panel--collapsed .aa-collapsed-label { display: block; }
.aa-panel--collapsed .aa-head { cursor: pointer; }

/* D2 批量列表 */
.aa-batch-hint { font-size: 12px; color: #3c4043; margin-bottom: 8px; }
.aa-batch-item { padding: 8px 0; border-top: 1px solid #f1f3f4; }
.aa-batch-item:first-of-type { border-top: none; }
.aa-batch-q { font-size: 12px; color: #202124; line-height: 1.4; word-break: break-all; }
.aa-batch-q .aa-batch-no { font-weight: 700; color: #3367d6; margin-right: 4px; }
.aa-batch-a { font-size: 13px; font-weight: 700; color: #1b5e20; background: #e8f5e9; border-radius: 6px; padding: 4px 8px; margin-top: 4px; word-break: break-all; }
.aa-batch-a--low { background: #fff8e1; color: #b26a00; border: 1px solid #f9a825; }
.aa-batch-a--miss { background: #fce8e6; color: #c5221f; font-weight: 500; }
.aa-batch-e { font-size: 11px; color: #5f6368; line-height: 1.5; margin-top: 3px; word-break: break-all; }
.aa-batch-s { font-size: 10px; color: #9aa0a6; margin-top: 2px; }

/* E3：面板暗色模式（跟随系统 prefers-color-scheme；shadow 样式表支持媒体查询） */
@media (prefers-color-scheme: dark) {
  .aa-panel { background: #1f2126; border-color: #3c4043; }
  .aa-label { color: #9aa0a6; }
  .aa-question { color: #e8eaed; }
  .aa-explain { color: #dadce0; }
  .aa-meta { color: #80868b; }
  .aa-loading { color: #dadce0; }
  .aa-op { background: #303134; border-color: #5f6368; color: #e8eaed; }
  .aa-op:hover:not(:disabled) { background: #3c4043; }
  .aa-batch-hint { color: #dadce0; }
  .aa-batch-item { border-top-color: #303134; }
  .aa-batch-q { color: #e8eaed; }
  .aa-batch-e { color: #a6aebc; }
  .aa-batch-s { color: #80868b; }
  .aa-answer, .aa-batch-a { background: #1d3327; color: #7ed09a; }
  .aa-answer--low, .aa-batch-a--low, .aa-warn { background: #352b16; color: #e5c072; border-color: #554421; }
  .aa-batch-a--miss { background: #3a211f; color: #f19993; }
}
`;

/** 构建面板（单例）。返回句柄；destroy 后可重新 createPanel。 */
export function createPanel(): PanelHandle {
  let host: HTMLDivElement | null = null;
  let root: ShadowRoot | null = null;
  let panelEl: HTMLDivElement | null = null;
  let collapsed = false;
  /** E1：流式渲染容器（存在表示处于流式态） */
  let streamEls: { answer: HTMLElement; explanation: HTMLElement } | null = null;

  function ensureDom(): void {
    if (host) return;
    host = document.createElement('div');
    host.id = 'aa-panel-host';
    root = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = PANEL_CSS;

    panelEl = document.createElement('div');
    panelEl.className = 'aa-panel';

    const head = document.createElement('div');
    head.className = 'aa-head';

    const title = document.createElement('span');
    title.className = 'aa-title';
    title.textContent = t('panel.title');

    const collapseBtn = document.createElement('button');
    collapseBtn.className = 'aa-btn-icon';
    collapseBtn.type = 'button';
    collapseBtn.textContent = '–';
    collapseBtn.title = t('panel.collapseTip');

    const closeBtn = document.createElement('button');
    closeBtn.className = 'aa-btn-icon';
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.title = t('panel.closeTip');

    head.append(title, collapseBtn, closeBtn);

    const collapsedLabel = document.createElement('span');
    collapsedLabel.className = 'aa-collapsed-label';
    collapsedLabel.textContent = t('panel.collapsedTitle');

    const body = document.createElement('div');
    body.className = 'aa-body';

    panelEl.append(head, collapsedLabel, body);
    root.append(style, panelEl);
    document.body.appendChild(host);

    // 折叠/展开
    collapseBtn.addEventListener('click', () => {
      collapsed = !collapsed;
      panelEl!.classList.toggle('aa-panel--collapsed', collapsed);
    });
    // 折叠态点击表头展开
    head.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      if (collapsed) {
        collapsed = false;
        panelEl!.classList.remove('aa-panel--collapsed');
      }
    });
    // 关闭
    closeBtn.addEventListener('click', () => hide());
    // 拖拽（表头，忽略按钮点击）
    head.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      if (collapsed) return;
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const rect = host!.getBoundingClientRect();
      const move = (ev: PointerEvent) => {
        const [x, y] = clampPosition(
          rect.left + ev.clientX - startX,
          rect.top + ev.clientY - startY,
          rect.width,
          rect.height,
        );
        host!.style.left = `${x}px`;
        host!.style.top = `${y}px`;
        host!.style.right = 'auto';
      };
      const up = () => {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
    });
  }

  function clearBody(): HTMLElement {
    const body = root!.querySelector('.aa-body') as HTMLElement;
    body.textContent = '';
    return body;
  }

  function row(label: string, className: string, text: string): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'aa-row';
    const labelEl = document.createElement('span');
    labelEl.className = 'aa-label';
    labelEl.textContent = label;
    const content = document.createElement('div');
    content.className = className;
    content.textContent = text;
    wrap.append(labelEl, content);
    return wrap;
  }

  function opButton(
    label: string,
    cls: string,
    doneLabel: string,
    handler: () => Promise<void>,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `aa-op ${cls}`;
    btn.textContent = label;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = t('panel.processing');
      try {
        await handler();
        btn.textContent = doneLabel;
        btn.classList.add('aa-op--done');
      } catch (err) {
        btn.disabled = false;
        btn.textContent = t('panel.actionFailed', label);
        console.error('[panel] 操作失败:', err);
      }
    });
    return btn;
  }

  function show(next: PanelData, nextActions: PanelActions): void {
    ensureDom();
    collapsed = false;
    streamEls = null;
    panelEl!.classList.remove('aa-panel--collapsed');

    const body = clearBody();

    if (next.lowConfidence) {
      const warn = document.createElement('div');
      warn.className = 'aa-warn';
      warn.textContent = t('panel.lowConfidence');
      body.appendChild(warn);
    }

    body.appendChild(row(t('panel.qLabel'), 'aa-question', next.question));
    const answerRow = row(t('panel.aLabel'), 'aa-answer', next.answer);
    if (next.lowConfidence) answerRow.querySelector('.aa-answer')?.classList.add('aa-answer--low');
    body.appendChild(answerRow);
    body.appendChild(row(t('panel.eLabel'), 'aa-explain', next.explanation || t('panel.noExplanation')));

    const meta = document.createElement('div');
    meta.className = 'aa-meta';
    meta.textContent = t('panel.source', next.source || t('panel.unknownSource'));
    if (next.fromImage) {
      const badge = document.createElement('span');
      badge.className = 'aa-badge';
      badge.textContent = t('panel.visionBadge');
      meta.appendChild(badge);
    }
    body.appendChild(meta);

    const ops = document.createElement('div');
    ops.className = 'aa-ops';
    ops.append(
      opButton(t('panel.save'), 'aa-op--primary', t('panel.saved'), nextActions.onSave),
      opButton(t('panel.reportWrong'), 'aa-op--warn', t('panel.wrongRecorded'), nextActions.onFeedbackWrong),
      opButton(t('panel.rerun'), '', t('panel.rerun'), async () => nextActions.onRerun()),
    );
    body.appendChild(ops);
  }

  // ======================
  // E1：流式态
  // ======================

  function showStreaming(question: string, opts?: { fromImage?: boolean }): void {
    ensureDom();
    collapsed = false;
    panelEl!.classList.remove('aa-panel--collapsed');

    const body = clearBody();

    const q = document.createElement('div');
    q.className = 'aa-row';
    const qLabel = document.createElement('span');
    qLabel.className = 'aa-label';
    qLabel.textContent = t('panel.qLabel');
    const qText = document.createElement('div');
    qText.className = 'aa-question';
    qText.textContent = question || t('panel.imageOnly');
    q.append(qLabel, qText);
    body.appendChild(q);

    const answerLabel = document.createElement('span');
    answerLabel.className = 'aa-label';
    answerLabel.textContent = t('panel.aLabel');
    const answerEl = document.createElement('div');
    answerEl.className = 'aa-answer';
    answerEl.textContent = '…';
    const answerRow = document.createElement('div');
    answerRow.className = 'aa-row';
    answerRow.append(answerLabel, answerEl);
    body.appendChild(answerRow);

    const exLabel = document.createElement('span');
    exLabel.className = 'aa-label';
    exLabel.textContent = t('panel.eLabel');
    const exEl = document.createElement('div');
    exEl.className = 'aa-explain';
    const exRow = document.createElement('div');
    exRow.className = 'aa-row';
    exRow.append(exLabel, exEl);
    body.appendChild(exRow);

    const meta = document.createElement('div');
    meta.className = 'aa-meta';
    meta.textContent = opts?.fromImage ? t('panel.generatingVision') : t('panel.generating');
    body.appendChild(meta);

    streamEls = { answer: answerEl, explanation: exEl };
  }

  // ======================
  // D2：批量结果列表
  // ======================

  function showBatch(entries: PanelBatchEntry[]): void {
    ensureDom();
    collapsed = false;
    streamEls = null;
    panelEl!.classList.remove('aa-panel--collapsed');

    const body = clearBody();

    const hint = document.createElement('div');
    hint.className = 'aa-batch-hint';
    const okCount = entries.filter((e) => e.answer !== null).length;
    hint.textContent = t('panel.batchHint', entries.length, okCount);
    body.appendChild(hint);

    entries.forEach((entry, i) => {
      const item = document.createElement('div');
      item.className = 'aa-batch-item';

      const q = document.createElement('div');
      q.className = 'aa-batch-q';
      const no = document.createElement('span');
      no.className = 'aa-batch-no';
      no.textContent = `${i + 1}.`;
      q.appendChild(no);
      q.appendChild(document.createTextNode(entry.question.length > 80 ? `${entry.question.slice(0, 80)}…` : entry.question));

      const a = document.createElement('div');
      if (entry.answer === null) {
        a.className = 'aa-batch-a aa-batch-a--miss';
        a.textContent = t('panel.batchMiss');
      } else {
        a.className = `aa-batch-a${entry.lowConfidence ? ' aa-batch-a--low' : ''}`;
        a.textContent = entry.lowConfidence ? t('panel.batchDoubt', entry.answer) : entry.answer;
      }

      item.append(q, a);

      if (entry.answer !== null && entry.explanation) {
        const e = document.createElement('div');
        e.className = 'aa-batch-e';
        e.textContent = entry.explanation;
        item.appendChild(e);
      }
      if (entry.answer !== null) {
        const s = document.createElement('div');
        s.className = 'aa-batch-s';
        s.textContent = t('panel.source', entry.source || t('panel.unknownSource'));
        item.appendChild(s);
      }

      body.appendChild(item);
    });
  }

  function updateStreaming(partial: { answer?: string; explanation?: string }): void {
    if (!streamEls) return;
    if (partial.answer !== undefined) streamEls.answer.textContent = partial.answer || '…';
    if (partial.explanation !== undefined) streamEls.explanation.textContent = partial.explanation;
  }

  function showError(message: string): void {
    if (!streamEls) {
      // 非流式态：退化为 toast 类提示（保持面板隐藏逻辑不变）
      return;
    }
    streamEls.answer.textContent = t('panel.generateFailed');
    streamEls.explanation.textContent = message;
    streamEls.answer.classList.add('aa-answer--low');
    streamEls = null;
  }

  function hide(): void {
    host?.remove();
    host = null;
    root = null;
    panelEl = null;
    streamEls = null;
  }

  function destroy(): void {
    hide();
  }

  return { show, showStreaming, updateStreaming, showError, showBatch, hide, destroy };
}
