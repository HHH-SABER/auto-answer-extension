import { browser } from 'wxt/browser';
// CSS 通过构建导入注入（cssInjectionMode 默认 "manifest"，自动加入 manifest.css）
import '~/assets/content.css';
import type { AnswerResult, ExtensionMessage } from '../core/types';
import { send, notify } from '../core/messaging';
import {
  detectQuestionElement,
  detectQuestionElements,
  detectOptionElements,
  extractQuestionText,
  assignOptionsToQuestions,
  isSupportedLearningPage,
  type QuestionData,
} from '../core/detect';
import { cleanText, extractOptionLetter, stripOptionPrefix, normalizeForCompare, normalizeQuestionKey } from '../core/text';
import { recognizeTextWithOCR, captureElementImage } from '../core/ocr';
import { getSettings, isAnsweringEnabled } from '../core/settings';
import { isVisionConfigured } from '../core/chains';
import { t } from '../core/i18n';
import { overrideAntiCopyStyles, overrideAntiCopyEvents } from '../core/anti-copy';
import { ToastController, type ToastType } from '../core/toast';
import { createPanel, type PanelData, type PanelHandle, type PanelActions } from '../core/panel';
import { mountVideoControl } from '../core/video';
import { looksLikeQuestion } from '../core/question-guard';
import { hasEncryptedFont } from '../core/font-cipher';
import { applyMapping, loadMappingForFamily } from '../core/font-decode';

/**
 * 取两个元素最近的共同祖先（用于把「题干 + 选项」一起截进图片）。
 * 任一方为空时返回另一个；找不到（不在同一树）返回 null。
 */
function commonAncestor(a: Element, b: Element | undefined): Element | null {
  if (!b) return a;
  const ancestors = new Set<Element>();
  for (let node: Element | null = a; node; node = node.parentElement) ancestors.add(node);
  for (let node: Element | null = b; node; node = node.parentElement) {
    if (ancestors.has(node)) return node;
  }
  return null;
}

/**
 * 取元素所用字体对应的「乱码 → 真实字符」映射。
 * 命中不了（非加密字体 / 字体解析失败 / woff2）返回 null。
 */
