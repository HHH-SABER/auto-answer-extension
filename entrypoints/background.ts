import { browser } from 'wxt/browser';
import type { AnswerResult, ExtensionMessage, RpcResult } from '../core/types';
import { getSettings, initializeSettings } from '../core/settings';
import { saveToBank, findInBank } from '../core/question-bank';
import { fetchAnswerWithRetry, fetchAnswerWithStream } from '../core/providers';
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

  // 3. LLM API（imageDataUrl 存在时走视觉链路）
  if (!settings.useThirdPartyAPI) throw new Error('未启用第三方API解析，请在设置中开启');
  if (!settings.apiKey) throw new Error('API密钥未配置，请在设置中填写');

  // E1：流式生成，增量定向推送到发起请求的标签页
  const result = await fetchAnswerWithStream(settings, question, options, imageDataUrl, (partial) => {
    if (senderTabId === undefined) return;
    void browser.tabs
      .sendMessage(senderTabId, { type: 'STREAM_DELTA', partial })
      .catch(() => undefined); // 页面关闭等场景静默
  });

  const answerResult: AnswerResult = {
    answer: result.answer,
    explanation: result.explanation,
    source: result.source,
  };

  // A3 答案自校验：答案与选项不一致 → 标记低置信（UI 显示"仅供参考"，不静默丢弃）
  const check = checkAnswerConsistency(answerResult.answer, options);
  if (!check.consistent) {
    answerResult.lowConfidence = true;
    console.warn('[background] 答案一致性校验未通过:', check.reason);
  }

  // 写缓存失败不影响主流程
  answerCache.set(question, answerResult).catch((err) => {
    console.warn('[background] 写入答案缓存失败:', err);
  });
  return answerResult;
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
      persistAcrossSessions: true,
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
