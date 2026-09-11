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
    permissions: ['storage', 'activeTab'],
    host_permissions: ['https://dashscope.aliyuncs.com/*'],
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
