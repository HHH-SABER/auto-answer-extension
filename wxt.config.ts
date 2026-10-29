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
  // 视频控制目标站点（慕课网 / 网易云课堂 / B站学习区）
  '*://*.imooc.com/*',
  '*://*.study.163.com/*',
  '*://*.bilibili.com/*',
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
  // 本地 Agent WebSocket（offscreen 持有长连接）
  'ws://localhost:*',
  'ws://127.0.0.1:*',
];

/** D3：Tesseract 语言包 CDN（仅 connect-src 数据拉取；worker/wasm core 已本地打包到 libs/tesseract/） */
const TESSDATA_CSP_HOST = 'https://tessdata.projectnaptha.com';

export default defineConfig({
  // Firefox AMO 数据收集声明警告：个人工具不涉及，抑制
  suppressWarnings: { firefoxDataCollection: true },
  hooks: {
    // 夸克等国产 Chromium 内核不支持嵌入式 options 弹窗（点击设置无反应）：
    // WXT 自动生成的 options_ui 优先于 manifest 返回值，需在生成后强制改为独立标签
    'build:manifestGenerated': (_wxt, manifest) => {
      if (manifest.options_ui) manifest.options_ui.open_in_tab = true;
    },
  },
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
          // offscreen：Tesseract OCR 与本地 Agent WebSocket 长连接（MV3 必需）
          permissions: ['storage', 'activeTab', 'scripting', 'offscreen'],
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
    // MV3：script-src 禁止任何远程主机（远程托管代码政策），wasm 编译需 'wasm-unsafe-eval'；
    // style-src 显式放行内联样式：部分国产 Chromium 内核（夸克等）严格套用 default-src，
    // 不显式声明会拦截面板/toast/选项高亮的内联样式（报 CSP 违规）。
    // Tesseract worker/core 已本地化，语言包走 connect-src 数据拉取
    ...(manifestVersion === 3
      ? {
          content_security_policy: {
            extension_pages: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; object-src 'self'; connect-src ${PROVIDER_API_ORIGINS.join(' ')} ${TESSDATA_CSP_HOST}; frame-src 'none'`,
          },
        }
      : {
          content_security_policy:
            "script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'self'; frame-src 'none'",
        }),
    // 扩展设置页：独立标签打开（hook 中统一设置，见 build:manifestGenerated）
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
