# 更新日志 (Changelog)

本项目的所有重要变更将记录在此文件中。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.2.1] - 2026-09-11

### 控制与反馈机制（快捷键 / 状态反馈 / 使用提示）

#### 新增
- **全局快捷键**：`Alt+A` 重新识别当前题目、`Alt+S` 启用/禁用插件（可在 `chrome://extensions/shortcuts` 修改）。命令路由抽为纯函数（core/commands.ts）并配套单测。
- **页内 toast 状态提示**：
  - 开/关切换时页面内明确提示"题库助手已启用/已禁用"（无论来源是 popup 还是快捷键），无刷新生效；
  - 手动识别各阶段反馈：识别中 → 已获取解析 ✓ / 失败原因 / 未检测到题目 / 处理中重复触发提醒；
  - 错误类 toast 显示 3s，其余 1.5s（控制器 core/toast.ts 可注入渲染实现，含 fake-timers 单测）。
- **popup 阶段化进度条**：header 下方 3px 进度条，识别中流动动画 → 成功绿 / 失败红 / 未命中灰，自动消退。
- **使用边界提示**：options 页新增「使用提示」（仅提供答案与解析供学习参考，不自动填写/提交）与「数据说明」（所有数据仅存本机，不上传答题数据；唯一网络请求是向用户自配的模型服务商发送题目文本）；页面解析框注明"仅供学习参考，请遵守所在平台考试规则"。

#### 修复
- **MutationObserver 自触发循环**：本扩展注入的 toast/解析框节点现在会被排除，不再把自身 UI 更新当作页面变化而触发新一轮识别。

#### 测试
- 单元测试 60 → **70 个**（新增快捷键命令路由 4 项、toast 控制器 5 项、构建产物 commands 断言 1 项）。

## [1.2.0] - 2026-09-11

### 性能优化与功能闭环

#### 性能
- **OCR 图像预处理 161× 加速（实测）**：自适应阈值二值化从逐像素遍历 21×21 邻域（O(W×H×441)，512×512 实测 407ms）改为积分图实现（O(W×H)，实测 2.5ms）。算法抽为纯函数模块 [core/threshold.ts](core/threshold.ts)（灰度提取 / 积分图 / 自适应阈值 / 中值滤波），与旧版朴素实现对拍验证一致。
- **移除无效锐化步骤**：旧版对 0/255 二值图做 9 核卷积"锐化"，无实际效果，纯开销。
- 新增性能基准：`npm run bench`（core/threshold.bench.ts）。

#### 新增
- **同题答案缓存**：答案管线升级为 缓存 → 本地题库 → API，API 成功后写缓存（FIFO 驱逐 + 7 天 TTL，storage.local 持久化，跨 SW 重启存活）。重复题目零 API 开销。
- **「保存到题库」按钮**：页面解析框新增保存操作，打通 background 中此前闲置的 `SAVE_TO_BANK` 通道，有效答案沉淀到本地题库后下次直接命中、不再调 API。

#### 测试
- 单元测试 35 → **60 个**：新增图像算法对拍测试（含与朴素实现的逐像素一致性验证）、缓存 LRU/TTL 逻辑、LLM 供应商（mock fetch：DashScope/OpenAI 双格式、401 不重试、429 指数退避重试）。
- 新增**构建产物安全断言**（tests/build.test.ts）：防止注入范围、权限、CSP、WAR 的安全收窄在未来改动中意外回退。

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
