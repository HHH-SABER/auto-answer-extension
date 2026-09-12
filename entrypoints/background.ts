import { browser } from 'wxt/browser';
import type { AnswerResult, ExtensionMessage, RpcResult } from '../core/types';
import { getSettings, initializeSettings } from '../core/settings';
import { saveToBank, findInBank } from '../core/question-bank';
import {
  fetchAnswerWithStream,
  fetchAnswerWithRetry,
  fetchAnswerBatch,
  hasStrongModel,
  parsingLabel,
  type BatchItem,
  type BatchResult,
} from '../core/providers';
import { resolveWithTiering } from '../core/answer-tiering';
import { notify, broadcastToTabs } from '../core/messaging';
import { AnswerCache, CACHE_STORAGE_KEY, type CacheEntry } from '../core/answer-cache';
import { checkAnswerConsistency } from '../core/answer-check';
import { handleCommand } from '../core/commands';
import {
  ENABLED_PLATFORMS_KEY,
  normalizeEnabledPlatforms,
  enabledPlatformMatches,
} from '../core/platforms';

/**
 * Background：单一答案管线 + 消息路由。
 * 管线：答案缓存（TTL） → 本地题库（IndexedDB） → LLM API（带指数退避重试，成功后写缓存）。
 * 限流状态保存在 storage.session，跨 Service Worker 重启存活（替代旧版内存静态变量）。
 */

const REQUEST_COOLDOWN_MS = 3000;
const LOCK_KEY = 'answerRequestLock';

interface LockState {
  processing: boolean;
  lastRequest: number;
}

async function acquireLock(): Promise<string | null> {
  const data = (await browser.storage.session.get(LOCK_KEY)) as Record<string, LockState>;
  const state = data[LOCK_KEY];
  const now = Date.now();

  if (state?.processing) return '请求处理中，请稍后再试';
  if (state?.lastRequest && now - state.lastRequest < REQUEST_COOLDOWN_MS) {
    const wait = Math.ceil((REQUEST_COOLDOWN_MS - (now - state.lastRequest)) / 1000);
    return `请求太频繁，请等待 ${wait} 秒后再试`;
  }

  await browser.storage.session.set({ [LOCK_KEY]: { processing: true, lastRequest: now } });
  return null;
}

async function releaseLock(): Promise<void> {
  const data = (await browser.storage.session.get(LOCK_KEY)) as Record<string, LockState>;
  const state = data[LOCK_KEY];
  await browser.storage.session.set({
    [LOCK_KEY]: { processing: false, lastRequest: state?.lastRequest ?? Date.now() },
  });
}

/** 答案缓存（chrome.storage.local 持久化，跨 SW 重启存活） */
const answerCache = new AnswerCache({
  load: async () => {
    const data = (await browser.storage.local.get(CACHE_STORAGE_KEY)) as Record<
      string,
      Record<string, unknown>
    >;
    return (data[CACHE_STORAGE_KEY] as Record<string, CacheEntry>) ?? {};
  },
  save: (map) => browser.storage.local.set({ [CACHE_STORAGE_KEY]: map }),
});

