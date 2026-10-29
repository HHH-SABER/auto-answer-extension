# 更新日志 (Changelog)

本项目的所有重要变更将记录在此文件中。

格式基于 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.20.5] - 2026-10-29

### 参考社区脚本：各学习平台真实 DOM 结构与提示词约束

调研对象：ScriptCat / userscript.zone 上各平台高下载量脚本（OCS 网课助手、雨课堂刷课助手、Autovisor 智慧树、中国大学MOOC 自动完成助手、ChatGPT 学习通助手、学习通学习助手），提取其页面结构常量并落地到适配器。

#### 平台适配器（选择器来自社区脚本实测结构）
- **雨课堂**：新增新版 `.container-problem` 结构（`.item-body` / `.problem-body` / `.problem-content` 题干，`.option-item` / `.answer-item` 选项）；保留 yt- 家族。新增 `extractQuestionText` 剔除选项。
- **智慧树**：从空占位补齐为可用适配器——考试 `.examPaper_subject`（`.subject_describe` / `.smallStem_describe` 题干，`.subject_node .nodeLab` 选项）、H5 `.questionBox` / `.ques-detail` / `.questionLi`，以及 Element UI / radio-view / checkbox-view 选项。
- **中国大学MOOC**：补真实结构 `.u-questionItem`（`.qaDescription .j-richTxt` 题干，`.j-choicebox ul.choices > li` 选项）与 `.ant-radio-wrapper` / `.ant-checkbox-wrapper`。
- **超星**：补 `.questionLi h3`、`.splitS-left .mark_name`、`.questionLi .fontLabel`、`.newZy_TItle`、`#sigleQuestionDiv` 等真实题干节点；选项补 `.answerBg .answer_p`、`.stem_answer .answer_p`、`[class*="before-after"]`。
- 新增 `core/adapters/stem.ts`：统一的「按选项选择器从容器文本中剔除选项」实现，四个适配器复用。

#### 提示词约束（借鉴社区脚本的作答约束技巧）
- `core/prompt.ts` 新增 `buildAnswerConstraint`：明确告知模型**本题选项数量与字母上界**（如「共 4 个选项，answer 必须是 A 到 D」），判断题固定输出「对/错」，无选项题要求填写答案内容——显著降低小模型（如本地 qwen3.5-9b）越界作答。
- 视觉提示词增加「OCR 字母识别错误时按图片顺序映射 A/B/C/D」。
- 批量提示词逐题携带各自的范围约束。

#### 加密字体检测
- `core/font-cipher.ts` 新增平台加密标记类名检测（`.font-cxsecret`、`.xuetangx-com-encrypted-font`、`.xuetangx-com-font-decrypting` 等），覆盖元素自身/祖先/后代三种位置——比按字体家族名推断更可靠。

#### 题干清洗
- `stripQuestionNoise` 增加题型标签（`【单选题】`/`(多选题)`）与题尾分值（`（5.0 分）`）清理。

- 测试：新增 `core/prompt.test.ts`（9 用例）、`core/adapters/platform-structures.test.ts`（4 用例），补充 font-cipher / text / chaoxing 用例；全量 409→**423**。
- 全量 423 通过 / 6 跳过；tsc / eslint / 双目标构建 0 错误。

## [1.20.4] - 2026-10-29

### 夸克等国产 Chromium 内核兼容性修复

- **CSP 内联样式**：manifest CSP 显式添加 `style-src 'self' 'unsafe-inline'`（MV3/MV2）。此前未声明 style-src，夸克严格套用 `default-src 'self'`，拦截面板/toast/选项高亮的内联样式并刷屏报错；该声明只放宽样式，不影响 script-src 安全边界。
- **截图链路（根因修复）**：`html2canvas` 改为随内容脚本打包导入（npm 依赖），不再动态向页面插入 `<script>`。旧方案在 isolated world 中永远读不到页面世界定义的 `window.html2canvas`，夸克报 `window.html2canvas is not a function`，截图/视觉识别/OCR 全链路失效；同时移除动态脚本注入受页面 CSP 拦截的风险。删除冗余的 `public/libs/html2canvas.min.js`。
- **设置页打不开**：通过 WXT `build:manifestGenerated` 钩子强制 `options_ui.open_in_tab = true`（WXT 自动生成的 `false` 覆盖 manifest 配置）——夸克等国产浏览器不支持嵌入式 options 弹窗，点击设置无反应。
- **消息冷启动**：`core/messaging.ts` 的 `send()` 对 `Could not establish connection / Receiving end does not exist / message port closed` 也重试一次（此前仅处理 undefined 响应），仍失败时抛出带原因与操作指引的可读错误。
- **噪音清理**：`font-decode` 对仅含 `local(...)` 的系统字体静默跳过，不再输出"字体文件读取失败"错误。
- **测试**：build.test 新增 CSP `style-src` 与 `options_ui.open_in_tab` 断言；全量 408→409。
- 全量 409 通过 / 6 跳过；tsc / eslint / 双目标构建 0 错误。

## [1.20.3] - 2026-10-29

### 修复：考试页误挂视频控制条 + 题干污染

#### 视频控制误出现在考试页（监考摄像头流）
- **`core/video/rate.ts`**：新增 `isPlayableMedia`，排除 `srcObject`（摄像头/WebRTC 监考流）、`duration === Infinity`（直播流）与无播放源（无 src/currentSrc/`<source>`）的媒体；`pickPrimaryMedia` 统一过滤后再选主媒体。
- **`core/video/index.ts`**：先确认存在可用播放器媒体才创建倍速控制器并挂载控制条；无媒体页面（考试/文档/广告 iframe）直接跳过并复位挂载标记——同时避免对监考视频设置 `playbackRate`。

#### 题干污染（整页容器被当作题干）
- **`core/detect.ts`**：新增 `isPageLevelContainer`——内部含 ≥2 个单题容器、同时命中 ≥2 类页面 chrome（答题卡 / 上一题下一题 / 题量满分考试时间 / 姓名学号）或子树元素 >200 的容器不再作为题干，继续向内查找。
- **超星适配器补新版考试结构**：题干容器 `.questionLi`（单题）、`div[class*="questionLi"]`、`.queBox`、`.singleQuesId`、`[data-questionid]`；选项补 `ul.mark_letter li`、`.questionLi .option/.answerOption`、`.queBox`。
- **超星适配器新增 `extractQuestionText`**：命中单题容器时剔除选项文本，只保留题干。
- **`core/text.ts`**：`stripQuestionNoise` 增加考试页头部清理（姓名/学号、题量/满分、考试时间、倒计时、答题卡状态与操作按钮文字）。
- **测试**：chaoxing 新增 3 用例（整页容器拒绝 / 题干剔除选项 / 选项命中），rate 新增 4 用例（srcObject / 直播流 / 无播放源 / `<source>`）；全量 401→408。
- 全量 408 通过 / 6 跳过；tsc / eslint / 双目标构建 0 错误。

