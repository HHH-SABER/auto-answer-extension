// ESLint 平面配置（C2）：构建产物与 WXT 生成目录不参与 lint
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['.output/**', '.wxt/**', 'node_modules/**', 'public/**'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // 未使用参数/变量：允许下划线前缀（vitest mock 签名等场景）
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // manifest 断言与测试解析处有意使用 any（Record<string, any>），不启用
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
);