/** 答案管线：答案缓存 → 本地题库 → API（文本/视觉，成功后本地校验并写缓存）；onPartial 用于流式推送 */
async function resolveAnswer(
  question: string,
  options: string[],
  imageDataUrl: string | undefined,
  senderTabId: number | undefined,
): Promise<AnswerResult> {
  // 图片题允许题干文本为空（以截图为准）
  if (!imageDataUrl && (!question || question.trim().length < 3)) {
    throw new Error('问题无效或太短');
  }

  // 1. 同题答案缓存（TTL 7 天，重复题目零 API 开销）
  const cached = await answerCache.get(question);
  if (cached) return cached;

  const settings = await getSettings();

  // 2. 本地题库（IndexedDB，相似度匹配）
  if (settings.enableLocalDB && question) {
    const bankMatch = await findInBank(question);
    if (bankMatch) {
      return {
        answer: bankMatch.answer,
        explanation: bankMatch.explanation || '（本地题库命中，无解析）',
        source: '本地题库',
        confidence: bankMatch.confidence,
      };
    }
  }

  // 3. LLM API（imageDataUrl 存在时走视觉链路；D2 分级：低置信升级强模型）
  // 密钥校验下沉到 providers（解析/视觉/本地链路各自校验）；本地模型不受云端 API 开关限制
  const apiAllowed =
    settings.useThirdPartyAPI || settings.localParseEnabled || settings.localVisionEnabled;
  if (!apiAllowed) throw new Error('未启用API解析，请在设置中开启');

  const result = await resolveWithTiering(
    settings,
    options,
    // 一级模型：E1 流式生成，增量定向推送到发起请求的标签页
    () =>
      fetchAnswerWithStream(settings, question, options, imageDataUrl, (partial) => {
        if (senderTabId === undefined) return;
        void browser.tabs
          .sendMessage(senderTabId, { type: 'STREAM_DELTA', partial })
          .catch(() => undefined); // 页面关闭等场景静默
      }),
    // 二级强模型：非流式单次（升级仅在低置信时触发）
    () => fetchAnswerWithRetry(settings, question, options, imageDataUrl, undefined, 2),
  );

  // 写缓存失败不影响主流程
  answerCache.set(question, result).catch((err) => {
    console.warn('[background] 写入答案缓存失败:', err);
  });
  return result;
}

async function handleGetAnswer(
  message: Extract<ExtensionMessage, { type: 'GET_ANSWER' }>,
  senderTabId: number | undefined,
): Promise<RpcResult<AnswerResult>> {
  const lockError = await acquireLock();
  if (lockError) return { success: false, error: lockError };

  try {
    const result = await resolveAnswer(message.question, message.options ?? [], message.imageDataUrl, senderTabId);
    return { success: true, result };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    await releaseLock();
  }
}

// ======================
// D2：同页多题批量解析
// ======================

/** 批量上限：防止启发式误检导致一次请求题目过多 */
const BATCH_MAX_ITEMS = 5;

async function handleGetAnswerBatch(
  message: Extract<ExtensionMessage, { type: 'GET_ANSWER_BATCH' }>,
): Promise<RpcResult<Array<AnswerResult | null>>> {
  const items: BatchItem[] = message.items
    .map((i) => ({ question: (i.question ?? '').trim(), options: i.options ?? [] }))
    .filter((i) => i.question.length >= 5)
    .slice(0, BATCH_MAX_ITEMS);
  if (items.length === 0) return { success: false, error: '无有效题目' };
  if (items.length === 1) {
    const single = await handleGetAnswer({ type: 'GET_ANSWER', ...items[0]! }, undefined);
    return single.success ? { success: true, result: [single.result] } : single;
  }

  const lockError = await acquireLock();
  if (lockError) return { success: false, error: lockError };

  // 结果数组与输入顺序对齐；null = 该题未解析出
  const results: Array<AnswerResult | null> = new Array(items.length).fill(null);
  const missIdx: number[] = [];

  try {
    const settings = await getSettings();

    // 1. 逐题查缓存与本地题库，收集未命中
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const cached = await answerCache.get(item.question);
      if (cached) {
        results[i] = cached;
        continue;
      }
      if (settings.enableLocalDB) {
        const bankMatch = await findInBank(item.question);
        if (bankMatch) {
          results[i] = {
            answer: bankMatch.answer,
            explanation: bankMatch.explanation || '（本地题库命中，无解析）',
            source: '本地题库',
            confidence: bankMatch.confidence,
          };
          continue;
        }
      }
      missIdx.push(i);
    }

    if (missIdx.length > 0) {
      const apiAllowed =
        settings.useThirdPartyAPI || settings.localParseEnabled || settings.localVisionEnabled;
      if (!apiAllowed) throw new Error('未启用API解析，请在设置中开启');
    }

    // 2. 多题未命中 → 合并为单次批量请求
    if (missIdx.length > 1) {
      let batchResults: Array<BatchResult | null> | null = null;
      try {
        batchResults = await fetchAnswerBatch(settings, missIdx.map((i) => items[i]!));
      } catch (err) {
        // 批量失败 → 降级为逐题请求（不整单失败）
        console.warn('[background] 批量请求失败，降级为逐题解析:', err instanceof Error ? err.message : err);
      }

      if (batchResults) {
        const base = parsingLabel(settings);
        for (let k = 0; k < missIdx.length; k++) {
          const i = missIdx[k]!;
          const slot = batchResults[k] ?? null;
          if (!slot) continue; // 槽位缺失 → 稍后走单题兜底
          results[i] = await postProcessBatchItem(settings, items[i]!, slot, base);
        }
      }
    }

    // 3. 槽位兜底：批量缺失 / 批量失败 / 单题未命中 → 走单题管线（含分级与缓存写入）
    for (const i of missIdx) {
      if (results[i]) continue;
      try {
        results[i] = await resolveAnswer(items[i]!.question, items[i]!.options, undefined, undefined);
      } catch (err) {
        console.warn(`[background] 批量第 ${i + 1} 题解析失败:`, err instanceof Error ? err.message : err);
      }
    }

    // 4. 未命中题写缓存（命中缓存/题库的不重复写）
    for (let i = 0; i < items.length; i++) {
      const r = results[i];
      if (r && missIdx.includes(i)) {
        answerCache.set(items[i]!.question, r).catch(() => undefined);
      }
    }

    if (results.every((r) => r === null)) {
      return { success: false, error: '所有题目均未解析出答案' };
    }
    return { success: true, result: results };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    await releaseLock();
  }
}

