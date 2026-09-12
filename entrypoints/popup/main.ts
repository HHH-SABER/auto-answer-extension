import { browser } from 'wxt/browser';
import type { ExtensionMessage } from '../../core/types';
import { send } from '../../core/messaging';
import { getDueReviews } from '../../core/question-bank';
import { applyI18n, t } from '../../core/i18n';

// ======================
// 全局元素引用
// ======================
const elements = {
  statusEl: document.getElementById('status')!,
  footerStatusEl: document.getElementById('footer-status')!,
  loadingIndicator: document.getElementById('loading-indicator')!,
  manualTriggerButton: document.getElementById('manual-trigger')!,
  settingsButton: document.getElementById('settings-btn')!,
  pluginToggle: document.getElementById('plugin-toggle') as HTMLInputElement,
};

const state = {
  isEnabled: true,
};

// ======================
// DOM 更新
// ======================
function updateStatus(message: string, color: string, isLoading = false): void {
  elements.statusEl.textContent = message;
  elements.statusEl.style.color = color;
  elements.loadingIndicator.style.display = isLoading ? 'block' : 'none';
}

function updateFooterStatus(message: string, color: string): void {
  elements.footerStatusEl.textContent = message;
  elements.footerStatusEl.style.color = color;
}

// ---- 阶段化进度条（header 下方）：running → done/neutral/error ----
const progress = {
  track: document.getElementById('progress-track')!,
  fill: document.getElementById('progress-fill')!,
  hideTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  /** 设置阶段；durationMs 后自动隐藏（不传则保持当前状态） */
  set(phase: 'running' | 'done' | 'neutral' | 'error', durationMs?: number): void {
    if (this.hideTimer !== undefined) {
      clearTimeout(this.hideTimer);
      this.hideTimer = undefined;
    }
    this.track.style.display = 'block';
    this.fill.className = `progress-fill progress-fill--${phase}`;
    if (durationMs !== undefined) {
      this.hideTimer = setTimeout(() => {
        this.track.style.display = 'none';
        this.fill.className = 'progress-fill';
        this.hideTimer = undefined;
      }, durationMs);
    }
  },
  hide(): void {
    if (this.hideTimer !== undefined) {
      clearTimeout(this.hideTimer);
      this.hideTimer = undefined;
    }
    this.track.style.display = 'none';
    this.fill.className = 'progress-fill';
  },
};

/** 渲染答案结果（DOM API + textContent，防 XSS） */
function renderAnswer(message: Extract<ExtensionMessage, { type: 'ANSWER_FOUND' }>): void {
  document.getElementById('current-question')!.textContent = message.question;

  const resultEl = document.getElementById('answer-result')!;
  resultEl.textContent = '';

  // A3 自校验：低置信角标
  if (message.lowConfidence) {
    const badge = document.createElement('div');
    badge.className = 'low-confidence-badge';
    badge.textContent = t('popup.lowConfidence');
    resultEl.appendChild(badge);
  }

  const pAnswer = document.createElement('p');
  const strongAnswer = document.createElement('strong');
  strongAnswer.textContent = t('popup.answerLabel');
  const spanAnswer = document.createElement('span');
  spanAnswer.className = 'answer-highlight';
  spanAnswer.textContent = message.answer;
  pAnswer.append(strongAnswer, ' ', spanAnswer);

  const pExplanation = document.createElement('p');
  const strongExplanation = document.createElement('strong');
  strongExplanation.textContent = t('popup.explainLabel');
  pExplanation.append(strongExplanation, ' ', message.explanation || '');

  const pSource = document.createElement('p');
  const small = document.createElement('small');
  const em = document.createElement('em');
  em.textContent = t('popup.source', message.source);
  small.appendChild(em);
  pSource.appendChild(small);

  resultEl.append(pAnswer, pExplanation, pSource);
}

// ======================
// 与 background / content 通信
// ======================
async function togglePlugin(enabled: boolean): Promise<void> {
  try {
    const response = await send({ type: 'TOGGLE_EXTENSION', enabled });
    if (!response.success) throw new Error(response.error);
    state.isEnabled = enabled;
    updateStatus(enabled ? t('popup.enabled') : t('popup.disabled'), enabled ? '#008000' : '#808080');
  } catch (err) {
    console.error('切换插件状态失败:', err);
    updateStatus(t('popup.toggleFailed'), '#ff0000');
    elements.pluginToggle.checked = !enabled;
    state.isEnabled = !enabled;
  }
}

