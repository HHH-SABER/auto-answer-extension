import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // 统一测试默认语言：断言以产品主语言（中文）为基准，
    // 不随宿主 Node 的 navigator.language 漂移（CI Linux en-US / 本地 zh-CN）。
    // 需要英文的用例在用例内自行 setLocaleOverride('en')。
    setupFiles: ['./tests/setup-locale.ts'],
  },
});