## [1.20.2] - 2026-10-29

### CI 修复：ESLint 全绿 + 依赖补齐（v1.20.1 CI 失败的收尾）

- **ESLint**：`eslint.config.js` 为 `tools/**/*.mjs` 增加 Node/Web 全局声明（Buffer / process / console / setTimeout / fetch / URL 等），消除 32 条 `no-undef` 误报。
- **未使用变量清理**：`entrypoints/video-guard.content.ts`（删除冗余 `proto` 声明）、`core/video/auto-next.ts`（未用参数改 `_media`）、`core/font-cipher.ts`（规则列表改 IIFE 常量）、`tests/version-consistency.test.ts`（manifest 版本读取抽函数）。
- **依赖补齐**：安装 v1.20.0 引入的 `opentype.js` / `@types/opentype.js`——本地 node_modules 缺失曾导致 Rolldown `failed to resolve import "opentype.js"` 构建失败。
- **测试环境语言固定**：新增 `vitest.config.ts` + `tests/setup-locale.ts`，测试默认语言固定为中文（`setLocaleOverride('zh')`）。此前 core 文案接入 i18n 后依赖 `navigator.language`：本地 Node（系统中文）解析为 zh，CI Linux（en-US）解析为 en，导致中文断言在 CI 漂移失败。
- 全量 **401 通过 / 6 跳过**；tsc / eslint / 双目标构建 0 错误。

## [1.20.1] - 2026-10-29

### 加密字体页面：OCR 必定执行 + 还原诊断日志

- **修复**：加密字体页面此前只在「截图失败」时才跑 OCR，导致截图成功时面板仍显示乱码题干。现在改为：还原失败 → 先截图（供视觉模型/本地 Agent）→ **同时必定对题干跑一次 OCR**，用 OCR 文本替换乱码题干（面板与请求都能读到可读文本）。
- **诊断增强**：`core/font-decode.ts` 与 `content.ts` 增加明确日志，便于定位还原失败原因：
  - `[font-decode] 未找到 family=... 的 @font-face（已收集 N 条）`
  - `[font-decode] 字体 <family> 大小 xxKB，魔数 wOF2/TTF`
  - `[font-decode] 字体为 woff2，暂不支持解析`
  - `[content] 加密字体还原：映射 N 条，覆盖率 xx%`
- 还原覆盖率不足 80% 时不再静默：日志会说明并自动落到截图 + OCR 路径。

## [1.20.0] - 2026-10-29

### 加密字体「字形还原」：把乱码还原成明文（不再依赖截图）

- **新增 `core/font-decode.ts`**：解析页面 `@font-face` 指向的字体文件（支持 base64 内联与 http URL），用 `opentype.js` 读取 `post` 表中的字形名（`uni5F3A`），构建「乱码码位 → 真实字符」映射。
  - `glyphNameToChar()` / `buildMappingFromGlyphs()` / `applyMapping()` 均为纯函数，可单测
  - `loadMappingForFamily()` 按字体族缓存映射，整页只解析一次
  - woff2 暂不支持：检测到 `wOF2` 头直接放弃并回落截图路径
- **`entrypoints/content.ts`**：检测到加密字体时先尝试字形还原，题干与选项一起还原；单题覆盖率 ≥ 80% 才采用（避免错误还原），否则回退「截图 → 视觉模型 / 本地 Agent」；批量链路同样在发请求前还原。
- **新增提示**：还原成功提示「已还原加密字体的题目文字」；失败仍是「检测到页面字体加密，已改用截图识别…」。
- **依赖**：新增 `opentype.js`（MIT，约 200KB）与 `@types/opentype.js`。
- **测试**：新增 `core/font-decode.test.ts` 13 条（字形名解析、多码位共用字形、映射覆盖率、src 提取）。

## [1.19.0] - 2026-10-29

### 加密字体（字形改码）识别：自动改用截图识别

- **现场证据**：雨课堂作业页同一道题，DOM 文本是「必核 / 须照 / 风原 / 症粒」，页面实际渲染是「党性 / 道德 / 纪律 / 品行」——平台用自定义字体做了字形改码（`xuetangx-com-encrypted-font`），`innerText` 拿到的永远是错的，文本清洗无法修复。
- **新增 `core/font-cipher.ts`**：
  - `isEncryptedFontFamily()`：命中 encrypted / cxsecret / obfuscat 等已知命名
  - `collectFontFaces()`：收集页面 `@font-face` 的 family 及是否 **base64 内联**（雨课堂把加密字体直接内联在 style 里）
  - `hasEncryptedFont(el, faces?)`：计算样式与 `@font-face` 交叉判定（系统字体白名单避免误判）
  - `looksGarbled()`：中文句子中出现孤立 ASCII 字符的兜底信号（仅用于日志）
- **`entrypoints/content.ts`**：检测到题干使用加密字体时不再信任 `innerText`，改为把「题干 + 选项」的共同祖先元素截图（`commonAncestor` + `captureElementImage`），交给视觉模型或本地 Agent 看渲染结果作答；截图失败时回退 OCR。新增 i18n `toast.encryptedFont`。
- **`tools/agent-bridge.mjs`**：接收 `imageDataUrl` 并落盘到 `tools/.inbox/q<id>.jpg`，`/admin/pending` 返回 `imagePath`，助手可直接看图作答（配合字形改码场景）。
- **测试**：新增 `core/font-cipher.test.ts` 13 条（命名命中、哈希家族、base64 内联、系统字体不误判、乱码信号）。

## [1.18.2] - 2026-10-29

### 新增联调工具：Agent 桥（助手在环作答）

- 新增 `tools/agent-bridge.mjs`：插件侧契约与 `local-agent-server.mjs` 一致（`/v1/agent/health`、`/v1/agent/answer` SSE），但把题目挂起等待人工/助手作答；提供 `GET /admin/pending`、`POST /admin/reply` 与可视化控制台 `/admin`。用于没有任何 API 密钥时验证「插件 → 本地 Agent → 答案回传 → 面板渲染」全链路。
- `tools/README-agent.md` 补充该工具的用法与端点说明。
- 仅新增开发期工具，扩展运行行为不变。

## [1.18.1] - 2026-10-29

### 题干噪音清理 + 未配置后端提示可操作化

- **修复**：雨课堂作业页题干会带上答题卡导航（`展开1/20 题 1 2 3 … 20`），污染题干并影响题库匹配。新增 `core/text.ts#stripQuestionNoise()`，在 `extractQuestionText()` 统一清理：`展开N/M`、`题 + 连续题号（≥4 个）`、独立进度 `10/20`、`答题卡/收起` 按钮文字、题干前缀题号（`2.单选题` → `单选题`）；保留题目中正常数字与分数。
- **改进**：未配置任何后端时的报错由「未启用API解析，请在设置中开启」改为「未配置可用的答题后端：请在设置中填写 API 密钥，或启用本地模型 / 本地 Agent」，与当前设置页的分区名称一致。
- **测试**：`core/text.test.ts` 新增 5 条（噪音清理、数字保留、短题号序列不误删、按钮文字、空输入）；全量 371 用例通过。