/** 获取开关状态；完成后执行回调（消除旧版 100ms 定时器竞态） */
async function loadPluginState(onLoaded?: () => void): Promise<void> {
  try {
    const response = await send({ type: 'GET_STATUS' });
    state.isEnabled = response.enabled;
    elements.pluginToggle.checked = response.enabled;
    updateStatus(response.enabled ? t('popup.enabled') : t('popup.disabled'), response.enabled ? '#008000' : '#808080');
  } catch (err) {
    console.error('获取插件状态失败:', err);
    state.isEnabled = true;
    elements.pluginToggle.checked = true;
  } finally {
    onLoaded?.();
  }
}

async function triggerManualRecognition(): Promise<void> {
  if (!state.isEnabled) {
    updateStatus(t('popup.disabled'), '#808080');
    return;
  }

  updateStatus(t('popup.rerunning'), '#fff', true);
  elements.loadingIndicator.style.display = 'block';
  progress.set('running');

  try {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    if (!tab?.id) return;
    await browser.tabs.sendMessage(tab.id, { type: 'MANUAL_RECOGNITION' });
  } catch (err) {
    console.error('发送识别请求失败:', err);
    updateStatus(t('popup.unsupportedPage'), '#c62828');
  } finally {
    setTimeout(() => {
      elements.loadingIndicator.style.display = 'none';
    }, 1000);
  }
}

// ======================
// 初始化
// ======================
document.addEventListener('DOMContentLoaded', () => {
  applyI18n(document);

  elements.manualTriggerButton.addEventListener('click', triggerManualRecognition);

  elements.settingsButton.addEventListener('click', () => {
    browser.runtime.openOptionsPage();
  });

  // 事件委托：答案区内的"配置API"链接
  document.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'settings-link') {
      e.preventDefault();
      browser.runtime.openOptionsPage();
    }
  });

  elements.pluginToggle.addEventListener('change', (event) => {
    togglePlugin((event.target as HTMLInputElement).checked);
  });

  updateFooterStatus(t('popup.welcome'), '#000');

  // 监听来自 background / content 的通知
  browser.runtime.onMessage.addListener((raw: unknown) => {
    const message = raw as ExtensionMessage;
    switch (message?.type) {
      case 'PROCESSING_QUESTION':
        if (state.isEnabled) {
          updateStatus(t('popup.processing', message.question.substring(0, 30)), '#0000FF', true);
          progress.set('running');
        }
        break;
      case 'ANSWER_FOUND':
        if (state.isEnabled) {
          updateStatus(t('popup.answerFound', message.source), '#008000');
          updateFooterStatus(t('popup.footerAnswer', message.answer), '#000');
          renderAnswer(message);
          progress.set('done', 2000);
        }
        break;
      case 'NO_ANSWER_FOUND':
        if (state.isEnabled) {
          updateStatus(t('popup.noAnswer'), '#FF0000');
          updateFooterStatus('', '#000');
          progress.set('neutral', 1500);
        }
        break;
      case 'ERROR_OCCURRED':
        if (state.isEnabled) {
          updateStatus(t('popup.error', message.error), '#FF0000');
          updateFooterStatus('', '#000');
          progress.set('error', 3000);
        }
        break;
      case 'STATUS_CHANGED':
        state.isEnabled = message.enabled;
        elements.pluginToggle.checked = message.enabled;
        updateStatus(message.enabled ? t('popup.enabled') : t('popup.disabled'), message.enabled ? '#008000' : '#808080');
        break;
      default:
        break;
    }
    return undefined;
  });

  // 状态加载完成后再触发首次识别（无竞态）
  loadPluginState(() => {
    if (state.isEnabled) {
      triggerManualRecognition();
    }
  });

  // A2 学习闭环：今日待复习提示（点击打开题库管理页）
  void getDueReviews()
    .then((due) => {
      if (due.length === 0) return;
      const el = document.getElementById('due-review')!;
      el.textContent = t('popup.dueReview', due.length);
      el.style.display = 'block';
      el.addEventListener('click', () => {
        void browser.tabs.create({ url: browser.runtime.getURL('/bank.html') });
      });
    })
    .catch(() => undefined); // IDB 不可用时静默
});

console.log('[popup] 已初始化');
