import { browser } from 'wxt/browser';
import { getSettings, saveSettings } from '../../core/settings';
import { bankSize } from '../../core/question-bank';
import { PROVIDER_PRESETS, providerSupportsVision } from '../../core/presets';
import { detectModelMultimodal, formatCapabilityLine } from '../../core/model-capabilities';
import { getVisionStatus } from '../../core/chains';
import { applyI18n, t, type MessageKey } from '../../core/i18n';
import { send } from '../../core/messaging';
import { PLATFORMS, ENABLED_PLATFORMS_KEY, normalizeEnabledPlatforms } from '../../core/platforms';
import type { ProviderId, Settings } from '../../core/types';

const PROVIDER_IDS: ProviderId[] = ['qwen', 'deepseek', 'moonshot', 'glm', 'custom'];
/** 独立视觉供应商可选项（deepseek 无视觉模型，不在列） */
const VISION_PROVIDER_IDS: ProviderId[] = ['qwen', 'moonshot', 'glm', 'custom'];
const AGENT_MODES: Settings['agentMode'][] = ['off', 'fallback', 'preferred', 'only'];

const elements = {
  apiEnabledCheckbox: document.getElementById('api-enabled') as HTMLInputElement,
  providerIdSelect: document.getElementById('provider-id') as HTMLSelectElement,
  customApiSection: document.getElementById('custom-api-section') as HTMLElement,
  customBaseUrlInput: document.getElementById('custom-base-url') as HTMLInputElement,
  modelNameInput: document.getElementById('model-name') as HTMLInputElement,
  modelStatusEl: document.getElementById('model-status') as HTMLElement,
  apiKeyInput: document.getElementById('api-key') as HTMLInputElement,
  apiKeyHint: document.getElementById('api-key-hint') as HTMLElement,
  extVersion: document.getElementById('ext-version') as HTMLElement,
  enableLocalDbCheckbox: document.getElementById('enable-local-db') as HTMLInputElement,
  tieredModelCheckbox: document.getElementById('tiered-model-enabled') as HTMLInputElement,
  visionEnabledCheckbox: document.getElementById('vision-enabled') as HTMLInputElement,
  visionIndependentCheckbox: document.getElementById('vision-independent') as HTMLInputElement,
  visionIndependentSection: document.getElementById('vision-independent-section') as HTMLElement,
  visionProviderIdSelect: document.getElementById('vision-provider-id') as HTMLSelectElement,
  visionCustomSection: document.getElementById('vision-custom-section') as HTMLElement,
  visionCustomBaseUrlInput: document.getElementById('vision-custom-base-url') as HTMLInputElement,
  visionApiKeyInput: document.getElementById('vision-api-key') as HTMLInputElement,
  visionModelInput: document.getElementById('vision-model') as HTMLInputElement,
  visionModelStatusEl: document.getElementById('vision-model-status') as HTMLElement,
  visionStatusEl: document.getElementById('vision-status') as HTMLElement,
  localParseEnabledCheckbox: document.getElementById('local-parse-enabled') as HTMLInputElement,
  localParseSection: document.getElementById('local-parse-section') as HTMLElement,
  localParseBaseUrlInput: document.getElementById('local-parse-base-url') as HTMLInputElement,
  localParseModelInput: document.getElementById('local-parse-model') as HTMLInputElement,
  localParseTestBtn: document.getElementById('test-local-parse-btn') as HTMLButtonElement,
  localParseTestResult: document.getElementById('local-parse-test-result') as HTMLElement,
  localVisionEnabledCheckbox: document.getElementById('local-vision-enabled') as HTMLInputElement,
  localVisionSection: document.getElementById('local-vision-section') as HTMLElement,
  localVisionBaseUrlInput: document.getElementById('local-vision-base-url') as HTMLInputElement,
  localVisionModelInput: document.getElementById('local-vision-model') as HTMLInputElement,
  localVisionTestBtn: document.getElementById('test-local-vision-btn') as HTMLButtonElement,
  localVisionTestResult: document.getElementById('local-vision-test-result') as HTMLElement,
  agentEnabledCheckbox: document.getElementById('agent-enabled') as HTMLInputElement,
  agentSection: document.getElementById('agent-section') as HTMLElement,
  agentModeSelect: document.getElementById('agent-mode') as HTMLSelectElement,
  agentTransportSelect: document.getElementById('agent-transport') as HTMLSelectElement,
  agentEndpointInput: document.getElementById('agent-endpoint') as HTMLInputElement,
  agentTokenInput: document.getElementById('agent-token') as HTMLInputElement,
  agentTestBtn: document.getElementById('test-agent-btn') as HTMLButtonElement,
  agentTestResult: document.getElementById('agent-test-result') as HTMLElement,
  videoControlEnabledCheckbox: document.getElementById('video-control-enabled') as HTMLInputElement,
  videoSection: document.getElementById('video-section') as HTMLElement,
  videoDefaultRateSelect: document.getElementById('video-default-rate') as HTMLSelectElement,
  videoAutoNextCheckbox: document.getElementById('video-auto-next') as HTMLInputElement,
  videoKeepPlayingCheckbox: document.getElementById('video-keep-playing') as HTMLInputElement,
  videoResumeCheckbox: document.getElementById('video-resume') as HTMLInputElement,
  videoShowOverlayCheckbox: document.getElementById('video-show-overlay') as HTMLInputElement,
  saveBtn: document.getElementById('save-btn') as HTMLButtonElement,
  statusEl: document.getElementById('status') as HTMLElement,
};