## [1.18.0] - 2026-10-29

### 本地 Agent 接入 + 视频控制（倍速 / 连播 / 后台保活）

#### 新增：本地 Agent 接入（云端不可用时自动切换）
- **`core/agent/` 模块**：`protocol.ts`（`AgentTransport` 契约，后续 DSH 等后端实现同一接口即可接入）、`errors.ts`（统一错误分类 config/auth/rateLimit/network/timeout/server/protocol/aborted）、`sse.ts`（SSE 分帧纯函数）、`config.ts`、`state.ts`（熔断状态，storage.session 跨 SW 重启存活）。
- **双传输**：`transport/http-sse.ts`（background 内 fetch 流）与 `transport/ws.ts` + `core/agent/offscreen-ws.ts`（WS 由 offscreen 文档持有，规避 MV3 SW 30s 回收；心跳 20s、退避重连、按 reqId 分发事件）。
- **统一门面 `core/answer-service.ts`**：`askAnswer()` 成为上层唯一入口，`background.resolveAnswer` 改为调用它；支持 4 种策略（后台优先/本地优先/仅本地/关闭）与降级矩阵（云端未配置、401/403、429/5xx/超时/网络错误自动切本地；本地失败回退云端；用户取消不降级）。
- **熔断**：本地 Agent 连续失败 3 次进入 60s 冷却，期间直接走云端，避免每次请求都等超时。
- **设置页新增「本地 Agent」卡片**：开关、切换策略、通信方式（HTTP+SSE / WebSocket）、端点、令牌（存 storage.local）、测试连接。
- **联调工具 `tools/local-agent-server.mjs`**：HTTP+SSE 与 WS 双端点，默认 mock 后端，可 `--upstream` 转发到任意 OpenAI 兼容模型（含本机 Ollama）；契约见 `tools/README-agent.md`。
- manifest 补 `offscreen` 权限（此前代码已调用但未声明，被 try/catch 静默吞掉）与 `ws://localhost:*` / `ws://127.0.0.1:*` CSP。

#### 新增：视频控制（学习平台视频页）
- **倍速与反重置**（`core/video/rate.ts`）：批量施加 `playbackRate`，监听 `ratechange` 把站点重置的速率改回；用户手势（`userActivation.isActive`）期间让位，不与用户抢；按站点记忆倍速。
- **自动连播下一节**（`core/video/auto-next.ts`）：`ended` 为主 + 临近结尾兜底；平台选择器 → 课程目录当前项的下一个 → 文本兜底三级查找；3s 防重复、找不到时仅记录不打断。
- **后台保活**（`entrypoints/video-guard.content.ts`，MAIN world）：改写 `visibilityState/hidden/hasFocus`、拦截非用户手势的 `pause()`、吞掉站点 `visibilitychange/blur/pagehide` 监听；仅当 `documentElement.dataset.aaKeepPlaying === '1'` 生效。
- **跨页面进度续播**（`core/video/resume.ts`）：整页导航会销毁文档（浏览器限制，无法真正保活），改为 `pagehide` 前存进度到 storage.session（TTL 30 分钟），新页面自动 seek 并恢复倍速。
- **页面内控制条**（`core/video/overlay.ts`）：独立 Shadow DOM，吸附视频右下角，可拖拽/折叠，含倍速预设、连播/后台开关、画中画、按倍速折算的剩余时长。
- 新增平台接入：慕课网 imooc.com、网易云课堂 study.163.com、B站 bilibili.com（含适配器、平台注册表、域名匹配四处同步）。

#### 修复
- **消息响应兼容性（高影响）**：后台 `onMessage` 监听器由「返回 Promise」改为 callback 风格（`return true` + `sendResponse`）。部分 Chromium 内核（国产浏览器/旧版）不支持监听器返回 Promise，导致所有 RPC 拿不到响应、页面报 `Cannot read properties of undefined (reading 'success')`。
- **消息层兜底**：`core/messaging.ts` 的 `send()` 对 undefined 响应重试一次；上下文失效（`runtime.id` 为空）时提示「扩展已更新，请刷新页面」；其余情况给出带消息类型的可读错误。
- **非答题页误弹面板**：新增 `core/question-guard.ts` 的 `looksLikeQuestion()`，自动识别必须满足「≥2 选项 + 题干 4~600 字 + 字母选项/题目关键词/短选项」三者之一，视频页讲义段落不再触发；手动 Alt+A 不受限制。
- **offscreen 生命周期**：改为引用计数租约，OCR 与 Agent WebSocket 不再互相提前关闭 offscreen。
- 统一三处重复的「是否有可用答题后端」判断为 `isAnsweringEnabled()`。

#### 测试
- 新增 `core/agent/{sse,errors,state}.test.ts`、`core/answer-service.test.ts`、`core/messaging.test.ts`、`core/question-guard.test.ts`、`core/video/{rate,overlay,auto-next,resume}.test.ts`，以及实连用例 `tests/agent-live.test.ts`、`tests/agent-pipeline.live.test.ts`（`AGENT_E2E=1` 时执行）。
- 全量 **363 用例通过 / 10 跳过**；tsc、构建（chrome-mv3，10.5MB）均通过。

## [1.17.0] - 2026-09-12

### i18n 覆盖收尾：核心耦合文案 / bank 页 / 供应商名 / 平台名

- **core 耦合文案接入 i18n**（原"暂不翻译"项）：`formatCapabilityLine`（模型能力行 ✓/✗/？）、`getVisionStatus`（视觉接入状态 9 条场景提示）改由 `t()` 渲染；`resolveParsingChain` / `resolveVisionChain` 的 `label` 与 `parsingLabel` / `sourceLabel`（含「（视觉）」「·强模型」后缀）全部走 i18n 键——面板/弹窗/bank 的来源标注随用户语言输出（zh/en）。
- **供应商名双语**：讲师下拉（解析/视觉各 5/4 项）`<option>` 挂 `data-i18n`（如 通义千问（DashScope）/ Qwen (DashScope)、智谱 GLM / Zhipu GLM）；平台注入列表平台名走 `platform.name.*` 键（雨课堂/学堂在线/智慧树/中国大学MOOC/超星学习通 → Rain Classroom/XuetangX/…），系统通知占位同步翻译。
- **bank 题库管理页全量 i18n**：静态文案（标题/搜索/过滤/导出/清空/页脚）挂 `data-i18n`，动态文案（统计总数/错题/今日复习、徽章、条目操作按钮、confirm/prompt 对话框、空态、导出文件名前缀）改由 `t()` 渲染；时间格式随语言（zh-CN/en-US）。
- **测试**：i18n.test.ts 新增 6 用例（能力行/来源/视觉状态/供应商/平台名/bank 键 zh/en 断言）；新增 tests/bank-locale.test.ts 3 用例（真实 index.html data-i18n 双语渲染 + main.ts 真实加载空态中文）。全量 260→269。
- 全量 269 用例 / tsc / eslint / 双目标构建 0 错误。