/** 批量单项后处理：一致性校验 + 低置信升级强模型（升级失败保留原结果） */
async function postProcessBatchItem(
  settings: Awaited<ReturnType<typeof getSettings>>,
  item: BatchItem,
  slot: BatchResult,
  baseLabel: string,
): Promise<AnswerResult> {
  const base: AnswerResult = {
    answer: slot.answer,
    explanation: slot.explanation,
    source: `${baseLabel}·批量`,
  };
  const check = checkAnswerConsistency(base.answer, item.options);
  if (check.consistent || !hasStrongModel(settings)) {
    return check.consistent ? base : { ...base, lowConfidence: true };
  }
  // 低置信 → 升级强模型单题重问
  try {
    const up = await fetchAnswerWithRetry(settings, item.question, item.options, undefined, undefined, 2);
    const upCheck = checkAnswerConsistency(up.answer, item.options);
    return upCheck.consistent ? { ...up, source: up.source } : { ...base, lowConfidence: true };
  } catch (err) {
    console.warn('[background] 批量升级强模型失败:', err instanceof Error ? err.message : err);
    return { ...base, lowConfidence: true };
  }
}

// ======================
// D3：offscreen OCR（content → background → offscreen 代理）
// ======================

const OFFSCREEN_URL = 'offscreen.html';
const OFFSCREEN_IDLE_MS = 90_000;
let offscreenIdleTimer: ReturnType<typeof setTimeout> | undefined;

interface OffscreenApi {
  createDocument(params: {
    url: string;
    reasons: string[];
    justification: string;
  }): Promise<void>;
  closeDocument(): Promise<void>;
}

/** chrome.offscreen 仅 Chrome MV3 提供；Firefox MV2 返回 null（content 回退页内 OCR） */
function getOffscreenApi(): OffscreenApi | null {
  const chromeApi = (globalThis as unknown as {
    chrome?: { offscreen?: OffscreenApi };
  }).chrome;
  return chromeApi?.offscreen ?? null;
}