/** 端点归一化：缺协议头时自动补 http://（如 127.0.0.1:11434 → http://127.0.0.1:11434）；显式 scheme（含 ws://）不动 */
function withHttpScheme(input: string): string {
  if (!input || /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(input)) return input;
  return `http://${input}`;
}

/** 从表单收集当前设置（不落盘；用于状态指示与授权） */
function formSettings(): Settings {
  return {
    useThirdPartyAPI: elements.apiEnabledCheckbox.checked,
    providerId: PROVIDER_IDS.includes(elements.providerIdSelect.value as ProviderId)
      ? (elements.providerIdSelect.value as ProviderId)
      : 'qwen',
    baseUrl: withHttpScheme(elements.customBaseUrlInput.value.trim()),
    modelName: elements.modelNameInput.value.trim(),
    apiKey: elements.apiKeyInput.value.trim(),
    visionEnabled: elements.visionEnabledCheckbox.checked,
    visionModel: elements.visionModelInput.value.trim(),
    visionIndependent: elements.visionIndependentCheckbox.checked,
    visionProviderId: VISION_PROVIDER_IDS.includes(elements.visionProviderIdSelect.value as ProviderId)
      ? (elements.visionProviderIdSelect.value as ProviderId)
      : 'glm',
    visionCustomBaseUrl: withHttpScheme(elements.visionCustomBaseUrlInput.value.trim()),
    visionApiKey: elements.visionApiKeyInput.value.trim(),
    localParseEnabled: elements.localParseEnabledCheckbox.checked,
    localParseBaseUrl: withHttpScheme(elements.localParseBaseUrlInput.value.trim()),
    localParseModel: elements.localParseModelInput.value.trim(),
    localVisionEnabled: elements.localVisionEnabledCheckbox.checked,
    localVisionBaseUrl: withHttpScheme(elements.localVisionBaseUrlInput.value.trim()),
    localVisionModel: elements.localVisionModelInput.value.trim(),
    tieredModel: elements.tieredModelCheckbox.checked,
    enableLocalDB: elements.enableLocalDbCheckbox.checked,
    isEnabled: true,
    maxRetries: 3,
    agentEnabled: elements.agentEnabledCheckbox.checked,
    agentMode: AGENT_MODES.includes(elements.agentModeSelect.value as Settings['agentMode'])
      ? (elements.agentModeSelect.value as Settings['agentMode'])
      : 'fallback',
    agentTransport: elements.agentTransportSelect.value === 'ws' ? 'ws' : 'http-sse',
    agentEndpoint: withHttpScheme(elements.agentEndpointInput.value.trim()),
    agentToken: elements.agentTokenInput.value.trim(),
    agentTimeoutMs: 60_000,
    agentHealthCheckSec: 60,
    videoControlEnabled: elements.videoControlEnabledCheckbox.checked,
    videoDefaultRate: Number(elements.videoDefaultRateSelect.value) || 1,
    videoRateStep: 0.25,
    videoAutoNext: elements.videoAutoNextCheckbox.checked,
    videoKeepPlaying: elements.videoKeepPlayingCheckbox.checked,
    videoResumeAcrossPages: elements.videoResumeCheckbox.checked,
    videoShowOverlay: elements.videoShowOverlayCheckbox.checked,
  };
}