## [1.16.3] - 2026-09-12

### 审查遗留项 R1：纵深防御域名匹配统一为精确后缀

- **修复**（REVIEW_AUDIT R1）：`isSupportedLearningPage` 由 `url.includes(domain)` 子串判断改为 `hostnameMatchesLearningPlatform` 精确后缀匹配（与 core/adapters 域名解析一致）——消除 `notyuketang.cn` / `yuketang.cn.evil.com` 类相似域误判面（纵深防御层）。抽纯函数可单测。
- **测试**：新增 core/detect-matches.test.ts 4 用例（8 平台主域/子域命中、相似子域前缀反例、不相关域名/空输入、大小写）。全量 256→260。
- 全量 260 用例 / tsc / eslint / 双目标构建 0 错误。

## [1.16.2] - 2026-09-12

### 全面系统审查：功能缺陷修复 + 性能优化

#### Bug 修复
- **BUG-1（功能，高影响）**：内容脚本不注入 iframe（`registerContentScripts` 缺 `allFrames: true`）——雨课堂沉浸式/超星考试/学堂在线等平台题目渲染在 iframe 时自动识别与面板完全失效。补 `allFrames: true`；手动识别经 `tabs.sendMessage`（不指定 frameId）自动送达全部 frame，链路打通。
- **BUG-2（性能，高影响）**：`enhancedTextExtraction` 每次调用无条件 `querySelectorAll('*')` 整子树遍历。改为常规来源（innerText/textContent/直接文本节点）非空即返回，整子树遍历仅作常规来源全空时的兜底（输出语义逐字节不变）。

#### 性能对比（jsdom 同环境，80 节点子树 × 200 次）
- `enhancedTextExtraction`：187.5ms → 49.3ms，**3.81× 加速**；应用面为每次识别 1 题干 + N 选项的提取调用（单题 1+N 次、批量 ≤5 题×(1+选项) 次）。

#### 审查输出
- 新增 `REVIEW_AUDIT.md`：代码质量结论、Bug 修复记录、性能对比、遗留风险清单（R1-R4）。
- 全量 256 用例 / tsc / eslint / 双目标构建 0 错误。

## [1.16.1] - 2026-09-12

### 热修：MV3 CSP 违规导致扩展无法加载

#### 问题
Chrome 加载清单时报 `Insecure CSP value "https://cdn.jsdelivr.net" in directive 'script-src'`——v1.15.0 为 offscreen OCR 放行 Tesseract CDN 时，把远程主机放进了 `script-src`。MV3 硬性禁止 extension_pages 的 script-src 含任何远程主机（远程托管代码政策），违反 = **整个扩展拒绝加载**。该错误仅在浏览器加载清单时校验，构建期与既有断言均无法发现。

#### 修复
- **CSP 回归合法**：`script-src 'self' 'wasm-unsafe-eval'`（无任何远程主机；`'wasm-unsafe-eval'` 为 Tesseract wasm 编译所需）；`connect-src` 仅保留 tessdata 语言包数据拉取（数据拉取不受远程代码政策限制）。
- **Tesseract worker/wasm core 本地打包**：下载 v4.1.1 配套的 `worker.min.js` 与 `tesseract-core[-simd].wasm.js`（@tesseract.js-core 5.0.0，~9.5MB）到 `public/libs/tesseract/`；`runOcrOnCanvas` 显式传 `workerPath/corePath/langPath` 并关闭 `workerBlobURL`（blob: worker 会被 script-src 拦截）。附带收益：OCR 零脚本外网依赖，语言包为唯一运行时数据请求。

#### 测试
- build.test D3 断言升级为合法性守门：script-src 无任何远程源（正则）、含 `'wasm-unsafe-eval'` 与 tessdata、本地 worker/core 产物存在。全量 256 用例；tsc 0 / lint 0 / 双目标构建成功（.output 清单 CSP 已人工复核）。

## [1.16.0] - 2026-09-12

### E3：i18n（zh/en）+ 面板暗色模式（路线图收官）

#### 变更
- **i18n 基建**（`core/i18n.ts`）：手写词典（zh/en，~110 键，类型安全），`t(key, ...params)` 占位符替换，`browser.i18n.getUILanguage → navigator.language → zh` 三级语言解析，`setLocaleOverride`（测试/强制场景），`applyI18n`（静态 HTML 的 data-i18n / data-i18n-placeholder / data-i18n-html 批量套用）。
- **覆盖面**：Shadow DOM 侧边面板全文案、content toast（11 条）、popup（静态 HTML data-i18n + 动态状态）、options（5 卡片静态结构 data-i18n + 动态状态/密钥链接/平台启停提示）。暂不翻译：模型能力行与视觉接入状态（与 core 逻辑测试强耦合，zh 为主语言）、题库管理页、供应商名。
- **面板暗色模式**：Shadow DOM 样式表内 `prefers-color-scheme: dark` 全套配色覆盖（面板/选项/批量列表/警示态），跟随系统；面板/popup 主色统一 #3b6ef6。
- 修复 popup 状态加载指示依赖中文关键词嗅探（`includes('识别')`）的逻辑——改为显式 isLoading 参数（i18n 下英文文案不再误判）。

#### 测试
- 新增 `core/i18n.test.ts` 8 用例：语言解析、override、占位符替换、核心键 zh/en 双语非键名、**options/popup HTML 的 data-i18n 引用键全部存在于词典**（防键位漂移守门）、applyI18n 三类属性套用。
- panel.dom.test / options-persistence / ui-revamp-e2e 固定 `setLocaleOverride('zh')`（断言中文文案）。全量 232→250；tsc 0 / lint 0 / 双目标构建成功。

## [1.15.0] - 2026-09-12

### 新增平台：超星学习通 + D3：OCR 迁移 offscreen document

#### 新增平台：超星学习通（chaoxing.com）
- B3 框架首个新增平台验证：PLATFORMS 注册 + `adapters/chaoxing.ts`（`.TiMu .Zy_TItle` 题干 / `.Zy_ulTop li` 选项等，依据公开结构推断 verified=false，未命中自动回落）+ detect 域名表 + content/wxt matches 同步；options 平台管理 UI 自动出现「超星学习通」开关。

