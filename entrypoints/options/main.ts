import { getSettings, saveSettings } from '../../core/settings';
import { bankSize } from '../../core/question-bank';

const elements = {
  apiEnabledCheckbox: document.getElementById('api-enabled') as HTMLInputElement,
  apiTypeSelect: document.getElementById('api-type') as HTMLSelectElement,
  customApiSection: document.getElementById('custom-api-section') as HTMLElement,
  customEndpointInput: document.getElementById('custom-endpoint') as HTMLInputElement,
  customModelInput: document.getElementById('custom-model') as HTMLInputElement,
  apiKeyInput: document.getElementById('api-key') as HTMLInputElement,
  enableLocalDbCheckbox: document.getElementById('enable-local-db') as HTMLInputElement,
  visionEnabledCheckbox: document.getElementById('vision-enabled') as HTMLInputElement,
  visionModelInput: document.getElementById('vision-model') as HTMLInputElement,
  saveBtn: document.getElementById('save-btn') as HTMLButtonElement,
  statusEl: document.getElementById('status') as HTMLElement,
};

async function loadSettings(): Promise<void> {
  const settings = await getSettings();
  elements.apiEnabledCheckbox.checked = settings.useThirdPartyAPI;
  elements.apiTypeSelect.value = settings.apiType;
  elements.customEndpointInput.value = settings.customEndpoint;
  elements.customModelInput.value = settings.customModel;
  elements.apiKeyInput.value = settings.apiKey;
  elements.enableLocalDbCheckbox.checked = settings.enableLocalDB;
  elements.visionEnabledCheckbox.checked = settings.visionEnabled;
  elements.visionModelInput.value = settings.visionModel;
  elements.customApiSection.style.display = settings.apiType === 'custom' ? 'block' : 'none';

  // 顺带展示题库规模
  try {
    const size = await bankSize();
    if (size > 0) showStatus(`当前本地题库：${size} 条`, true, false);
  } catch {
    // IndexedDB 不可用时忽略
  }
}

async function save(): Promise<void> {
  const settings = {
    useThirdPartyAPI: elements.apiEnabledCheckbox.checked,
    apiType: elements.apiTypeSelect.value === 'custom' ? ('custom' as const) : ('qwen' as const),
    customEndpoint: elements.customEndpointInput.value.trim(),
    customModel: elements.customModelInput.value.trim(),
    apiKey: elements.apiKeyInput.value.trim(),
    enableLocalDB: elements.enableLocalDbCheckbox.checked,
    visionEnabled: elements.visionEnabledCheckbox.checked,
    visionModel: elements.visionModelInput.value.trim(),
  };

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

document.addEventListener('DOMContentLoaded', () => {
  elements.saveBtn.addEventListener('click', save);
  elements.apiTypeSelect.addEventListener('change', () => {
    elements.customApiSection.style.display =
      elements.apiTypeSelect.value === 'custom' ? 'block' : 'none';
  });
  loadSettings();
});