/** 视觉接入状态指示（提示语见 core/chains.ts getVisionStatus，测试精确断言） */
function updateVisionStatus(): void {
  const status = getVisionStatus(formSettings());
  elements.visionStatusEl.textContent = status.text;
  elements.visionStatusEl.className = `vision-status ${status.level}`;
}

/**
 * 模型多模态实时判定（替代供应商选项的静态备注）。
 * - 解析模型：留空时按供应商预设默认判定；多模态命中但供应商无独立视觉端点时提示接入方式
 * - 视觉模型：判定为纯文本时强提示（配置错误，图片题将失败）
 */
function updateModelCapabilityStatuses(): void {
  const s = formSettings();

  // ---- 解析模型 ----
  let pText: string;
  let pLevel: 'ok' | 'warn';
  const parsingName = elements.modelNameInput.value.trim();
  if (parsingName) {
    const line = formatCapabilityLine(parsingName);
    pText = line.text;
    pLevel = line.level;
    // 命中多模态但该供应商预设无视觉端点（如 DeepSeek）→ 提示图片题链路
    const cap = detectModelMultimodal(parsingName);
    if (cap.multimodal === true && !providerSupportsVision(s.providerId)) {
      pText += t('options.vision.hint');
    }
  } else if (s.providerId === 'custom') {
    pText = t('options.model.customRequired');
    pLevel = 'warn';
  } else {
    const fallback = PROVIDER_PRESETS[s.providerId].model;
    const line = formatCapabilityLine(fallback);
    pText = t('options.model.useDefault', line.text);
    pLevel = line.level;
  }
  elements.modelStatusEl.textContent = pText;
  elements.modelStatusEl.className = `model-status ${pLevel}`;

  // ---- 视觉模型 ----
  let vText: string;
  let vLevel: 'ok' | 'warn';
  const visionName = elements.visionModelInput.value.trim();
  if (visionName) {
    const line = formatCapabilityLine(visionName, true);
    vText = line.text;
    vLevel = line.level;
  } else if (s.visionIndependent && s.visionProviderId === 'custom') {
    vText = t('options.vision.customRequired');
    vLevel = 'warn';
  } else if (s.visionIndependent) {
    const fallback = PROVIDER_PRESETS[s.visionProviderId].visionModel;
    if (!fallback) {
      vText = t('options.vision.noPresets');
      vLevel = 'warn';
    } else {
      const line = formatCapabilityLine(fallback, true);
      vText = t('options.model.useDefault', line.text);
      vLevel = line.level;
    }
  } else if (s.providerId === 'custom') {
    vText = t('options.vision.followCustomRequired');
    vLevel = 'warn';
  } else {
    const fallback = PROVIDER_PRESETS[s.providerId].visionModel;
    if (!fallback) {
      vText = t('options.vision.noPresetsFallback');
      vLevel = 'warn';
    } else {
      const line = formatCapabilityLine(fallback, true);
      vText = t('options.model.useDefault', line.text);
      vLevel = line.level;
    }
  }
  elements.visionModelStatusEl.textContent = vText;
  elements.visionModelStatusEl.className = `model-status ${vLevel}`;
}

