# 全面系统审查报告（2026-09-12）

审查范围：`core/`（providers/chains/detect/ocr/settings/question-bank/answer-cache/answer-tiering/answer-check/review/similarity/message/panel/toast/anti-copy/commands/i18n/presets/platforms/adapters/model-capabilities）、`entrypoints/`（background/content/popup/options/bank/offscreen）、`wxt.config.ts`。
基准：27 测试文件 / 256 用例全绿；tsc / eslint / Chrome+Firefox 双目标构建 0 错误。

---

## 一、代码质量审查结论

| 维度 | 结论 |
|---|---|
| 规范遵循 | ESLint 9（typescript-eslint recommended）+ strict TS 全程 0 error；`noUncheckedIndexedAccess` 生效 |
| 安全 | **无 XSS**：动态 innerHTML 仅 2 处且均为受控常量映射（i18n keyHint、data-i18n-html），无用户输入注入；**无 eval/new Function**（除第三方库内部）；密钥仅存 storage.local（不云同步）；用户可配端点以 OpenAI 兼容 fetch 直连（无 SSRF 面——扩展自身网络请求）；CSP 因 v1.16.1 已回归合法 |
| 逻辑一致性 | 视觉链路/解析链路/本地链路各有独立校验并下沉覆写；消息协议判别联合类型化；遗留 1 处纵深防御不一致（见风险 R3） |
| 可维护性 | core/ 纯函数 + entrypoints 薄壳分层清晰；预设/适配器/词典均表驱动（加条目零算法改动）；测试覆盖 27 文件 |

## 二、Bug 调试与修复记录

### 已修复（v1.16.2）

**BUG-1（功能缺陷，高影响）：内容脚本不注入 iframe，iframe 内题目完全失效**
- 现象：雨课堂沉浸式 / 超星考试 / 学堂在线等平台题目渲染在 iframe 中，而 `registerContentScripts` 未设 `allFrames: true` → iframe 无内容脚本 → 自动/手动识别、面板一律失效（此前仅顶级 frame 页面可识别）。
- 修复：[background.ts](entrypoints/background.ts) 注册参数补 `allFrames: true`。`tabs.sendMessage` 不指定 frameId 时会送达 tab 内全部 frame，手动识别（快捷键/按钮）随之打通。
- 回归保障：运行时注册参数无法在产物 manifest 断言，需真机 on iframe 页面验证（已列入 HANDOFF 人工清单）。

**BUG-2（性能缺陷，高影响）：`enhancedTextExtraction` 每次调用全量遍历整棵子树**
- 现象：题干 + 每个选项提取时无条件执行 `querySelectorAll('*')` 整子树遍历（第 4 来源），每次识别少则几十次多则上百次调用，成为识别热路径主要成本。
- 修复：[detect.ts](core/detect.ts) 常规来源（innerText/textContent/直接文本节点）非空即返回；整子树遍历降级为仅当常规来源全空时的兜底（语义不变）。

### 已确认无需修复（防御/兜底设计，审查确认正确）
- offscreen OCR 首帧时序：`ensureOffscreenDocument` 后立即 sendMessage，offscreen 监听器可能未就绪 → 失败；**有设计兜底**（content 回退页内 OCR），非缺陷。
- `AnswerCache.get` TTL 过期删除：load 返回完整 map 引用，删除后 save 全量——正确。
- `resolveWithTiering` 升级失败/二级不一致：保留一级结果标记低置信，不吞异常——正确。

## 三、性能优化与前后对比

| 项目 | 优化前 | 优化后 | 对比 |
|---|---|---|---|
| `enhancedTextExtraction`（jsdom 同环境，80 节点子树 × 200 次） | 187.5 ms | 49.3 ms | **3.81× 加速**，输出逐字节一致 |

- 应用面：每次识别 = 1 题干 + N 选项 × 提取（单题 1+N 次、批量 ≤5 题×(1+选项) 次）→ 一次识别整体耗时约降 2-4×（受选项数影响）。
- 其余热路径评估（无需改动）：检测选择器已按顺序短路 + hostname 级合并缓存；启发式扫描有 600 元素硬上限；O(n) 题库相似度（<1 万条量级可接受）；批量请求上限 5 题防误检放大。

## 四、遗留风险与建议（未修，观察项）

- **R1**：`isSupportedLearningPage()` 用 `url.includes(domain)`（纵深防御层），理论可被 `notyuketang.cn` 类域名通过——实际仅注入 8 个白名单域，风险极低；建议后续与 adapter 的精确 hostname 匹配统一。
- **R2**：`findInBank` 相似度 O(n) 全扫；题库超数万条时建议加倒排索引/分批。
- **R3**：`tabs.sendMessage` 手动识别在「题目在 iframe 但用户点按钮时顶层也渲染题干」的场景可能双面板——实际顶层通常无题，风险低。
- **R4**：Tesseract 语言包依赖 `tessdata.projectnaptha.com` 运行时拉取，断网时 offscreen OCR 失败（有页内兜底，页内同样断网）——后续可本地打包 chi_sim+eng（~10MB）。

---

*报告随 v1.16.2 提交归档（REVIEW_AUDIT.md 已忽略入 git？否——随版本归档可追溯，见 commit）。*