async function mappingForElement(el: Element): Promise<Record<string, string> | null> {
  try {
    const computed = el.ownerDocument.defaultView?.getComputedStyle(el).fontFamily ?? '';
    const family = (computed.split(',')[0] ?? '').replace(/["']/g, '').trim();
    return family ? await loadMappingForFamily(family) : null;
  } catch (err) {
    console.warn('[content] 字体映射解析失败:', err);
    return null;
  }
}

export default defineContentScript({
  matches: [
    '*://*.yuketang.cn/*',
    '*://*.yuketang.com/*',
    '*://*.rainclassroom.cn/*',
    '*://*.rainclassroom.com/*',
    '*://*.xuetangx.com/*',
    '*://*.zhihuishu.com/*',
    '*://*.icourse163.org/*',
    '*://*.chaoxing.com/*',
    '*://*.imooc.com/*',
    '*://*.study.163.com/*',
    '*://*.bilibili.com/*',
  ],
  // F5：运行时注册（chrome.scripting），按平台开关动态启停注入
  registration: 'runtime',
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
     * B2：Shadow DOM 侧边面板（替代追加式解析框）。
     * 结果展示、保存/反馈操作全部在面板内完成，样式与目标站完全隔离。
     */
    let panel: PanelHandle | null = null;

    function panelActionsFor(data: PanelData): PanelActions {
      return {
        onSave: async () => {
          const response = await send({
            type: 'SAVE_TO_BANK',
            question: data.question,
            answer: data.answer,
            explanation: data.explanation,
          });
          if (!response.success) throw new Error(response.error);
        },
        onFeedbackWrong: async () => {
          const response = await send({
            type: 'SAVE_TO_BANK',
            question: data.question,
            answer: data.answer,
            explanation: data.explanation,
            feedback: 'wrong',
          });
          if (!response.success) throw new Error(response.error);
        },
        onRerun: () => {
          void processQuestion(true);
        },
      };
    }

    function showResultPanel(questionData: QuestionData, result: AnswerResult, fromImage: boolean): void {
      panel ??= createPanel();
      const data: PanelData = {
        question: questionData.text,
        answer: result.answer,
        explanation: result.explanation,
        source: result.source,
        lowConfidence: result.lowConfidence,
        fromImage,
      };
      panel.show(data, panelActionsFor(data));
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
      // 兼容清理：旧版本注入的追加式解析框
      document.querySelectorAll('.auto-answer-explanation-container').forEach((el) => el.remove());
      panel?.hide();
    }

    // ======================
    // 题目采集
    // ======================

    /**
     * 采集当前题目。
     * 注意：题干 OCR 已移至 processQuestion（由"视觉优先/OCR 兜底"决策取代）；
     * 选项文本过短时的 OCR 兜底保留在此处。
     */
    async function getCurrentQuestion(): Promise<QuestionData | null> {
      const questionEl = detectQuestionElement();
      if (!questionEl) return null;

      const options = detectOptionElements();
      const questionText = cleanText(extractQuestionText(questionEl));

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

      return { element: questionEl, text: questionText, options: processedOptions };
    }

    /**
     * D2：多题采集——detectQuestionElements 全量检测 + 选项按 DOM 位置归属。
     * 仅批量路径使用；单题路径保持 getCurrentQuestion 原行为（全局选项全部归属单题）。
     */
    async function getCurrentQuestions(): Promise<QuestionData[]> {
      const questionEls = detectQuestionElements();
      if (questionEls.length === 0) return [];
      const optionGroups = assignOptionsToQuestions(questionEls, detectOptionElements());
      return Promise.all(
        questionEls.map(async (el, i) => {
          const questionText = cleanText(extractQuestionText(el));
          const processedOptions = await Promise.all(
            (optionGroups[i] ?? []).map(async (option) => {
              if (option.text.length < 2) {
                const ocrText = await recognizeTextWithOCR(option.element);
                if (ocrText && ocrText.length > option.text.length) {
                  return { ...option, text: cleanText(ocrText) };
                }
              }
              return option;
            }),
          );
          return { element: el, text: questionText, options: processedOptions };
        }),
      );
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
        if (manual) toast.show(t('toast.recognizing'), 'info');
        return;
      }
      if (!state.isEnabled) return;
      state.isProcessing = true;

      try {
        if (manual) toast.show(t('toast.recognizing'), 'info');

        // D2：多题检测。≥2 道文本题 → 批量链路（单次 API 请求）；否则落入原单题流程
        const questions = await getCurrentQuestions();
        if (questions.length > 1) {
          // 自动模式要求「像一道题」，避免把视频页/公告页的段落误判成多题
          const textQuestions = questions.filter(
            (q) => q.text.length >= 5 && (manual || looksLikeQuestion(q.text, (q.options ?? []).map((o) => o.text))),
          );
          if (textQuestions.length > 1) {
            await processBatch(textQuestions, manual);
            return;
          }
        }

        const questionData = questions.length === 1 ? questions[0]! : await getCurrentQuestion();
        if (!questionData) {
          if (manual) toast.show(t('toast.noQuestion'), 'info');
          notify({ type: 'NO_ANSWER_FOUND' });
          return;
        }

        // 自动识别只处理「像一道题」的内容：视频页正文/课程介绍常被启发式误判为题干，
        // 命中不了题目特征时静默跳过（手动触发 Alt+A 仍然可用）
        if (!manual && !looksLikeQuestion(questionData.text, (questionData.options ?? []).map((o) => o.text))) {
          return;
        }

        // ---- 题干过短 → 疑似图片题：视觉优先，OCR 兜底 ----
        let questionText = questionData.text;
        let imageDataUrl: string | undefined;
        if (questionText.length < 10) {
          let visionCandidate = false;
          try {
            const settings = await getSettings();
            // 视觉链路可用性：本地/独立视觉已配置即可（无多模态解析供应商不再阻断图片题）
            visionCandidate = settings.visionEnabled && isAnsweringEnabled(settings) && isVisionConfigured(settings);
          } catch {
            visionCandidate = false;
          }
          if (visionCandidate) {
            if (manual) toast.show(t('toast.imageDetected'), 'info');
            imageDataUrl = (await captureElementImage(questionData.element)) ?? undefined;
          }
          if (!imageDataUrl) {
            // 本地 OCR 兜底（无 API 或截图失败）
            const ocrText = await recognizeTextWithOCR(questionData.element);
            if (ocrText && ocrText.length > questionText.length) {
              questionText = cleanText(ocrText);
            }
          }
        } else if (hasEncryptedFont(questionData.element)) {
          // 页面使用加密字体（字形改码）：优先尝试字形还原，失败再退回截图识别
          let decodedOk = false;
          try {
            const mapping = await mappingForElement(questionData.element);
            if (mapping) {
              const restored = applyMapping(questionData.text, mapping);
              console.info(
                `[content] 加密字体还原：映射 ${Object.keys(mapping).length} 条，覆盖率 ${(restored.coverage * 100).toFixed(0)}%`,
              );
              if (restored.coverage >= 0.8) {
                questionText = restored.decoded;
                // 选项同样被改码，一并还原
                for (const option of questionData.options) {
                  option.text = applyMapping(option.text, mapping).decoded;
                }
                decodedOk = true;
                if (manual) toast.show(t('toast.fontDecoded'), 'success');
              }
            } else {
              console.warn('[content] 未能从字体文件建立还原映射（可能是 woff2 或字形名缺失）');
            }
          } catch (err) {
            console.warn('[content] 字体还原失败，改用截图识别:', err);
          }

          if (!decodedOk) {
            if (manual) toast.show(t('toast.encryptedFont'), 'info');
            // 截图范围扩到「题干 + 选项」的共同祖先，否则选项文字也在图外
            const shotTarget =
              commonAncestor(questionData.element, questionData.options[0]?.element) ?? questionData.element;
            imageDataUrl = (await captureElementImage(shotTarget)) ?? undefined;
            // 截图之外一定再跑一次 OCR：面板要显示可读题干，模型也需要文本上下文
            try {
              const ocrText = cleanText(await recognizeTextWithOCR(questionData.element));
              if (ocrText.length >= 8) {
                questionText = ocrText;
                console.info('[content] 加密字体已改用 OCR 文本:', ocrText.slice(0, 40));
              } else {
                console.warn('[content] OCR 未识别出可用文本，题干仍为页面原始（乱码）内容');
              }
            } catch (err) {
              console.warn('[content] 加密字体 OCR 失败:', err);
            }
          }
        }

        if (!imageDataUrl && questionText.length < 3) {
          if (manual) toast.show(t('toast.noQuestionContent'), 'info');
          notify({ type: 'NO_ANSWER_FOUND' });
          return;
        }

        // 同题 30 秒内不重复处理（按归一化指纹，而非原文比较）
        const key = normalizeQuestionKey(questionText);
        if (key && key === state.lastQuestionKey && Date.now() - state.lastProcessedTime < 30000) {
          if (manual) toast.show(t('toast.recent'), 'info');
          return;
        }
        state.lastQuestionKey = key;
        state.lastProcessedTime = Date.now();

        notify({ type: 'PROCESSING_QUESTION', question: questionText });

        // E1：流式态面板骨架（缓存/题库命中时响应立即返回并覆盖骨架）
        panel ??= createPanel();
        panel.showStreaming(questionText, { fromImage: !!imageDataUrl });

        // 单一管线在 background：缓存 → 题库 → API（含视觉/流式链路）
        const response = await send({
          type: 'GET_ANSWER',
          question: questionText,
          options: questionData.options.map((opt) => opt.text),
          imageDataUrl,
        });

        if (response?.success) {
          const result = response.result;
          showResultPanel(questionData, result, !!imageDataUrl);
          highlightAnswer(questionData, result);
          if (manual) toast.show(t('toast.answerReady'), 'success');
          notify({
            type: 'ANSWER_FOUND',
            question: questionText,
            answer: result.answer,
            explanation: result.explanation,
            source: result.source,
            lowConfidence: result.lowConfidence,
          });
        } else {
          // 失败反馈无论手动/自动都展示（错误重要）
          const error = response?.error ?? '后台无响应，请刷新页面后重试';
          toast.show(error, 'error');
          panel.showError(error);
          notify({ type: 'ERROR_OCCURRED', error });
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
    // D2：批量流程（同页多题合并为单次请求）
    // ======================

    async function processBatch(questions: QuestionData[], manual: boolean): Promise<void> {
      // 批量去重指纹：全页题目归一化拼接
      const key = normalizeQuestionKey(questions.map((q) => q.text).join('|'));
      if (key && key === state.lastQuestionKey && Date.now() - state.lastProcessedTime < 30000) {
        if (manual) toast.show(t('toast.recentBatch'), 'info');
        return;
      }
      state.lastQuestionKey = key;
      state.lastProcessedTime = Date.now();

      // 加密字体：批量题同样要还原，否则整批题干/选项都是乱码
      for (const question of questions) {
        if (!hasEncryptedFont(question.element)) continue;
        const mapping = await mappingForElement(question.element);
        if (!mapping) continue;
        question.text = applyMapping(question.text, mapping).decoded;
        for (const option of question.options) option.text = applyMapping(option.text, mapping).decoded;
      }

      notify({ type: 'PROCESSING_QUESTION', question: t('popup.batchQuestion', questions.length) });

      // 批量链路为非流式：先显示提示骨架，结果就绪后整页渲染
      panel ??= createPanel();
      panel.showStreaming(t('popup.batchQuestion', questions.length));

      const response = await send({
        type: 'GET_ANSWER_BATCH',
        items: questions.map((q) => ({ question: q.text, options: q.options.map((opt) => opt.text) })),
      });

      if (response?.success) {
        const results = response.result;
        const entries = questions.map((q, i) => {
          const r = results[i] ?? null;
          if (r) {
            // 逐题就地高亮（题干 + 命中选项）
            highlightAnswer(q, r);
            notify({
              type: 'ANSWER_FOUND',
              question: q.text,
              answer: r.answer,
              explanation: r.explanation,
              source: r.source,
              lowConfidence: r.lowConfidence,
            });
          }
          return {
            question: q.text,
            answer: r?.answer ?? null,
            explanation: r?.explanation ?? '',
            source: r?.source ?? '',
            lowConfidence: r?.lowConfidence,
          };
        });
        panel.showBatch(entries);
        if (manual) toast.show(t('toast.batchDone'), 'success');
      } else {
        const error = response?.error ?? '后台无响应，请刷新页面后重试';
        toast.show(error, 'error');
        panel.showError(error);
        notify({ type: 'ERROR_OCCURRED', error });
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
            message.enabled ? t('toast.enabled') : t('toast.disabled'),
            message.enabled ? 'success' : 'info',
          );
          if (!message.enabled) clearAllOverlays();
          return undefined;

        // E1：流式增量 → 面板渐进渲染
        case 'STREAM_DELTA':
          panel?.updateStreaming(message.partial);
          return undefined;

        case 'MANUAL_RECOGNITION': {
          // 纵深防御：matches 已限制注入范围，此处再校验一次
          if (!isSupportedLearningPage()) return { status: 'skipped_not_supported' };
          if (!state.isEnabled) {
            toast.show(t('toast.pluginDisabled'), 'info');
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

    function initialize(): void {      if (!isSupportedLearningPage()) return;
      overrideAntiCopyStyles();
      overrideAntiCopyEvents();
      checkInitialStatus();
      // 视频控制（倍速 / 自动连播 / 后台保活）与答题互不影响，失败静默
      void mountVideoControl().catch((err) => {
        console.warn('[content] 视频控制初始化失败:', err);
      });
    }

    // document_idle 注入时 load 事件可能已触发，需两路处理
    if (document.readyState === 'complete') {
      initialize();
    } else {
      window.addEventListener('load', initialize, { once: true });
    }

    // DOM 变化 → 防抖识别（动态加载的题目）
    // 注意：过滤本扩展自身注入的节点（toast/面板），否则会自我触发识别循环
    let recognitionTimeout: ReturnType<typeof setTimeout> | undefined;
    const isOwnNode = (node: Node): boolean =>
      node instanceof HTMLElement &&
      (node.classList.contains('auto-answer-toast') ||
        node.id === 'aa-panel-host' ||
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