/** 分区显隐联动 */
function updateSectionVisibility(): void {
  elements.customApiSection.style.display = elements.providerIdSelect.value === 'custom' ? 'block' : 'none';
  elements.visionIndependentSection.style.display = elements.visionIndependentCheckbox.checked ? 'block' : 'none';
  elements.visionCustomSection.style.display = elements.visionProviderIdSelect.value === 'custom' ? 'block' : 'none';
  elements.localParseSection.style.display = elements.localParseEnabledCheckbox.checked ? 'block' : 'none';
  elements.localVisionSection.style.display = elements.localVisionEnabledCheckbox.checked ? 'block' : 'none';
  elements.agentSection.style.display = elements.agentEnabledCheckbox.checked ? 'block' : 'none';
  elements.videoSection.style.display = elements.videoControlEnabledCheckbox.checked ? 'block' : 'none';
}

/** 密钥获取提示随解析供应商切换（文案见 i18n options.keyHint.*） */
function updateKeyHint(): void {
  const providerId = PROVIDER_IDS.includes(elements.providerIdSelect.value as ProviderId)
    ? (elements.providerIdSelect.value as ProviderId)
    : 'qwen';
  elements.apiKeyHint.innerHTML = t(`options.keyHint.${providerId}` as MessageKey);
}

async function loadSettings(): Promise<void> {
  const settings = await getSettings();
  elements.apiEnabledCheckbox.checked = settings.useThirdPartyAPI;
  elements.providerIdSelect.value = settings.providerId;
  elements.customBaseUrlInput.value = settings.baseUrl;
  elements.modelNameInput.value = settings.modelName;
  elements.apiKeyInput.value = settings.apiKey;
  elements.enableLocalDbCheckbox.checked = settings.enableLocalDB;
  elements.tieredModelCheckbox.checked = settings.tieredModel;
  elements.visionEnabledCheckbox.checked = settings.visionEnabled;
  elements.visionIndependentCheckbox.checked = settings.visionIndependent;
  elements.visionProviderIdSelect.value = settings.visionProviderId;
  elements.visionCustomBaseUrlInput.value = settings.visionCustomBaseUrl;
  elements.visionApiKeyInput.value = settings.visionApiKey;
  elements.visionModelInput.value = settings.visionModel;
  elements.localParseEnabledCheckbox.checked = settings.localParseEnabled;
  elements.localParseBaseUrlInput.value = settings.localParseBaseUrl;
  elements.localParseModelInput.value = settings.localParseModel;
  elements.localVisionEnabledCheckbox.checked = settings.localVisionEnabled;
  elements.localVisionBaseUrlInput.value = settings.localVisionBaseUrl;
  elements.localVisionModelInput.value = settings.localVisionModel;
  elements.agentEnabledCheckbox.checked = settings.agentEnabled;
  elements.agentModeSelect.value = settings.agentMode;
  elements.agentTransportSelect.value = settings.agentTransport;
  elements.agentEndpointInput.value = settings.agentEndpoint;
  elements.agentTokenInput.value = settings.agentToken;
  elements.videoControlEnabledCheckbox.checked = settings.videoControlEnabled;
  elements.videoDefaultRateSelect.value = String(settings.videoDefaultRate);
  elements.videoAutoNextCheckbox.checked = settings.videoAutoNext;
  elements.videoKeepPlayingCheckbox.checked = settings.videoKeepPlaying;
  elements.videoResumeCheckbox.checked = settings.videoResumeAcrossPages;
  elements.videoShowOverlayCheckbox.checked = settings.videoShowOverlay;
  updateSectionVisibility();
  updateVisionStatus();
  updateModelCapabilityStatuses();
  updateKeyHint();

  // 顺带展示题库规模
  try {
    const size = await bankSize();
    if (size > 0) showStatus(t('options.bankSize', size), true, false);
  } catch {
    // IndexedDB 不可用时忽略
  }
}

