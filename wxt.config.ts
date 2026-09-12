import { defineConfig } from 'wxt';

/** 目标学习平台（与 entrypoints/content.ts 保持一致） */
export const LEARNING_PLATFORM_MATCHES = [
  '*://*.yuketang.cn/*',
  '*://*.yuketang.com/*',
  '*://*.rainclassroom.cn/*',
  '*://*.rainclassroom.com/*',
  '*://*.xuetangx.com/*',
  '*://*.zhihuishu.com/*',
  '*://*.icourse163.org/*',
  '*://*.chaoxing.com/*',
];

/** B1 可选供应商端点（Chrome MV3 走 optional_host_permissions 运行时授权） */
const OPTIONAL_HOST_PATTERNS = [
  'https://api.deepseek.com/*',
  'https://api.moonshot.cn/*',
  'https://open.bigmodel.cn/*',
  'https://openrouter.ai/*',
  'http://localhost/*',
  'http://127.0.0.1/*',
];

/** 预设供应商 API 域名 + 本地模型端点（Chrome MV3 扩展页/Service Worker CSP connect-src 同步放行） */
const PROVIDER_API_ORIGINS = [
  'https://dashscope.aliyuncs.com',
  'https://api.deepseek.com',
  'https://api.moonshot.cn',
  'https://open.bigmodel.cn',
  // 本地模型（Ollama 11434 / LM Studio 1234 / vLLM 8000 等任意端口）
  'http://localhost:*',
  'http://127.0.0.1:*',
];

/** D3：Tesseract worker/wasm 与语言包 CDN（offscreen document 拉取用） */
const TESSERACT_CSP_HOSTS = ['https://cdn.jsdelivr.net', 'https://tessdata.projectnaptha.com'];

export default defineConfig({
  // Firefox AMO 数据收集声明警告：个人工具不涉及，抑制
  suppressWarnings: { firefoxDataCollection: true },
  // manifest.version 取自 package.json
  manifest: ({ browser, manifestVersion }) => ({
    name: '智能题库助手',
    description: '自动识别题目，提供答案和解析（学习辅助工具）',
    host_permissions: ['https://dashscope.aliyuncs.com/*'],
    // C3 Firefox：MV2 无 optional_host_permissions，跨域 fetch 必须安装时授权；
    // storage.sync 需要固定扩展 ID（browser_specific_settings）
    ...(browser === 'firefox'
      ? {
          permissions: ['storage', 'activeTab', 'scripting', ...OPTIONAL_HOST_PATTERNS],
          browser_specific_settings: {
            gecko: {
              id: 'auto-answer@hhh-saber.dev',
              strict_min_version: '115.0',
              // 注：web-ext lint 会提示 MISSING_DATA_COLLECTION_PERMISSIONS（AMO 上架要求，
              // 字段需 Fx 140+，与 min_version 115 冲突）。个人工具不上架 AMO，接受此警告。
            },
          },
        }
      : {
          permissions: ['storage', 'activeTab', 'scripting'],
          // B1 供应商预设/自定义端点：运行时按需授权（不扩大安装时权限面）
          optional_host_permissions: OPTIONAL_HOST_PATTERNS,
        }),
    // F5：scripting 权限用于运行时注册/注销内容脚本（平台 opt-in）
    commands: {
      'trigger-recognition': {
        suggested_key: { default: 'Alt+A' },
        description: '重新识别当前题目',
      },
      'toggle-enabled': {
        suggested_key: { default: 'Alt+S' },
        description: '启用/禁用插件',
      },
    },
    // Firefox MV2 的 CSP 为字符串形态（WXT 转换），仅 Chrome MV3 用对象形态
    ...(manifestVersion === 3
      ? {
          content_security_policy: {
            extension_pages: `default-src 'self'; script-src 'self' ${TESSERACT_CSP_HOSTS[0]}; object-src 'self'; connect-src ${PROVIDER_API_ORIGINS.join(' ')} ${TESSERACT_CSP_HOSTS.join(' ')}; frame-src 'none'`,
          },
        }
      : {
          content_security_policy:
            "script-src 'self'; object-src 'self'; frame-src 'none'",
        }),
    web_accessible_resources: [
      {
        resources: ['libs/*'],
        matches: LEARNING_PLATFORM_MATCHES,
      },
    ],
    icons: {
      '16': '/icons/icon16.png',
      '48': '/icons/icon48.png',
      '128': '/icons/icon128.png',
    },
  }),
});
