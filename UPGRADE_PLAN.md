# 项目升级方案（UPGRADE PLAN）

> 基于 v1.2.0 现状 + GitHub 同类开源项目研究制定。
> 研究日期：2026-09-11 · 项目：智能题库助手（Chrome MV3 · WXT + TypeScript）

---

## 一、同类开源项目研究

### 1.1 研究对象总览

| 项目 | Stars | 技术栈 | 相关性 | 核心借鉴点 |
|---|---|---|---|---|
| [immersive-translate](https://github.com/immersive-translate/immersive-translate) | 18.8k | 自研 + userscript 双形态 | 架构/性能 | 段落批量合并请求、双语对照模式、跨浏览器分发 |
| [nanobrowser](https://github.com/nanobrowser/nanobrowser) | 13.8k | TypeScript + MV3 | 架构 | 多 Agent 分层（Planner/Navigator/Validator）、结构化输出校验 |
| [read-frog](https://github.com/mengxi-ream/read-frog) | 9.6k | **WXT + React + TS** | **最高** | 20+ 供应商统一接入、批量请求省 70% 成本、间隔重复学习闭环 |
| [wxt-dev/wxt](https://github.com/wxt-dev/wxt) | 10.5k | 框架本体 | 工具链 | 最新 v0.21.4（我们停留在 0.19.29） |
| [QwenLM/Qwen-Agent](https://github.com/QwenLM/Qwen-Agent) | 17.1k | Python + 浏览器扩展 | 生态 | Function Calling、RAG、官方多模态用法 |
| [Max-Eee/NeoPass](https://github.com/Max-Eee/NeoPass) | 24.5k | JavaScript | 功能定位 | 考试平台适配广度（仅参考，**不采纳绕过思路**） |
| [ttop32/MouseTooltipTranslator](https://github.com/ttop32/MouseTooltipTranslator) | 1.3k | Vue + MV3 | 功能 | 悬停触发式 OCR + 流式展示 |
| [thiagotigaz/ocr-it](https://github.com/thiagotigaz/ocr-it) | 385 | JS + MV3 | **最高（OCR）** | 离线 OCR 打包、**权限按需授权（opt-in）**、公开 OCR 基准 |
| [Fanfulla/OCR-buddy](https://github.com/Fanfulla/OCR-buddy) | 51 | TS + ONNX Runtime Web | **最高（OCR）** | PP-OCRv5 本地推理（WebGPU）、公式/表格识别、零数据外传 |

> 说明：中文网课刷题类开源项目极少（多为闭源或已下架），该领域开源参考稀缺——
> 这反而说明"学习辅助"定位 + 合规设计是差异化机会。

### 1.2 关键实践深度分析

**read-frog（最重要的对标，技术栈与我们完全一致）**
- **供应商层**：通过 Vercel AI SDK 统一 20+ 供应商（OpenAI/DeepSeek/Claude/Gemini/Groq/Mistral/Ollama…），每个供应商独立配置端点/密钥/模型，另有免费兜底（Google/Microsoft/DeepLX）。
- **成本控制**：批量请求合并多段内容到单次调用（官方称省 70% API 成本），指数退避重试，批量失败自动降级为单条请求。
- **学习闭环**：保存生词/笔记 → 闪卡 → 间隔重复（Again/Hard/Good/Easy 评分调度）。这正是我们「保存到题库」可以长成的方向。
- **交互范式**：划词智能工具栏（流式输出 + viewport 自适应定位）、双语对照/仅译文两种模式。
- **工程化**：多语言 README、DeepWiki 项目结构文档、Discord 社区、双许可（GPLv3 + 商业）。

**nanobrowser（Agent 架构参考）**
- Planner → Navigator → Validator 三角色分层，各自独立系统提示词与工具集；
- 输出用 Zod schema 严格校验，模型输出不可信是默认假设；
- 我们可借鉴其"Validator"思想：对低置信答案做二次校验，而不是盲目展示。

**ocr-it / OCR-buddy（OCR 路线参考）**
- ocr-it：语言包随扩展打包实现 100% 离线；站点权限改为**运行时按需申请**（安装时零站点权限）；公开 OCR 基准页方便用户预期管理。
- OCR-buddy：用 PP-OCRv5（ONNX Runtime Web + WebGPU）替代 Tesseract，本地识别公式（LaTeX）与表格，准确率显著高于 Tesseract 中文场景且零隐私外传。

**wxt v0.21.x（工具链升级）**
- 0.20→0.21 引入更完善的 runtime content script、eslint config 重构、`use_dynamic_url` 兼容性修复；我们的 0.19.29 落后两个 minor，官方仍支持但新特性只进新线。

### 1.3 对标差距总结

| 维度 | 我们（v1.2.0） | 生态标杆 | 差距评级 |
|---|---|---|---|
| 供应商 | 2（qwen / OpenAI 兼容） | 20+ 统一 SDK | 大 |
| 成本控制 | 同题缓存 | 缓存 + 批量合并（-70%） | 中 |
| OCR | Tesseract + CDN 语言包（受 CSP 限制，成功率存疑） | 本地打包 / ONNX 本地推理 / 多模态 API | 大 |
| 学习闭环 | 保存到题库（单向沉淀） | 闪卡 + 间隔重复 | 大 |
| 页内交互 | 追加式解析框 | Shadow DOM 面板 + 划词工具栏 + 流式 | 大 |
| 答案可信 | 单次调用直出 | 多 Agent 校验 / 置信度 | 中 |
| 权限模型 | 安装时声明 7 域 | opt-in 运行时申请 | 小 |
| 测试/工程化 | 60 单测 + bench + 产物断言 | read-frog 同级 | 持平 |

---

## 二、升级方案

### A. 功能增强

**A1. 多模态识图答题（最高优先级）**
- 现状：本地 OCR（Tesseract）对中文题目识别率低，语言包依赖 CDN 受目标站 CSP 限制，可能整体失效。
- 方案：截图区域直接发给 `qwen-vl-plus`（DashScope 支持图片输入），删除本地 OCR 预处理主路径；本地 Tesseract 降级为"无 API 时离线兜底"，语言包改为首次使用时按需下载 + SHA-256 校验（借鉴 ocr-it 打包思路二选一）。
- 步骤：① providers.ts 增加 `vision` 能力接口（image → base64 → messages 带 image_url）② content 端 html2canvas 截图转 dataURL 传递 ③ 设置页增加「识图模式」开关与模型选择 ④ 对 test-yuketang-page.html 增加图片题用例。
- 预期效果：图片题/防复制题解析成功率从"不可用"提升到 ≥90%；删除整条本地预处理链路的维护负担。
- 资源：1 人天；qwen-vl-plus 单价约为文本模型 2-3 倍，仅在识图题触发。

**A2. 学习闭环：错题本 + 间隔复习（借鉴 read-frog 闪卡）**
- 方案：题库条目增加 `correct: boolean`（用户在解析框点"答案有误"反馈）；options 页新增「题库管理」页：列表/搜索/导出 JSON-CSV/删除/错题本；按艾宾浩斯节奏（1/2/4/7/15 天）生成"今日复习"清单。
- 步骤：① BankEntry 扩展字段 + 迁移逻辑 ② 解析框加「答案有误」按钮（复用 SAVE_TO_BANK 通道写 feedback）③ 题库管理页（listBank 已就绪）④ 复习调度纯函数 + 单测。
- 预期效果：把"答题工具"升级为"学习工具"，这是与纯刷题插件的合规差异化定位。
- 资源：3-4 人天。

**A3. 答案自校验（借鉴 nanobrowser Validator）**
- 方案：API 返回后用第二次廉价调用做"答案-选项一致性检查"（判断 answer 是否出现在选项集合中），不一致时标记低置信并在 UI 显示"仅供参考"角标；不做静默丢弃。
- 预期效果：错误答案误导率显著下降；额外成本仅对可疑结果触发。
- 资源：2 人天。

### B. 架构优化

**B1. 供应商层统一到 Vercel AI SDK（借鉴 read-frog）**
- 方案：用 `ai` + `@ai-sdk/openai-compatible` 替换手写 fetch/retry/解析；一次接入获得 20+ 供应商、流式、结构化输出（`generateObject` + Zod）能力。自研 providers.ts 保留作为离线兜底接口层。
- 步骤：① 引入 SDK，`core/providers.ts` 改为 Provider 工厂 ② 结构化输出替换正则解析（answer-parse.ts 保留作测试参考）③ settings 增加供应商列表（下拉 + 自定义）④ 现有 60 测试适配。
- 预期效果：新增供应商边际成本从 ~1 天降至配置级；结构化输出消灭解析失败类 bug。
- 资源：3 人天。

**B2. 页内 UI 迁移 Shadow DOM 面板（WXT createShadowRootUi）**
- 方案：解析框从"插入题目旁的 div"迁移为固定定位的 Shadow DOM 侧边面板（样式完全隔离、可拖拽/收起/关闭），保留行内轻量高亮。
- 预期效果：免疫目标站样式冲突（当前 !important 堆叠不可持续）；面板可承载历史记录、复习提醒等后续功能。
- 资源：3 人天。

**B3. 平台适配器框架**
- 方案：`platforms/` 目录每平台一个适配模块（接口：`match(url)` + `selectQuestion()` + `selectOptions()` + `fillAnswer()`），core/detect.ts 的启发式逻辑降级为兜底；新平台以配置注册，不改核心。
- 预期效果：平台变更的影响面隔离；为 NeoPass 式的多考试平台覆盖（合规前提下）铺路。
- 资源：2-3 人天。

### C. 技术升级

**C1. WXT 0.19.29 → 0.21.x**
- 步骤：升级 wxt 依赖 → 按 0.21 迁移指南调整（eslint config、content script 类型）→ 全量回归（60 测试 + build + 真机加载）。
- 预期效果：获得新特性与长期修复；规避停留在旧 minor 的隐性成本。
- 资源：0.5-1 人天。

**C2. 引入 ESLint + Prettier + CI**
- 步骤：WXT 官方 eslint config + vitest 接入 GitHub Actions（push/PR 跑 compile+test+build）；加 `npm run zip` 产物上传 artifact。
- 预期效果：质量门禁自动化；为开源协作做准备。
- 资源：1 人天。

**C3. 跨浏览器（Firefox）评估**
- read-frog/ocr-it 均同时上架 Firefox；WXT 原生支持多浏览器构建（`-b firefox`）。
- 资源：评估 0.5 天，实际适配视差异 1-3 天。**P4 决策项**。

### D. 性能提升

**D1. 识别热路径降本（在 v1.2.0 积分图 161× 基础上）**
- 启发式扫描限流：findQuestionByHeuristics 限制扫描元素数（≤600 个可见元素）、复用单次 getComputedStyle 批量结果；
- detectQuestionElement 结果缓存（上次命中元素仍 isConnected 时直接复用）；
- MutationObserver 按"题目容器附近变更"过滤（比对变更节点是否在已知容器子树）。
- 预期效果：单次识别 CPU 时间再降 50%+；动态页面（无限滚动）下开销恒定。
- 资源：2 人天（含性能基准用例）。

**D2. API 成本：批量 + 分级模型**
- 同页多题场景批量合并（read-frog 模式）；默认模型从 qwen-max 降档 qwen-plus，低置信再升级 qwen-max 二次确认（与 A3 合并实现）。
- 预期效果：综合成本预计再降 40-60%（叠加已有缓存）。
- 资源：2 人天。

**D3. OCR 迁移 offscreen document**（若 A1 后仍保留本地 OCR 兜底）
- 语言包离线打包 + offscreen 运行，页面主线程零占用。
- 资源：2 人天。

### E. 用户体验

**E1. 流式输出与即时反馈**：解析面板流式渲染模型输出（AI SDK streaming），识别中在面板显示阶段进度（截图→识别→检索→生成）。
**E2. 权限 opt-in 改造（借鉴 ocr-it）**：安装时仅保留 1 个主平台；其余平台通过 `optional_host_permissions` 在用户点击"启用此平台"时申请。
**E3. 国际化与暗色模式**：i18n（zh-CN/en）+ 面板跟随系统主题（popup 已有暗色基础）。
**E4. 数据透明**：设置页展示"本月识别数 / API 调用数 / 缓存命中数 / 预估费用"，明示数据流向。

### 实施优先级与时间规划

| 阶段 | 内容 | 工作量 | 里程碑 |
|---|---|---|---|
| **P3a（第 1-2 周）** | C1 WXT 升级、C2 CI、A1 多模态识图、D1 识别热路径、E2 权限 opt-in | 7-9 人天 | v1.3.0：图片题可用、性能与合规达标 |
| **P3b（第 3-4 周）** | B1 AI SDK 供应商统一、B2 Shadow DOM 面板、E1 流式、A3 自校验 | 9-11 人天 | v1.4.0：交互现代化、成本再降 |
| **P4（第 5-8 周）** | A2 学习闭环、B3 适配器框架、A2 题库管理页、D2 批量、E3/E4、C3 Firefox 评估 | 12-16 人天 | v2.0.0：学习工具定位成型 |

### 预期总体效果

- **正确性**：识图题成功率不可用 → ≥90%；错误答案均有置信标识。
- **成本**：缓存（已上线）+ 批量 + 模型分级，综合 API 成本较 v1.2.0 预计再降 40-60%。
- **性能**：识别热路径 CPU 时间再降 50%；OCR 全程零主线程占用。
- **定位**：从"答题插件"升级为"本地题库 + 复习闭环的学习助手"——合规、差异化、可持续。

### 风险与依赖

| 风险 | 等级 | 应对 |
|---|---|---|
| 平台 ToS / 商店审核（答题类敏感） | 高 | 坚持"仅展示解析、不自动提交"边界；E2 权限最小化；上架前逐条对照 Web Store 政策 |
| AI SDK 引入体积（+~50KB gzip） | 中 | 按需 import provider 包；供应商懒加载 |
| qwen-vl 成本高于文本模型 | 中 | 仅识图题触发 + 设置页开关 + 用量展示（E4） |
| 目标平台 DOM 改版 | 中 | B3 适配器隔离 + E2E 回归（Playwright + test-yuketang-page.html 场景） |
| 学习闭环功能膨胀 | 低 | 每个 P4 项独立可发布，按用户反馈裁剪 |