/**
 * B1：确保所选供应商域名的访问授权。
 * dashscope 在 host_permissions 中已授予；其余（含独立视觉与本地端点）走运行时请求。
 */
async function ensureProviderOrigin(settings: Settings): Promise<void> {
  const originPatterns = new Set<string>();

  if (settings.useThirdPartyAPI) {
    if (settings.providerId === 'custom') {
      if (settings.baseUrl) originPatterns.add(originPatternOf(settings.baseUrl));
    } else {
      const pattern = PROVIDER_PRESETS[settings.providerId].originPattern;
      if (pattern) originPatterns.add(pattern);
    }
    if (settings.visionIndependent) {
      if (settings.visionProviderId === 'custom') {
        if (settings.visionCustomBaseUrl) originPatterns.add(originPatternOf(settings.visionCustomBaseUrl));
      } else {
        const pattern = PROVIDER_PRESETS[settings.visionProviderId].originPattern;
        if (pattern) originPatterns.add(pattern);
      }
    }
  }
  if (settings.localParseEnabled && settings.localParseBaseUrl) {
    originPatterns.add(originPatternOf(settings.localParseBaseUrl));
  }
  if (settings.localVisionEnabled && settings.localVisionBaseUrl) {
    originPatterns.add(originPatternOf(settings.localVisionBaseUrl));
  }
  // 本地 Agent 端点：localhost/127.0.0.1 在 optional_host_permissions 内，仍需运行时授权
  if (settings.agentEnabled && settings.agentEndpoint) {
    originPatterns.add(originPatternOf(settings.agentEndpoint));
  }

  for (const pattern of originPatterns) {
    if (!pattern) continue;
    const granted = await browser.permissions.contains({ origins: [pattern] });
    if (granted) continue;
    const ok = await browser.permissions.request({ origins: [pattern] });
    if (!ok) {
      throw new Error(`未授予 ${pattern} 访问权限，解析将无法连接该供应商`);
    }
  }
}

/** URL → 域名授权模式（origin + 通配路径）；ws/wss 归一化为 http/https（权限不认 ws scheme） */
function originPatternOf(url: string): string {
  try {
    const parsed = new URL(url);
    const protocol = parsed.protocol === 'ws:' ? 'http:' : parsed.protocol === 'wss:' ? 'https:' : parsed.protocol;
    return `${protocol}//${parsed.host}/*`;
  } catch {
    throw new Error(`baseURL 格式不正确: ${url}`);
  }
}

async function save(): Promise<void> {
  const settings = formSettings();

  try {
    await ensureProviderOrigin(settings);
  } catch (err) {
    showStatus(t('options.authFailed', err instanceof Error ? err.message : String(err)), false);
    return;
  }

  // isEnabled/maxRetries 不在表单内（由 popup/快捷键/默认值管理），持久化时剔除，
  // 避免覆盖已有状态（否则每次保存都会强制重新启用扩展）
  const { isEnabled: _isEnabled, maxRetries: _maxRetries, ...persisted } = settings;
  await saveSettings(persisted);
  // 回写归一化后的端点（如自动补全的 http://），保持输入框与持久化值一致
  elements.customBaseUrlInput.value = settings.baseUrl;
  elements.visionCustomBaseUrlInput.value = settings.visionCustomBaseUrl;
  elements.localParseBaseUrlInput.value = settings.localParseBaseUrl;
  elements.localVisionBaseUrlInput.value = settings.localVisionBaseUrl;
  elements.agentEndpointInput.value = settings.agentEndpoint;
  updateVisionStatus();
  updateModelCapabilityStatuses();
  elements.saveBtn.classList.remove('is-dirty');
  showStatus(t('options.saved'), true);

  const apiConfigured =
    (settings.useThirdPartyAPI && settings.apiKey) ||
    (settings.localParseEnabled && settings.localParseBaseUrl && settings.localParseModel);
  if (!apiConfigured) {
    setTimeout(() => {
      showStatus(t('options.warning.noModel'), false);
    }, 1200);
  }
}