async function ensureOffscreenDocument(): Promise<void> {
  const api = getOffscreenApi();
  if (!api) throw new Error('当前浏览器不支持 offscreen document');

  try {
    await api.createDocument({
      url: OFFSCREEN_URL,
      reasons: ['WORKERS'],
      justification: 'Tesseract OCR 识别（避免占用学习页面主线程）',
    });
  } catch {
    // 已存在（单实例限制）→ 复用
  }

  // 空闲自动关闭，释放 offscreen 名额
  if (offscreenIdleTimer) clearTimeout(offscreenIdleTimer);
  offscreenIdleTimer = setTimeout(() => {
    getOffscreenApi()
      ?.closeDocument()
      .catch(() => undefined);
    offscreenIdleTimer = undefined;
  }, OFFSCREEN_IDLE_MS);
}

async function handleOcrOffscreenRequest(
  message: Extract<ExtensionMessage, { type: 'OCR_OFFSCREEN_REQUEST' }>,
): Promise<RpcResult<{ text: string }>> {
  try {
    await ensureOffscreenDocument();
    // background 自身收不到自己发的消息；offscreen 监听并回传，content 忽略该类型
    const response = (await browser.runtime.sendMessage({
      type: 'OFFSCREEN_OCR',
      imageDataUrl: message.imageDataUrl,
    })) as { success?: boolean; result?: { text: string }; error?: string } | null;
    if (response?.success && response.result) {
      return { success: true, result: response.result };
    }
    return { success: false, error: response?.error ?? 'offscreen OCR 无响应' };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function handleSaveToBank(
  message: Extract<ExtensionMessage, { type: 'SAVE_TO_BANK' }>,
): Promise<RpcResult<true>> {
  try {
    await saveToBank(
      message.question,
      message.answer,
      message.explanation ?? '',
      '用户添加',
      message.feedback,
    );
    return { success: true, result: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function getEnabledStatus(): Promise<{ enabled: boolean }> {
  const data = (await browser.storage.sync.get('isEnabled')) as Record<string, unknown>;
  return { enabled: data.isEnabled !== false };
}

async function handleToggle(enabled: boolean): Promise<RpcResult<true>> {
  await browser.storage.sync.set({ isEnabled: enabled });
  // storage.onChanged 监听器负责广播
  return { success: true, result: true };
}

/** 广播开关状态到 popup 与所有标签页内容脚本 */
async function broadcastStatus(enabled: boolean): Promise<void> {
  notify({ type: 'STATUS_CHANGED', enabled });
  await broadcastToTabs({ type: 'STATUS_CHANGED', enabled });
}

// ======================
// F5：内容脚本运行时注册（平台 opt-in）
// ======================

const CONTENT_SCRIPT_ID = 'platform-content-script';

/** 依据 enabledPlatforms 同步动态注册的内容脚本（幂等） */
export async function syncContentScriptRegistration(): Promise<void> {
  const data = (await browser.storage.sync.get(ENABLED_PLATFORMS_KEY)) as Record<string, unknown>;
  const enabled = normalizeEnabledPlatforms(data[ENABLED_PLATFORMS_KEY]);
  const matches = enabledPlatformMatches(enabled);

  // 清掉旧注册（统一单 id 覆盖式重注册）
  try {
    await browser.scripting.unregisterContentScripts({ ids: [CONTENT_SCRIPT_ID] });
  } catch {
    // 尚未注册过，忽略
  }

  if (matches.length === 0) {
    console.log('[background] 所有平台均已禁用注入');
    return;
  }

  await browser.scripting.registerContentScripts([
    {
      id: CONTENT_SCRIPT_ID,
      matches,
      js: ['content-scripts/content.js'],
      css: ['content-scripts/content.css'],
      runAt: 'document_idle',
      // 学习平台题目常位于 iframe（雨课堂沉浸式/超星考试/学堂在线），必须全 frame 注入
      allFrames: true,
      // C3：persistAcrossSessions 仅 Chrome 支持；Firefox MV2 无此字段（传入会报错），
      // 且 Firefox 的运行时注册本就不跨重启——background 每次启动幂等重注册兜底
      ...(import.meta.env.FIREFOX ? {} : { persistAcrossSessions: true as const }),
    },
  ]);
  console.log(`[background] 内容脚本已注册到 ${enabled.length} 个平台`);
}

/** 一次性迁移旧版 storage.local 题库到 IndexedDB */
async function migrateLegacyBank(): Promise<void> {
  const flags = (await browser.storage.local.get(['bankMigrated', 'localQuestionBank'])) as Record<
    string,
    unknown
  >;
  if (flags.bankMigrated || !flags.localQuestionBank) return;

  const legacy = flags.localQuestionBank as Record<
    string,
    { answer?: string; explanation?: string; source?: string }
  >;
  let count = 0;
  for (const [question, entry] of Object.entries(legacy)) {
    if (!entry?.answer) continue;
    try {
      await saveToBank(question, entry.answer, entry.explanation ?? '', entry.source ?? '本地题库');
      count++;
    } catch {
      // 跳过无效条目
    }
  }
  await browser.storage.local.set({ bankMigrated: true });
  console.log(`[background] 已迁移 ${count} 条旧题库记录到 IndexedDB`);
}

export default defineBackground(() => {
  console.log('[background] 后台服务已启动');

  // 安装/更新时初始化
  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
      browser.runtime.openOptionsPage();
    }
    initializeSettings();
    migrateLegacyBank();
  });

  // SW 每次唤醒时确保默认设置存在（幂等）
  initializeSettings();

  // F5：启动时同步内容脚本注册（幂等，persistAcrossSessions 已持久化，此处兜底）
  void syncContentScriptRegistration().catch((err) => {
    console.error('[background] 内容脚本注册失败:', err);
  });

  // 开关状态变更 → 广播（popup 与内容脚本各自同步本地状态）
  browser.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'sync' && changes.isEnabled) {
      broadcastStatus(changes.isEnabled.newValue !== false);
    }
    // F5：平台开关变化 → 重新注册内容脚本
    if (namespace === 'sync' && changes[ENABLED_PLATFORMS_KEY]) {
      void syncContentScriptRegistration().catch((err) => {
        console.error('[background] 内容脚本重注册失败:', err);
      });
    }
  });

  // 全局快捷键：Alt+A 重新识别 / Alt+S 启用禁用（命令定义见 wxt.config.ts）
  browser.commands.onCommand.addListener((command) => {
    void handleCommand(command, {
      toggle: async () => {
        // 取反当前状态并写入 storage（onChanged 监听器负责广播到 popup 与页面）
        const settings = await getSettings();
        await handleToggle(!settings.isEnabled);
      },
      triggerRecognition: async () => {
        const tabs = await browser.tabs.query({ active: true, currentWindow: true });
        const tabId = tabs[0]?.id;
        if (tabId !== undefined) {
          await browser.tabs.sendMessage(tabId, { type: 'MANUAL_RECOGNITION' }).catch(() => undefined);
        }
      },
    }).catch((err) => {
      console.warn('[background] 快捷键命令执行失败:', err);
    });
  });

  // 消息路由（webextension-polyfill：直接返回 Promise 作为响应）
  browser.runtime.onMessage.addListener((raw: unknown, sender: { tab?: { id?: number } }) => {
    const message = raw as ExtensionMessage | null | undefined;
    switch (message?.type) {
      case 'GET_ANSWER':
        return handleGetAnswer(message, sender.tab?.id);
      case 'GET_ANSWER_BATCH':
        return handleGetAnswerBatch(message);
      case 'OCR_OFFSCREEN_REQUEST':
        return handleOcrOffscreenRequest(message);
      case 'SAVE_TO_BANK':
        return handleSaveToBank(message);
      case 'GET_STATUS':
        return getEnabledStatus();
      case 'TOGGLE_EXTENSION':
        return handleToggle(message.enabled);
      default:
        // 非本上下文处理的消息，交由其他监听器
        return undefined;
    }
  });
});