#### D3：OCR 迁移 offscreen document
- **新链路**：content 截图（html2canvas 需页面 DOM，保留）→ background `OCR_OFFSCREEN_REQUEST` → 按需创建 offscreen document（`chrome.offscreen`，WORKERS 理由）→ offscreen 执行 Tesseract（`OFFSCREEN_OCR`）→ 回传文本。识别重活不再占用学习页面主线程，且不受页面 CSP 限制（旧行为在严格 CSP 站点直接失败）。
- **生命周期**：offscreen 单实例按需创建，空闲 90s 自动关闭；Firefox MV2 无 offscreen API → 自动回退页内识别（旧行为保留为兜底路径）。
- **CSP**：扩展页放行 Tesseract worker/wasm（cdn.jsdelivr.net，script-src+connect-src）与语言包（tessdata.projectnaptha.com，connect-src）；扩展页产物含 `offscreen.html`。
- ocr.ts 重构：`captureOCRCanvas`（截图，allowTaint 改 false 以支持 toDataURL）/ `runOcrOnCanvas`（预处理+多 PSM 择优）/ `dataUrlToCanvas` 可独立复用；修复预处理循环变量笔误。

#### 测试
- build.test 新增 D3 断言（offscreen.html 产物 + CSP CDN 放行），host_permissions 7→8（含 chaoxing）；adapters.test 域名解析补 chaoxing；全量 231→232；tsc 0 / lint 0 / 双目标构建成功。OCR 运行时链路需浏览器内人工验证（Tesseract worker 无法 headless 单测）。

## [1.14.0] - 2026-09-12

### B3：平台适配器框架（每平台一模块，启发式降为兜底）

#### 变更
- **适配器框架**（`core/adapters/`）：`PlatformAdapter` 接口（平台 ID/域名后缀/题干与选项选择器/文本提取覆盖/verified 实测标记）+ 注册表（`resolveAdapterByHostname` 域名后缀精确匹配防 `notyuketang.cn` 误命中、`getActiveAdapter` 运行时入口、`mergeSelectors` 适配器优先合并去重）。
- **五平台适配器模块**：yuketang（yt-* 家族，verified）、rainclassroom（复用 yuketang——同源同 DOM）、xuetangx/icourse163（推断选择器，verified=false）、zhihuishu（空占位——实测后补选择器即接入，检测链路零改动）。
- **检测链路重构**（core/detect.ts）：选择器迭代改为「适配器专属 → 通用 → 启发式」三级；通用列表中的 yt-* 家族（26+11 条）迁至雨课堂适配器（非雨课堂页面不再空扫描）；新增 `extractQuestionText`/`extractOptionText` 导出（适配器文本提取覆盖点），content.ts 题干采集切换至前者；通用选择器导出为 `GENERIC_*_SELECTORS`（去重后 134→133，清理历史重复条目）。
- 行为影响：雨课堂系页面平台精确选择器先于通配模式命中（精度提升）；其余平台走通用+启发式（与旧行为一致）。

#### 测试
- 新增 `core/adapters.test.ts` 11 用例：域名解析（裸域/子域/大小写/防相似域误命中）、五平台注册契约、rainclassroom 复用断言、yt-* 迁出断言、域名无重叠、mergeSelectors（前置/去重/空适配器退化）。

## [1.13.2] - 2026-09-12

### AI SDK image part 弃用迁移 + 能力行格式化抽纯函数