function showStatus(message: string, isSuccess: boolean, autoHide = true): void {
  elements.statusEl.textContent = message;
  elements.statusEl.className = `status ${isSuccess ? 'success' : 'error'}`;
  elements.statusEl.style.display = 'block';
  if (autoHide && isSuccess) {
    setTimeout(() => {
      elements.statusEl.style.display = 'none';
    }, 3000);
  }
}

// ======================
// 本地模型测试连接
// ======================

/** 测试本地 OpenAI 兼容端点连通性（GET /models），返回结果文案 */
async function testLocalEndpoint(
  baseUrl: string,
  resultEl: HTMLElement,
  btn: HTMLButtonElement,
): Promise<void> {
  const normalized = withHttpScheme(baseUrl);
  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    resultEl.textContent = '端点格式不正确（示例：http://127.0.0.1:11434/v1）';
    resultEl.className = 'test-result error';
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    resultEl.textContent = '端点必须以 http(s):// 开头';
    resultEl.className = 'test-result error';
    return;
  }

  btn.disabled = true;
  resultEl.textContent = '测试中…';
  resultEl.className = 'test-result';
  try {
    const pattern = url.origin + '/*';
    const granted =
      (await browser.permissions.contains({ origins: [pattern] })) ||
      (await browser.permissions.request({ origins: [pattern] }));
    if (!granted) {
      resultEl.textContent = '未授予本地端点访问权限';
      resultEl.className = 'test-result error';
      return;
    }
    const res = await fetch(normalized.replace(/\/+$/, '') + '/models');
    if (!res.ok) {
      resultEl.textContent = `连接失败（HTTP ${res.status}）`;
      resultEl.className = 'test-result error';
      return;
    }
    const data = (await res.json().catch(() => null)) as { data?: Array<{ id?: string }> } | null;
    const models = Array.isArray(data?.data)
      ? data!.data.map((m) => m?.id).filter((id): id is string => typeof id === 'string')
      : [];
    resultEl.textContent = models.length
      ? `连接成功，发现 ${models.length} 个模型`
      : '连接成功';
    resultEl.className = 'test-result ok';
  } catch (err) {
    resultEl.textContent = `连接失败：${err instanceof Error ? err.message : String(err)}`;
    resultEl.className = 'test-result error';
  } finally {
    btn.disabled = false;
  }
}

// ======================
// F5：平台注入管理
// ======================

/** 平台 id → 平台名 i18n 键（options 平台列表文案随用户语言） */
type PlatformNameKey =
  | 'platform.name.yuketang'
  | 'platform.name.rainclassroom'
  | 'platform.name.xuetangx'
  | 'platform.name.zhihuishu'
  | 'platform.name.icourse163'
  | 'platform.name.chaoxing'
  | 'platform.name.imooc'
  | 'platform.name.study163'
  | 'platform.name.bilibili';
function platformNameKey(id: string): PlatformNameKey {
  return `platform.name.${id}` as PlatformNameKey;
}

async function loadPlatforms(): Promise<void> {
  const list = document.getElementById('platform-list');
  if (!list) return; // 防御：宿主文档无平台列表（如多页面测试环境切换）时跳过
  const data = (await browser.storage.sync.get(ENABLED_PLATFORMS_KEY)) as Record<string, unknown>;
  const enabled = normalizeEnabledPlatforms(data[ENABLED_PLATFORMS_KEY]);
  const enabledSet = new Set(enabled);

  list.textContent = '';
  for (const platform of PLATFORMS) {
    const row = document.createElement('label');
    row.className = 'platform-row';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = enabledSet.has(platform.id);
    checkbox.addEventListener('change', async () => {
      const next = checkbox.checked
        ? [...new Set([...enabledSet, platform.id])]
        : enabled.filter((id) => id !== platform.id);
      await browser.storage.sync.set({ [ENABLED_PLATFORMS_KEY]: next });
      showStatus(
        next.includes(platform.id)
          ? t('options.platform.enabled', t(platformNameKey(platform.id)))
          : t('options.platform.disabled', t(platformNameKey(platform.id))),
        true,
      );
    });
    const text = document.createElement('span');
    text.textContent = t(platformNameKey(platform.id));
    row.append(checkbox, text);
    list.appendChild(row);
  }
}

