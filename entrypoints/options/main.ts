import { browser } from 'wxt/browser';
import { getSettings, saveSettings } from '../../core/settings';
import { bankSize } from '../../core/question-bank';
import { PROVIDER_PRESETS } from '../../core/providers';
import { PLATFORMS, ENABLED_PLATFORMS_KEY, normalizeEnabledPlatforms } from '../../core/platforms';
import type { ProviderId } from '../../core/types';

const PROVIDER_IDS: ProviderId[] = ['qwen', 'deepseek', 'moonshot', 'custom'];

const elements = {
  apiEnabledCheckbox: document.getElementById('api-enabled') as HTMLInputElement,
  providerIdSelect: document.getElementById('provider-id') as HTMLSelectElement,
  customApiSection: document.getElementById('custom-api-section') as HTMLElement,
  customBaseUrlInput: document.getElementById('custom-base-url') as HTMLInputElement,
  modelNameInput: document.getElementById('model-name') as HTMLInputElement,
  apiKeyInput: document.getElementById('api-key') as HTMLInputElement,
  enableLocalDbCheckbox: document.getElementById('enable-local-db') as HTMLInputElement,
  visionEnabledCheckbox: document.getElementById('vision-enabled') as HTMLInputElement,
  visionModelInput: document.getElementById('vision-model') as HTMLInputElement,
  tieredModelCheckbox: document.getElementById('tiered-model-enabled') as HTMLInputElement,
  saveBtn: document.getElementById('save-btn') as HTMLButtonElement,
  statusEl: document.getElementById('status') as HTMLElement,
};

async function loadSettings(): Promise<void> {
  const settings = await getSettings();
  elements.apiEnabledCheckbox.checked = settings.useThirdPartyAPI;
  elements.providerIdSelect.value = settings.providerId;
  elements.customBaseUrlInput.value = settings.baseUrl;
  elements.modelNameInput.value = settings.modelName;
  elements.apiKeyInput.value = settings.apiKey;
  elements.enableLocalDbCheckbox.checked = settings.enableLocalDB;
  elements.visionEnabledCheckbox.checked = settings.visionEnabled;
  elements.visionModelInput.value = settings.visionModel;
  elements.tieredModelCheckbox.checked = settings.tieredModel;
  elements.customApiSection.style.display = settings.providerId === 'custom' ? 'block' : 'none';

  // 顺带展示题库规模
  try {
    const size = await bankSize();
    if (size > 0) showStatus(`当前本地题库：${size} 条`, true, false);
  } catch {
    // IndexedDB 不可用时忽略
  }
}

/**
 * B1：确保所选供应商域名的访问授权。
 * dashscope 在 host_permissions 中已授予；其余走 optional_host_permissions 运行时请求。
 */
async function ensureProviderOrigin(settings: { providerId: ProviderId; baseUrl: string }): Promise<void> {
  let originPattern: string | null;
  if (settings.providerId === 'custom') {
    if (!settings.baseUrl) return;
    try {
      originPattern = new URL(settings.baseUrl).origin + '/*';
    } catch {
      throw new Error('自定义 baseURL 格式不正确');
    }
  } else {
    originPattern = PROVIDER_PRESETS[settings.providerId].originPattern;
  }
  if (!originPattern) return;

  const granted = await browser.permissions.contains({ origins: [originPattern] });
  if (granted) return;
  const ok = await browser.permissions.request({ origins: [originPattern] });
  if (!ok) {
    throw new Error(`未授予 ${originPattern} 访问权限，解析将无法连接该供应商`);
  }
}

async function save(): Promise<void> {
  const settings = {
    useThirdPartyAPI: elements.apiEnabledCheckbox.checked,
    providerId: (PROVIDER_IDS.includes(elements.providerIdSelect.value as ProviderId)
      ? elements.providerIdSelect.value
      : 'qwen') as ProviderId,
    baseUrl: elements.customBaseUrlInput.value.trim(),
    modelName: elements.modelNameInput.value.trim(),
    apiKey: elements.apiKeyInput.value.trim(),
    enableLocalDB: elements.enableLocalDbCheckbox.checked,
    visionEnabled: elements.visionEnabledCheckbox.checked,
    visionModel: elements.visionModelInput.value.trim(),
    tieredModel: elements.tieredModelCheckbox.checked,
  };

  try {
    if (settings.useThirdPartyAPI) {
      await ensureProviderOrigin(settings);
    }
  } catch (err) {
    showStatus(`授权未完成: ${err instanceof Error ? err.message : String(err)}`, false);
    return;
  }

  await saveSettings(settings);
  showStatus('设置已保存', true);

  if (settings.useThirdPartyAPI && !settings.apiKey) {
    setTimeout(() => {
      showStatus('警告: 启用了API但未提供密钥，API功能将无法使用', false);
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
// F5：平台注入管理
// ======================

async function loadPlatforms(): Promise<void> {
  const data = (await browser.storage.sync.get(ENABLED_PLATFORMS_KEY)) as Record<string, unknown>;
  const enabled = normalizeEnabledPlatforms(data[ENABLED_PLATFORMS_KEY]);
  const enabledSet = new Set(enabled);

  const list = document.getElementById('platform-list')!;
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
          ? `${platform.label} 已启用注入`
          : `${platform.label} 已停用注入`,
        true,
      );
    });
    const text = document.createElement('span');
    text.textContent = platform.label;
    row.append(checkbox, text);
    list.appendChild(row);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  elements.saveBtn.addEventListener('click', save);
  elements.providerIdSelect.addEventListener('change', () => {
    elements.customApiSection.style.display =
      elements.providerIdSelect.value === 'custom' ? 'block' : 'none';
  });
  loadSettings();
  loadPlatforms();
});
