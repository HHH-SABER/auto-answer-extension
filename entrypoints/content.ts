import { browser } from 'wxt/browser';
// CSS 通过构建导入注入（cssInjectionMode 默认 "manifest"，自动加入 manifest.css）
import '~/assets/content.css';
import type { AnswerResult, ExtensionMessage } from '../core/types';
import { send, notify } from '../core/messaging';
import {
  detectQuestionElement,
  detectOptionElements,
  enhancedTextExtraction,
  isSupportedLearningPage,
  type QuestionData,
} from '../core/detect';
import { cleanText, extractOptionLetter, stripOptionPrefix, normalizeForCompare, normalizeQuestionKey } from '../core/text';
import { recognizeTextWithOCR } from '../core/ocr';
import { overrideAntiCopyStyles, overrideAntiCopyEvents } from '../core/anti-copy';
import { ToastController, type ToastHost, type ToastType } from '../core/toast';

export default defineContentScript({
  matches: [
    '*://*.yuketang.cn/*',
    '*://*.yuketang.com/*',
    '*://*.rainclassroom.cn/*',
    '*://*.rainclassroom.com/*',
    '*://*.xuetangx.com/*',
    '*://*.zhihuishu.com/*',
    '*://*.icourse163.org/*',
  ],
  runAt: 'document_idle',
  main() {
    const state = {
      isProcessing: false,
      lastQuestionKey: null as string | null,
      lastProcessedTime: 0,
      isEnabled: true,
    };

    // ======================
    // 页面 UI
    // ======================

    // ---- 页内 toast（固定顶部居中，自动隐藏）----
    // 结构兼容 ToastHost（show/hide），el 为内部渲染状态
    const toastHost = {
      el: undefined as HTMLElement | undefined,
      show(message: string, type: ToastType) {
        if (!this.el) {
          this.el = document.createElement('div');
          document.body.appendChild(this.el);
        }
        this.el.className = `auto-answer-toast auto-answer-toast--${type}`;
        this.el.textContent = message;
      },
      hide() {
        this.el?.remove();
        this.el = undefined;
      },
    };
    const toast = new ToastController(toastHost);

    /**
     * 注入解析框（DOM API 构建，防 XSS；先移除紧邻旧框避免重复）。
     * 附带「保存到题库」操作，将本次答案写入本地题库（IndexedDB）。
     */
    async function showExplanation(questionData: QuestionData, result: AnswerResult): Promise<void> {
      const questionElement = questionData.element;
      const existing = questionElement.nextElementSibling;
      if (existing?.classList.contains('auto-answer-explanation-container')) {
        existing.remove();
      }

      const container = document.createElement('div');
      container.className = 'auto-answer-explanation-container';

      const indicator = document.createElement('div');
      indicator.className = 'answer-indicator';
      indicator.textContent = '!';

      const strong = document.createElement('strong');
      strong.textContent = '解析:';

      container.append(
        indicator,
        strong,
        document.createElement('br'),
        document.createTextNode(result.explanation || ''),
        document.createElement('br'),
      );

      const small = document.createElement('small');
      const em = document.createElement('em');
      em.textContent = `来源: ${result.source || '未知'} · 仅供学习参考，请遵守所在平台考试规则`;
      small.appendChild(em);
      container.appendChild(small);

      // 「保存到题库」：打通后台 SAVE_TO_BANK 通道，沉淀有效答案供下次免 API 命中
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'aa-save-btn';
      saveBtn.textContent = '保存到题库';
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = '保存中…';
        try {
          const response = await send({
            type: 'SAVE_TO_BANK',
            question: questionData.text,
            answer: result.answer,
            explanation: result.explanation,
          });
          if (!response.success) throw new Error(response.error);
          saveBtn.textContent = '已保存 ✓';
          saveBtn.classList.add('aa-save-btn--done');
        } catch (err) {
          console.error('[content] 保存到题库失败:', err);
          saveBtn.disabled = false;
          saveBtn.textContent = '保存失败，点击重试';
        }
      });
      container.appendChild(saveBtn);

      questionElement.parentNode?.insertBefore(container, questionElement.nextSibling);
    }

    /**
     * 高亮与答案匹配的选项。
     * 历史版本恒高亮第一个选项（误导），本版本按字母/内容匹配，未命中不高亮。
     */
    function highlightAnswer(questionData: QuestionData, answerResult: AnswerResult): void {
      (questionData.element as HTMLElement).classList.add('question-highlight');

      const options = questionData.options ?? [];
      if (options.length === 0 || !answerResult.answer) return;

      const answerText = String(answerResult.answer).trim();
      const answerLetter = extractOptionLetter(answerText);
      const answerContent = normalizeForCompare(stripOptionPrefix(answerText));
      if (!answerLetter && !answerContent) return;

      for (const option of options) {
        const optionEl = option.element as HTMLElement;
        const optionText = option.text || optionEl.innerText?.trim() || '';
        if (!optionText) continue;

        const optionLetter = extractOptionLetter(optionText);
        const optionContent = normalizeForCompare(stripOptionPrefix(optionText));

        let matched = false;
        if (answerLetter && optionLetter === answerLetter) matched = true;
        if (!matched && answerContent && optionContent) {
          matched =
            answerContent === optionContent ||
            (answerContent.length >= 2 && optionContent.includes(answerContent)) ||
            (optionContent.length >= 2 && answerContent.includes(optionContent));
        }

        if (matched) {
          optionEl.style.backgroundColor = '#ffff00';
          optionEl.style.border = '1px dashed #ff0000';
        }
      }
    }

    function clearAllOverlays(): void {
      document.querySelectorAll('.question-highlight').forEach((el) => el.classList.remove('question-highlight'));
      document.querySelectorAll('.auto-answer-explanation-container').forEach((el) => el.remove());
    }

    // ======================
    // 题目采集
    // ======================

    async function getCurrentQuestion(): Promise<QuestionData | null> {
      const questionEl = detectQuestionElement();
      if (!questionEl) return null;

      const options = detectOptionElements();

      let questionText = enhancedTextExtraction(questionEl);
      if (questionText.length < 10) {
        console.log('[content] DOM 文本提取不完整，尝试 OCR 兜底');
        const ocrText = await recognizeTextWithOCR(questionEl);
        if (ocrText && ocrText.length > questionText.length) {
          questionText = cleanText(ocrText);
        }
      }

      const processedOptions = await Promise.all(
        options.map(async (option) => {
          if (option.text.length < 2) {
            const ocrText = await recognizeTextWithOCR(option.element);
            if (ocrText && ocrText.length > option.text.length) {
              return { ...option, text: cleanText(ocrText) };
            }
          }
          return option;
        }),
      );

      return { element: questionEl, text: cleanText(questionText), options: processedOptions };
    }

    // ======================
    // 主流程
    // ======================

    async function processQuestion(manual = false): Promise<void> {
      if (!browser.runtime.id) {
        console.warn('[content] 扩展上下文已失效，终止处理');
        return;
      }
      if (state.isProcessing) {
        // 手动触发时明确反馈，避免"点了没反应"的困惑
        if (manual) toast.show('正在处理上一题，请稍候', 'info');
        return;
      }
      if (!state.isEnabled) return;
      state.isProcessing = true;

      try {
        if (manual) toast.show('正在识别题目…', 'info');

        const questionData = await getCurrentQuestion();
        if (!questionData || !questionData.text) {
          if (manual) toast.show('未检测到有效题目', 'info');
          notify({ type: 'NO_ANSWER_FOUND' });
          return;
        }

        // 同题 30 秒内不重复处理（按归一化指纹，而非原文比较）
        const key = normalizeQuestionKey(questionData.text);
        if (key && key === state.lastQuestionKey && Date.now() - state.lastProcessedTime < 30000) {
          if (manual) toast.show('该题目刚处理过，请稍后再试', 'info');
          return;
        }
        state.lastQuestionKey = key;
        state.lastProcessedTime = Date.now();

        notify({ type: 'PROCESSING_QUESTION', question: questionData.text });

        // 单一管线在 background：缓存 → 题库 → API
        const response = await send({
          type: 'GET_ANSWER',
          question: questionData.text,
          options: questionData.options.map((opt) => opt.text),
        });

        if (response.success) {
          const result = response.result;
          showExplanation(questionData, result);
          highlightAnswer(questionData, result);
          if (manual) toast.show('已获取解析 ✓', 'success');
          notify({
            type: 'ANSWER_FOUND',
            question: questionData.text,
            answer: result.answer,
            explanation: result.explanation,
            source: result.source,
          });
        } else {
          // 失败反馈无论手动/自动都展示（错误重要，且解析框不会出现）
          toast.show(response.error, 'error');
          notify({ type: 'ERROR_OCCURRED', error: response.error });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes('Extension context invalidated')) {
          console.error('[content] 处理题目失败:', msg);
          toast.show(msg, 'error');
          notify({ type: 'ERROR_OCCURRED', error: msg });
        }
      } finally {
        state.isProcessing = false;
      }
    }

    // ======================
    // 消息监听
    // ======================

    browser.runtime.onMessage.addListener((raw: unknown) => {
      const message = raw as ExtensionMessage;
      switch (message?.type) {
        case 'STATUS_CHANGED':
          state.isEnabled = message.enabled;
          // 开/关状态页面内明确提示（无论来源：popup/快捷键）
          toast.show(
            message.enabled ? '题库助手已启用' : '题库助手已禁用',
            message.enabled ? 'success' : 'info',
          );
          if (!message.enabled) clearAllOverlays();
          return undefined;

        case 'MANUAL_RECOGNITION': {
          // 纵深防御：matches 已限制注入范围，此处再校验一次
          if (!isSupportedLearningPage()) return { status: 'skipped_not_supported' };
          if (!state.isEnabled) {
            toast.show('插件当前已禁用（Alt+S 可开启）', 'info');
            return { status: 'skipped_disabled' };
          }
          processQuestion(true);
          return { status: 'processed' };
        }

        case 'CLEAR_ALL':
          clearAllOverlays();
          state.lastQuestionKey = null;
          state.lastProcessedTime = 0;
          return undefined;

        default:
          return undefined;
      }
    });

    // ======================
    // 初始化
    // ======================

    async function checkInitialStatus(): Promise<void> {
      try {
        const response = await send({ type: 'GET_STATUS' });
        state.isEnabled = response.enabled;
        console.log('[content] 初始开关状态:', state.isEnabled ? '启用' : '禁用');
      } catch {
        state.isEnabled = true;
      }
    }

    function initialize(): void {
      if (!isSupportedLearningPage()) return;
      overrideAntiCopyStyles();
      overrideAntiCopyEvents();
      checkInitialStatus();
    }

    // document_idle 注入时 load 事件可能已触发，需两路处理
    if (document.readyState === 'complete') {
      initialize();
    } else {
      window.addEventListener('load', initialize, { once: true });
    }

    // DOM 变化 → 防抖识别（动态加载的题目）
    // 注意：过滤本扩展自身注入的节点（toast/解析框），否则会自我触发识别循环
    let recognitionTimeout: ReturnType<typeof setTimeout> | undefined;
    const isOwnNode = (node: Node): boolean =>
      node instanceof HTMLElement &&
      (node.classList.contains('auto-answer-toast') ||
        node.classList.contains('auto-answer-explanation-container'));
    const observer = new MutationObserver((mutations) => {
      const hasExternalChange = mutations.some(
        (m) => [...m.addedNodes].some((n) => !isOwnNode(n)),
      );
      if (!hasExternalChange) return;
      if (!isSupportedLearningPage() || !state.isEnabled || state.isProcessing) return;
      clearTimeout(recognitionTimeout);
      recognitionTimeout = setTimeout(() => processQuestion(false), 1000);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    console.log('[content] 内容脚本已初始化');
  },
});