// ======================
// 本地 Agent 测试连接
// ======================

/** 经 background 强制探测一次 Agent（与真实请求走同一条传输链路） */
async function testAgentConnection(): Promise<void> {
  const btn = elements.agentTestBtn;
  const resultEl = elements.agentTestResult;
  btn.disabled = true;
  resultEl.textContent = t('options.agent.testing');
  try {
    // 先用表单值临时落盘，确保 background 读到的是最新端点（未保存时也能测）
    await saveSettings({ agentEndpoint: elements.agentEndpointInput.value.trim(), agentToken: elements.agentTokenInput.value.trim() });
    const response = await send({ type: 'AGENT_PROBE' });
    if (response.success) {
      const version = response.result.version ? `v${response.result.version}` : 'Agent';
      resultEl.textContent = t('options.agent.testOk', version, String(response.result.latencyMs));
      resultEl.className = 'test-result success';
    } else {
      resultEl.textContent = t('options.agent.testFail', response.error);
      resultEl.className = 'test-result error';
    }
  } catch (err) {
    resultEl.textContent = t('options.agent.testFail', err instanceof Error ? err.message : String(err));
    resultEl.className = 'test-result error';
  } finally {
    btn.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  applyI18n(document);
  elements.saveBtn.addEventListener('click', save);

  // 版本徽章（取自 manifest，避免手写漂移）
  elements.extVersion.textContent = `v${browser.runtime.getManifest().version}`;

  // 未保存标记：任意配置字段变更 → 保存按钮出现小圆点（平台开关即时生效，不计入）
  const markDirty = (e: Event) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('#platform-list')) return;
    elements.saveBtn.classList.add('is-dirty');
  };
  document.querySelector('.container')?.addEventListener('input', markDirty);
  document.querySelector('.container')?.addEventListener('change', markDirty);

  const refreshUi = () => {
    updateSectionVisibility();
    updateVisionStatus();
    updateModelCapabilityStatuses();
    updateKeyHint();
  };
  elements.providerIdSelect.addEventListener('change', refreshUi);
  elements.visionIndependentCheckbox.addEventListener('change', refreshUi);
  elements.visionProviderIdSelect.addEventListener('change', refreshUi);
  elements.localParseEnabledCheckbox.addEventListener('change', refreshUi);
  elements.localVisionEnabledCheckbox.addEventListener('change', refreshUi);
  // 模型能力/视觉接入状态随配置字段输入实时刷新（输入模型名即判定多模态支持）
  elements.modelNameInput.addEventListener('input', updateModelCapabilityStatuses);
  elements.visionModelInput.addEventListener('input', () => {
    updateVisionStatus();
    updateModelCapabilityStatuses();
  });
  elements.visionApiKeyInput.addEventListener('input', updateVisionStatus);
  elements.visionCustomBaseUrlInput.addEventListener('input', updateVisionStatus);
  elements.localVisionBaseUrlInput.addEventListener('input', updateVisionStatus);
  elements.localVisionModelInput.addEventListener('input', updateVisionStatus);

  elements.localParseTestBtn.addEventListener('click', () =>
    void testLocalEndpoint(elements.localParseBaseUrlInput.value.trim(), elements.localParseTestResult, elements.localParseTestBtn),
  );
  elements.localVisionTestBtn.addEventListener('click', () =>
    void testLocalEndpoint(elements.localVisionBaseUrlInput.value.trim(), elements.localVisionTestResult, elements.localVisionTestBtn),
  );
  elements.agentEnabledCheckbox.addEventListener('change', refreshUi);
  elements.videoControlEnabledCheckbox.addEventListener('change', refreshUi);
  elements.agentTestBtn.addEventListener('click', () => void testAgentConnection());

  loadSettings();
  loadPlatforms();
});
