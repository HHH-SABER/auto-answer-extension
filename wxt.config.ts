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
];

export default defineConfig({
  // manifest.version 取自 package.json
  manifest: {
    name: '智能题库助手',
    description: '自动识别题目，提供答案和解析（学习辅助工具）',
    host_permissions: ['https://dashscope.aliyuncs.com/*'],
    // B1 供应商预设/自定义端点：运行时按需授权（不扩大安装时权限面）
    optional_host_permissions: [
      'https://api.deepseek.com/*',
      'https://api.moonshot.cn/*',
      'https://openrouter.ai/*',
      'http://localhost/*',
      'http://127.0.0.1/*',
    ],
    // F5：scripting 权限用于运行时注册/注销内容脚本（平台 opt-in）
    permissions: ['storage', 'activeTab', 'scripting'],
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
    content_security_policy: {
      extension_pages:
        "default-src 'self'; script-src 'self'; object-src 'self'; connect-src https://dashscope.aliyuncs.com; frame-src 'none'",
    },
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
  },
});
