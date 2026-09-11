# 更新日志 (Changelog)

本项目的所有重要变更将记录在此文件中。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.1.0] - 2026-09-11

### 架构重构（P1 工程化）

本次为一次不改变外部行为的工程化重构，目标是建立可持续演进的地基。

#### 新增
- **WXT + TypeScript 构建体系**：迁移至 [WXT](https://wxt.dev) 0.19 框架，引入 TypeScript 类型检查（`npm run compile`）、Vitest 单元测试（`npm test`）与生产构建（`npm run build`）。
- **core/ 核心模块层**（纯函数、无浏览器依赖、可单测）：
  - `text.ts` — 无损文本归一化、选项前缀提取/剥离、题库键归一化
  - `similarity.ts` — 文本相似度（滚动数组 Levenshtein，O(min(m,n)) 空间；修复了旧版词级相似度对中文归一化键恒为 0/1 的退化问题）
  - `answer-parse.ts` — 模型输出解析（严格 JSON → markdown 代码块 → JSON 片段 → 自由文本兜底）
  - `providers.ts` — LLM 供应商抽象（通义千问 / 任意 OpenAI 兼容端点），带指数退避重试
  - `settings.ts` — 设置读写（API 密钥迁移至 `storage.local`，不再随浏览器账号云同步）
  - `question-bank.ts` — 本地题库迁移至 IndexedDB（旧版 storage.local 单对象整体读写方式已废弃并自动迁移）
  - `messaging.ts` — 类型化消息总线（判别联合 + Promise 封装）
  - `detect.ts` / `ocr.ts` / `anti-copy.ts` — 题目检测、OCR 兜底、防复制覆盖
- **单元测试**：35 个测试用例覆盖文本清洗、相似度、答案解析（含"旧版有害映射不得改写正常中文"回归测试）。
- **options 页增强**：自定义 OpenAI 兼容端点/模型配置、题库规模展示。

#### 变更
- **单一答案管线**：答案解析统一收敛到 background（本地题库 → LLM API），删除 content 脚本侧的重复题库与匹配逻辑（约 -600 行重复代码）。
- **限流与并发锁持久化**：从 Service Worker 内存变量迁移至 `chrome.storage.session`，跨 SW 重启存活（修复旧版限流失效问题）。
- **消息协议类型化**：`ExtensionMessage` 判别联合，统一错误处理。
- **options/popup 样式**迁移至 `entrypoints/*/style.css`，图标与第三方库迁移至 `public/`。

#### 移除
- 旧版根目录源文件（`background.js`、`content.js`、`popup.*`、`options.*`、`manifest.json` 等），全部由 `entrypoints/` + `core/` + `wxt.config.ts` 取代。

## [1.0.1] - 2026-09-11

### 正确性与安全热修（P0）

#### 修复
- **答案高亮与真实答案无关**（严重）：旧版 `highlightAnswerAndSelect` 恒高亮第一个选项。现按选项字母/内容与答案匹配，未命中时不高亮。
- **API 限流重试死锁**（严重）：重试路径递归调用自身时被自身锁拒绝，永远失败。改为循环 + 递增延迟重试，锁在 `finally` 中释放。
- **OCR 纠错映射表破坏正确文本**（严重）：约 200 条字符级映射（如 `'在'→'再'`、`'天'→'夫'`、`'一'→'二'` 且 `'二'→'一'`）无法区分 OCR 错字与正常文字，会将正确题目改写为错误内容后发给 API。已全部移除，仅保留无损归一化（控制字符/零宽字符/私有区字符清除、空白归一、全角转半角、去 HTML 标签）。
- **伪答案规则**：删除"最长选项""肯定关键词"两条内置猜测规则——它们会输出确定性错误的答案，比"未找到答案"危害更大。
- **popup 初始化竞态**：不再用 100ms 定时器猜测开关状态已加载，改为状态回调完成后才触发首次识别。
- **解析框重复注入**：注入前移除紧邻的旧解析容器。

#### 安全
- **XSS 修复**：content 解析框与 popup 答案区共 3 处 `innerHTML` 拼接（API 返回内容直接进 HTML）改为 DOM API + `textContent`。
- **注入面收窄**：content script 从 `*://*/*`（所有网站）收窄至 7 个目标学习平台域名；`web_accessible_resources` 移除 `popup.js` 并按域名限定；CSP `connect-src` 移除 `https://*.aliyuncs.com` 通配；移除未使用的 `scripting` 权限。
- **隐私**：关闭默认调试日志（含 API 响应全量打印），`DEBUG_MODE` 默认 false。

#### 体验
- 手动识别增加目标站点前置校验；popup 在不支持的页面上给出明确提示。

## [1.0.0] - 初始版本

- Chrome MV3 扩展：题目 DOM 检测（选择器 + 启发式）、本地题库、通义千问 API、Tesseract.js OCR 兜底、防复制覆盖。