#### 变更
- **AI SDK v7 弃用迁移**：`buildVisionRequest` 的图片消息由已弃用的 `{ type: 'image', image }` 迁移为 `{ type: 'file', mediaType, data }`（新增 `splitImageDataUrl` 拆解 dataURL）。已核对 openai-compatible 序列化源码：file part（image/* mediaType）与旧 image part 产出**完全相同**的 `image_url` + dataURL 请求体，线上行为零变化；消除 CI 测试日志中的 SDK 弃用告警。
- **`formatCapabilityLine` 抽为纯函数**（core/model-capabilities.ts）：能力行格式化（✓/✗/？与 visionField 强提示）从 options/main.ts 迁入 core，可单元测试；main.ts 仅保留"多模态命中但供应商无视觉端点"的接入引导拼接。

#### 测试
- 新增 6 单测：`formatCapabilityLine` 4 用例（解析/视觉字段纯文本文案对比、visionField 强提示"图片题将失败"、多模态一致文案、启发式/未收录）、`splitImageDataUrl` 2 用例（JPEG/PNG dataURL 拆解、非 dataURL 兜底）；全量 214→220；tsc 0 / lint 0 / 双目标构建成功；vision-compat 7 用例验证迁移后序列化不变。

## [1.13.1] - 2026-09-12

### UI 改版端到端测试 + 视觉字段强提示补全

#### 变更
- **视觉字段纯文本强提示**：视觉模型名称误填纯文本模型（如 glm-5.2）时，状态行明确提示"图片题将失败"（旧文案与解析字段相同，警示力度不足）；视觉字段的预设回退分支同步标注。由端到端测试发现并修复。
- **端到端测试**（`tests/ui-revamp-e2e.test.ts`，7 用例，jsdom + 真实页面结构驱动真实 main.ts）：5 卡片信息架构冒烟（防误删）、版本徽章读取 manifest、密钥获取链接随供应商切换（DashScope/DeepSeek/BigModel/自定义）、模型能力实时判定动线（预设默认→输入即判→DeepSeek 多模态接入引导→清空回落）、视觉字段强提示、未保存标记动线（初始无→变更出现→保存消失；平台开关即时生效不触发）、跨卡片完整保存流（配置→保存→存储分区→重开页面回填）。

#### 测试
- 全量 207→214 用例；tsc 0 错误 / ESLint 0 错误 / 双目标构建成功。
- 测试基建经验：合成事件需 `{ bubbles: true }` 才能命中 `.container` 上的委托监听（真实用户输入事件天然冒泡）。

## [1.13.0] - 2026-09-12

### UI/UX 全面改版（options 设置页 + popup 主色统一）

#### 变更
- **信息架构重组**：options 页由单页平铺改为 5 张分区卡片——「解析设置」「视觉模型 API」「本地模型接入」「平台注入管理」「题库与数据」，功能归属一目了然；冗长括号说明全部移入小字注释，主标签只留短标题。
- **视觉设计**：引入设计令牌（CSS 变量）——卡片布局 + 圆角 + 阴影 + 主色渐变强调条；自定义 toggle 开关（修复旧版复选框全宽悬于文字上方的布局缺陷）；统一输入框/下拉框/按钮样式与焦点环；**自动适配系统深色模式**；popup 主色调与 options 统一（#4285f4 → #3b6ef6 系）。
- **交互体验**：保存栏吸底常驻（不再埋在页面中段，随时可保存）；保存按钮带**未保存小圆点**提示（改动未落盘时可见，平台开关即时生效不计入）；保存反馈改为状态胶囊（成功绿/失败红）；密钥获取链接随解析供应商自动切换（DashScope/DeepSeek/Moonshot/BigModel 控制台直达）；版本徽章从 manifest 动态读取（不再手写漂移）。
- 所有元素 ID 保持不变，持久化集成测试（jsdom + 真实页面结构）零改动通过；仅新增 browser.runtime.getManifest 的测试 mock。

#### 测试
- 全量 207 用例通过（options-persistence 集成测试在全新页面结构下原样通过，验证重构未破坏保存/回填链路）；tsc 0 错误 / ESLint 0 错误 / 双目标构建成功。

## [1.12.0] - 2026-09-12

### 新增：模型多模态能力识别（输入模型名实时判定，取代静态备注）

#### 变更
- **模型能力数据库**（`core/model-capabilities.ts`）：内置主流模型多模态支持状态（精确条目 + 模型族前缀两层），按用户关键信息登记 **DeepSeek v4.1 Flash（已支持多模态，v4.1 系列族）** 与 **智谱 GLM-5.2（纯文本）**；覆盖通义/Kimi/OpenAI/Anthropic/Google/豆包及 Ollama 本地模型（llava、minicpm-v、qwen2.5vl 等）。扩展模型只需在 MODELS/FAMILIES 表加一行，算法零改动。
- **四级匹配算法**：别名（gpt4o/ds4flash 等）→ 精确 ID → 模型族最长前缀（词边界校验，版本号中的"."不作为边界）→ 名称视觉特征启发式（vl/vision/omni/ocr 词边界+数字邻接）；未收录不猜测（null），由 UI 回落供应商级默认。归一化处理大小写/下划线/组织前缀（qwen/…）/Ollama 标签（:7b）/日期后缀（-0809、-20250801）。
- **UI 实时判定**：options 页「模型名称」「视觉模型名称」输入即出状态行（✓ 多模态 / ✗ 纯文本 / ？未收录），留空时按预设默认模型判定；供应商选项移除静态"（原生多模态）/（请接入视觉API使用）"备注；多模态命中但供应商无独立视觉端点（如 DeepSeek）时提示图片题接入方式；视觉模型误填纯文本模型时强提示"图片题将失败"。
- 供应商预设与库的契约测试锁定（预设视觉模型必须判多模态、预设文本模型必须判纯文本），防库表漂移。
- **更新机制（第 6 点，用户决策 = 方案 A）**：库随扩展版本内置发布，无运行时拉取、无新增权限与网络请求；时效性跟随发版节奏，发版时核对 MODELS/FAMILIES。数据层保持可插拔，未来若需时效更强的方案（远端 JSON 拉取）可无缝升级。
- **视觉 API 兼容性加固**：4xx 回退策略细化——400/422（多为"参数不支持"，如部分视觉端点不支持 response_format 结构化输出）回退自由文本/非流式仍可成功，401/403/404 等认证资源类错误保持快速失败；新增 `tests/vision-compat.test.ts` 7 用例（stub 全局 fetch 走真实 AI SDK 管线）：验证通义 compatible-mode / bigmodel / Moonshot / 本地 Ollama 端点 URL 与模型名透传、image part 序列化为 OpenAI image_url+base64 形态、解析密钥 vs 独立视觉密钥 vs 本地占位符鉴权、DeepSeek 剥图降级、400 回退仍带图、401 快速失败。

#### 测试
- 新增 `core/model-capabilities.test.ts` 19 用例：用户指定关键用例（deepseek-v4.1-flash 多模态 / glm-5.2 纯文本）、归一化变体（组织前缀/Ollama 标签/日期后缀/大小写）、词边界防误吞（qwen2.5vl 走启发式、deepseek-v4.10 不命中 v4.1 族、llama3.2-vision 优先于 llama3 文本族）、别名、未收录 null、预设契约、库表完整性。全量 200→207（含 vision-compat 7 用例）。

## [1.11.1] - 2026-09-12

### 修复：设置持久化污染 + 持久化测试

#### 修复
- **保存设置不再覆盖扩展开关状态**：options 页 `formSettings()` 硬编码的 `isEnabled: true` / `maxRetries: 3` 会随保存落盘——每次保存都强制重新启用扩展（Alt+S 关闭状态被静默清除）。持久化时剔除这两个非表单字段（由 popup/快捷键管理），与 v1.6.0 起的实际语义对齐。
- 本地模型配置持久化链路核查：本地解析/本地视觉六字段（开关/端点/模型名）保存至 `storage.sync`、打开选项页回填表单的读写路径均已验证；独立视觉密钥 `visionApiKey` 与解析密钥同存 `storage.local`（不云同步）。

#### 测试
- 新增 `core/settings.test.ts` 9 用例（mock wxt/browser 双存储区）：首次运行默认值写入（密钥不入 sync）、已有值不覆盖、旧版字段迁移（apiType/customEndpoint/customModel）、非法 providerId 回退、本地模型六字段保存读回、密钥 local/sync 拆分、未传键不覆盖已有状态（isEnabled 保持 false）、未传密钥不清空已存密钥；追加 `tests/options-persistence.test.ts` 3 集成用例（jsdom + 真实 index.html 结构驱动 options 页）：storage 配置打开页面回填表单 + 无多模态警示语联动、保存落盘分区（本地模型配置→sync / 密钥→local）+ isEnabled/maxRetries 不被覆盖（v1.11.1 回归核心断言）、保存后重开页面完整 round-trip + 视觉状态指示 ok 级。合计 178→181。

## [1.11.0] - 2026-09-12

### 视觉模型 API 解耦 + 本地模型接入

#### 变更
- **视觉 API 独立接入**：视觉链路与解析供应商完全解耦（端点/密钥/模型独立）。解析模型无多模态能力（如 DeepSeek）时，可接入独立视觉 API（预设 qwen/moonshot/glm 或任意 OpenAI 兼容端点）协同工作；`visionApiKey` 存 storage.local。新增 `core/presets.ts`（预设数据无 SDK 依赖）与 `core/chains.ts`（双链路解析纯函数）。
- **本地模型接入**：支持本地部署的 OpenAI 兼容服务（Ollama / LM Studio / vLLM 等）。本地解析与本地视觉为两个独立开关（可仅视觉 / 仅解析 / 同时接入），本地端点无需 API 密钥（占位符通过 SDK 校验），开启后优先于云供应商；CSP connect-src 放行 `http://localhost:*` / `http://127.0.0.1:*`，测试连接按钮请求本地端点授权并 GET /models 校验。
- **提示系统**：选择无多模态解析模型且未接入视觉 API 时显示"使用无多模态模型不接入视觉模型API无法使用"；DeepSeek 选项标注"（请接入视觉API使用）"；原生多模态模型显示"原生多模态模型无需接入视觉模型"；视觉接入状态指示器（绿/黄）实时反映当前链路。
- **管线守卫下沉**：密钥校验移至 providers 层按链路判定（解析/视觉/本地各自校验，本地免密钥）；本地模型不受云端 API 开关限制；批量来源标注支持本地解析模型；视觉链路不分级（无视觉强模型预设，升级即同模型重问）。
- D2 分级扩展：本地解析/自定义供应商不分级（无法预知强模型）。

#### 测试
- 新增 chains.test.ts 17 用例：解析/视觉链路矩阵（预设/自定义/本地/独立/继承）、提示语精确断言（含三条产品文案）、来源标注。
- providers.test.ts 新增 3 用例：DeepSeek+独立视觉 API、本地视觉、本地解析来源标注；既有断言迁移至链路解析。
- build.test.ts 新增本地端点 CSP 断言；全量 tsc 0 错误 / lint 0 错误 / 双目标构建通过。

## [1.10.0] - 2026-09-12

### 新增：智谱 GLM 供应商预设

#### 变更
- 供应商预设新增「智谱 GLM（BigModel）」：`https://open.bigmodel.cn/api/paas/v4`（OpenAI 兼容），一级 `glm-4.7-flash`（免费）→ 二级强模型 `glm-5.3`，视觉模型 `glm-4.6v-flash`（免费）；`open.bigmodel.cn` 纳入可选域名运行时授权与扩展页 CSP connect-src。
- 供应商视觉能力标记（`providerSupportsVision`）：无视觉模型的供应商不再发送截图。修复 DeepSeek 图片题 bug——旧版把截图发给 `deepseek-chat`（纯文本模型）必返 4xx 且无兜底；现在 content 侧直接走本地 OCR，background 侧兜底剥图降级纯文本。
- 选项页联动：选择无视觉能力的供应商时禁用视觉开关与视觉模型输入，并显示原因说明。

#### 测试
- 新增 3 用例：DeepSeek 图片输入自动剥图降级、GLM 预设解析与来源标注、预设契约补 glm 档位。

## [1.9.0] - 2026-09-11

### 工程化（UPGRADE_PLAN C1/C2）

#### 变更
- **C1 工具链升级**：wxt 0.19.13 → 0.21.4；vitest 2.x → 4.x（对齐 wxt 0.21 的 vite ≥6 peer 要求）；补 `@types/node` 直接依赖；`npm audit` 漏洞清零（tar/giget 传递链）。
- wxt 0.21 生成的 tsconfig 启用 `noUncheckedIndexedAccess`：为热路径循环与正则匹配等可证在界的索引访问添加非空断言；popup 重新识别的 tab 窄化改为安全判空；构建断言测试 `__dirname` → `import.meta.dirname`。
- **C2 ESLint + CI**：ESLint 9 平面配置（typescript-eslint recommended），新增 `npm run lint`；`.github/workflows/ci.yml` 门禁（lint → compile → build 双目标 → test → zip，Node 22，上传 zip 产物）。
- 死代码清理：panel 只写不读状态、`reviewDueAt` 死参数 `now`（公共签名收敛）、background/content 死导入、测试死导入。

### C3：Firefox 构建支持

#### 变更
- 新增 `npm run build:firefox` / `zip:firefox`（WXT `-b firefox`，自动输出 MV2 形态到 `.output/firefox-mv2`）。
- `wxt.config.ts` manifest 改为按目标生成的函数：Firefox MV2 下可选供应商域名（DeepSeek/Moonshot/OpenRouter/本地端点）并入安装时 `permissions`（MV2 无 `optional_host_permissions`，否则跨域 fetch 被 CORS 拦截）；CSP 转 MV2 字符串形态；新增 `browser_specific_settings.gecko.id`（storage.sync 依赖固定扩展 ID，最低版本 115）。
- `persistAcrossSessions` 仅在 Chrome 传入（Firefox 无此字段）：Firefox 上运行时注册不跨重启，由 background 每次启动幂等重注册兜底。
- 已知限制（MV2 平台约束）：WAR 无法按域名限定（libs 全站可达，均为公开库，风险可接受）。

#### 测试
- 新增 Firefox MV2 产物断言（MV2 形态、permissions 合并、gecko id、event page 背景、无静态 content_scripts）；CI 增加双目标构建。

### D2：同页多题批量合并 + 分级模型

#### 变更
- **批量合并**：同页检测到 ≥2 道文本题时合并为单次 API 请求（`GET_ANSWER_BATCH`，上限 5 题）。新增多题检测（`detectQuestionElements`，含嵌套去重）与选项按 DOM 位置归属（`assignOptionsToQuestions`）；结果按输入顺序对齐，缺失槽位自动回退单题管线，批量失败降级为逐题请求。面板新增批量列表视图（题干摘要 + 答案 + 解析 + 低置信角标），逐题就地高亮。缓存/题库逐题命中，未命中才进批量请求。
- **分级模型**：预设升级为两档——qwen `plus→max`、DeepSeek `chat→reasoner`、Moonshot `8k→32k`（自定义供应商不分级）。默认走一级便宜模型；A3 一致性校验低置信时自动升级强模型重答一次（`resolveWithTiering` 纯函数编排，可注入测试），升级结果通过校验才替换，否则保留原结果并维持"仅供参考"角标；来源标注 `·强模型` / `·批量`。设置页新增「分级模型」开关（默认开启，`tieredModel`）。
- 单题流式（E1）不受影响：一级模型仍流式增量推送，升级链路为非流式。

#### 测试
- 新增 22 用例：分级编排 9（一致/升级/双低置信/开关/自定义/覆盖等于强模型/升级失败/注入校验/预设契约）、批量链路 5（对齐/缺失槽位/空输入/custom 校验/分级解析）、选项归属 4（DOM 顺序/包含优先/游离丢弃/空组）+ 构建产物 4。
- 全量验证：tsc 0 错误 / ESLint 0 错误 / 145 用例全通过 / Chrome MV3 + Firefox MV2 构建成功。

## [1.8.0] - 2026-09-11

### 阶段三（末）：F5 内容脚本注入 opt-in（平台管理）

#### 变更
- **内容脚本迁移为运行时注册**：manifest 不再静态声明 `content_scripts`（WXT `registration: 'runtime'`），改由 background 经 `chrome.scripting.registerContentScripts`（`persistAcrossSessions: true`）按平台开关动态注册/注销。
- **options 页新增「平台注入管理」**：5 个平台组（雨课堂×2 / 学堂在线 / 智慧树 / 中国大学MOOC）独立开关，变更即时生效（新页面；已打开页面需刷新）。默认全部启用，与历史行为一致，老用户无感。
- `scripting` 权限回归（运行时注入的必要 API）；平台域名经 runtime 注册模式并入 `host_permissions`（仍严格限定 7 个学习平台，无 `<all_urls>`）。

#### 测试
- 构建产物断言更新：manifest 无静态 content_scripts、permissions 含 scripting、host_permissions 限定 dashscope + 7 平台域名、可选主机权限不含 `<all_urls>`。

#### 兼容性
- 升级后扩展重启即自动按默认（全开）完成注册；`persistAcrossSessions` 保证浏览器重启后注册保留。

## [1.7.0] - 2026-09-11

### 阶段三（下）：E1 流式输出

#### 新增
- **流式生成**：background 改用 `streamObject`，模型生成过程中把部分结果（answer/explanation）通过 `STREAM_DELTA` 消息**定向推送**到发起请求的标签页，面板实时渐进渲染——首字可见时间大幅提前。
- 面板新增流式态：骨架（题目/答案/解析占位）→ 增量填充 → 完整结果（或错误态），三种状态平滑过渡；缓存/题库命中时响应即时覆盖骨架，无感知。

#### 可靠性
- 流式失败（供应商不支持流式/网络中断）自动**回退非流式管线**（fetchAnswerWithRetry，含重试）；认证/参数类 4xx（非 429）不回退直接上抛——与非流式语义一致。
- 增量推送定向到 sender 标签页（`sender.tab.id`），不影响其他标签页；页面关闭场景静默丢弃。

## [1.6.0] - 2026-09-11

### 阶段三（中）：B1 供应商统一 AI SDK

#### 变更
- **接入 Vercel AI SDK v7**（`ai` + `@ai-sdk/openai-compatible` + `zod`），所有供应商统一走 OpenAI 兼容协议：
  - 供应商预设：通义千问（DashScope compatible-mode）/ DeepSeek / Moonshot Kimi / 自定义端点——新增供应商从"写一天代码"降为"一条预设配置"；
  - **generateObject + Zod 结构化输出**取代正则首道解析，模型输出格式由 schema 约束；失败自动回退 `generateText` + 既有解析链（answer-parse），认证/参数类 4xx（非 429）错误不回退、直接向上抛；
  - 重试交由 SDK 内置指数退避；请求 90s 超时（AbortSignal）；
  - 视觉链路改为 AI SDK image part（dataURL 自动转 image_url），qwen/deepseek/moonshot 均可配置视觉模型。
- **设置迁移**：`apiType/customEndpoint/customModel` → `providerId/baseUrl/modelName`（旧值自动迁移，无感升级）；模型名称对所有供应商通用（留空用预设默认）。

#### 新增
- **`optional_host_permissions`**：DeepSeek / Moonshot / OpenRouter / 本地端点（localhost）域名不再进安装时权限，选择对应供应商后**保存时运行时请求授权**，拒绝则中断保存并提示——安装时权限面保持最小。
- options 页：供应商下拉、自定义 baseURL 区块、通用模型名覆盖。

#### 测试
- providers 测试重写为 **mock fetch 注入真实 AI SDK 管线**（结构化输出成功/视觉请求形态/回退链/401 传播/双重失败），单元测试 112 → **111 个**（旧 HTTP mock 用例合并）。

## [1.5.0] - 2026-09-11

### 阶段三（中）：B2 Shadow DOM 侧边面板

#### 变更
- **结果展示迁移至 Shadow DOM 面板**（core/panel.ts）：
  - 面板 DOM 与样式全部位于 shadow root 内，**与目标站样式完全隔离**，不再依赖 `!important` 堆叠对抗页面样式；
  - 固定定位（默认右上角），**表头可拖拽**（坐标夹取到视口内，防拖丢）、**可折叠**为小浮标；
  - 面板内容：题目 / 答案 / 解析 / 来源，低置信琥珀色警告与"视觉识别"徽标随结果展示；
  - 操作按钮：保存到题库 / 答案有误（错题本）/ 重新识别——与旧解析框语义一致；
  - 单实例：重复 show 更新内容并重置按钮状态；插件禁用/清除时面板一并隐藏。
- **移除追加式解析框**：`assets/content.css` 清理解析框相关样式（保留 toast 与选项高亮）；MutationObserver 自身节点过滤同步加入面板 host。

#### 测试
- 新增拖拽夹取逻辑单测 5 项（边界/越界/超宽面板），单元测试 108 → **113 个**。

## [1.4.0] - 2026-09-11

### 阶段三（上）：A2 学习闭环（错题本 + 题库管理 + 间隔复习）

> 阶段三其余项（B1 供应商统一 / B2 Shadow DOM 面板 / E1 流式 / F5 opt-in）为结构性重构，将作为下一轮独立改造，避免与 A2 混合引入回归。

#### 新增
- **「答案有误」反馈**：页面解析框新增反馈按钮，一键计入错题本（core SAVE_TO_BANK 通道扩展 `feedback` 字段）。
- **题库管理页（bank.html）**：
  - 统计概览：总数 / 错题数 / 今日复习数
  - 搜索（题干或答案）+ 三视图筛选（全部 / 错题本 / 今日复习）
  - 错题本工作流：更正答案（inline prompt）→ 确认正确后移出错题本
  - 复习操作：到期条目「记住 ✓」（进入下一轮）/「忘记」（回到第 1 轮）
  - 导出 JSON / CSV（UTF-8 BOM，Excel 友好）、清空题库（二次确认）
- **间隔复习（艾宾浩斯）**：轮次间隔 1/2/4/7/15 天（core/review.ts 纯函数调度）；popup 显示"今日待复习 N 题"，点击直达管理页；options 页新增题库管理入口。

#### 变更
- BankEntry 扩展 `feedback`（correct/wrong）与复习进度（reviewStage/lastReviewedAt）；重复保存同一题保留复习进度，标记有误时进度归零。

#### 测试
- 单元测试 85 → **108 个**：复习调度 8 项（间隔/到期边界/阶段推进）、题库存储 15 项（fake-indexeddb：相似度命中/反馈/复习推进全程/导出转义/清空）。

## [1.3.0] - 2026-09-11

### 阶段二：识别能力与可信度（UPGRADE_PLAN A1 / A3 / D1）

#### 新增
- **A1 多模态识图（图片题支持）**：
  - 题干 DOM 文本过短（疑似图片题）时，自动截图（JPEG q0.85，控制体积）发送给视觉模型；
  - qwen 走 DashScope `multimodal-generation` 端点（`qwen-vl-plus`，模型名可配置）；custom 走 OpenAI `image_url` 格式；
  - 多模态响应的 content 分段数组已做归一化解析；
  - 视觉链路失败或未配置时回退本地 Tesseract OCR（原行为），OCR 仅在无 API 时兜底；
  - options 页新增「启用图片题视觉识别」开关与「视觉模型名称」配置（默认开启，仅图片题触发）。
- **A3 答案自校验**：API 返回后本地核对答案与选项一致性（字母匹配 + 内容匹配，支持多选字母串）；不一致标记低置信，解析框显示琥珀色"⚠️ 答案与选项匹配度存疑，仅供参考"警告、popup 显示角标——不静默丢弃。校验逻辑抽为纯函数 core/answer-check.ts。

#### 性能（D1 识别热路径）
- 启发式扫描上限 600 元素：无限滚动等超大页面下单次识别开销恒定；
- 检测结果 3 秒 TTL 正向缓存（题干文本每次从元素重新提取，仅省选择器/扫描开销）。

#### 测试
- 单元测试 70 → **85 个**：答案一致性校验 13 项（字母/内容/多选/判断题/空值）、视觉链路 2 项（qwen 多模态端点与分段解析、OpenAI image_url 格式）。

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
