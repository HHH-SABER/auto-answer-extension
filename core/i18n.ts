/**
 * E3：i18n（zh/en）。
 * - 手写词典（非 chrome.i18n JSON）：类型安全、键位齐平可测试、支持占位符 {0} {1}
 * - 语言解析：browser.i18n.getUILanguage → navigator.language → zh 兜底
 * - setLocaleOverride：测试/特殊场景强制语言
 * - applyI18n：静态 HTML 的 data-i18n（textContent）/ data-i18n-placeholder / data-i18n-html 批量套用
 *
 * 范围（v1.16.0）：panel / popup / options 静态与动态文案、content toast。
 * 暂不翻译：模型能力行（formatCapabilityLine）与视觉接入状态（getVisionStatus，与 core 逻辑测试强耦合）、
 * 供应商名/题库管理页（bank）。见 CHANGELOG v1.16.0。
 */
import { browser } from 'wxt/browser';

export type Locale = 'zh' | 'en';

let localeOverride: Locale | null = null;

/** 测试/特殊场景强制语言；传 null 恢复自动解析 */
export function setLocaleOverride(locale: Locale | null): void {
  localeOverride = locale;
}

export function resolveLocale(lang: string | undefined | null): Locale {
  return lang?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function getLocale(): Locale {
  if (localeOverride) return localeOverride;
  try {
    const ui = browser.i18n?.getUILanguage?.();
    if (ui) return resolveLocale(ui);
  } catch {
    // polyfill 不可用时继续
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.language) {
      return resolveLocale(navigator.language);
    }
  } catch {
    // ignore
  }
  return 'zh';
}

const zh = {
  // ---- panel（Shadow DOM 侧边面板） ----
  'panel.title': '题库助手',
  'panel.collapsedTitle': '题库助手（已折叠）',
  'panel.collapseTip': '折叠/展开',
  'panel.closeTip': '关闭',
  'panel.qLabel': '题目',
  'panel.aLabel': '答案',
  'panel.eLabel': '解析',
  'panel.noExplanation': '（无解析）',
  'panel.lowConfidence': '⚠️ 答案与选项匹配度存疑，仅供参考',
  'panel.source': '来源: {0}',
  'panel.unknownSource': '未知',
  'panel.visionBadge': '视觉识别',
  'panel.save': '保存到题库',
  'panel.saved': '已保存 ✓',
  'panel.reportWrong': '答案有误',
  'panel.wrongRecorded': '已记入错题本 ✓',
  'panel.rerun': '重新识别',
  'panel.processing': '处理中…',
  'panel.actionFailed': '{0}失败，点击重试',
  'panel.imageOnly': '（图片题，内容见截图）',
  'panel.generating': '生成中…',
  'panel.generatingVision': '视觉模型生成中…',
  'panel.generateFailed': '生成失败',
  'panel.batchHint': '本页共 {0} 题，已解析 {1} 题（批量请求）',
  'panel.batchMiss': '未解析出答案',
  'panel.batchDoubt': '{0}（存疑）',

  // ---- content toast ----
  'toast.recognizing': '正在识别题目…',
  'toast.noQuestion': '未检测到有效题目',
  'toast.imageDetected': '题目疑似图片，使用视觉模型识别…',
  'toast.encryptedFont': '检测到页面字体加密，已改用截图识别…',
  'toast.fontDecoded': '已还原加密字体的题目文字',
  'toast.noQuestionContent': '未检测到有效题目内容',
  'toast.recent': '该题目刚处理过，请稍后再试',
  'toast.recentBatch': '本页题目刚处理过，请稍后再试',
  'toast.answerReady': '已获取解析 ✓',
  'toast.batchDone': '批量解析完成 ✓',
  'toast.enabled': '题库助手已启用',
  'toast.disabled': '题库助手已禁用',
  'toast.pluginDisabled': '插件当前已禁用（Alt+S 可开启）',

  // ---- popup ----
  'popup.title': '智能题库助手',
  'popup.ready': '就绪',
  'popup.welcome': '欢迎使用',
  'popup.enableToggle': '启用插件',
  'popup.currentQuestion': '当前题目',
  'popup.answerSection': '答案与解析',
  'popup.noAnswerYet': '尚未识别到题目，或无法找到答案。',
  'popup.tryManualPrefix': '尝试手动点击',
  'popup.rerun': '"重新识别"',
  'popup.configApiSuffix': '以获得更强解析能力。',
  'popup.configApi': '配置API',
  'popup.or': '，或',
  'popup.rerunBtn': '重新识别',
  'popup.settingsBtn': '设置',
  'popup.enabled': '插件已启用',
  'popup.disabled': '插件已禁用',
  'popup.toggleFailed': '切换失败',
  'popup.rerunning': '正在重新识别...',
  'popup.unsupportedPage': '当前页面不受支持（仅学习平台可用）',
  'popup.processing': '正在处理: {0}...',
  'popup.answerFound': '已找到答案 ({0})',
  'popup.footerAnswer': '答案: {0}',
  'popup.noAnswer': '未找到答案',
  'popup.batchQuestion': '本页 {0} 题（批量）',
  'popup.error': '错误: {0}',
  'popup.dueReview': '今日待复习 {0} 题 · 点击打开题库管理',
  'popup.answerLabel': '答案:',
  'popup.explainLabel': '解析:',
  'popup.source': '来源: {0}',
  'popup.lowConfidence': '⚠️ 答案与选项匹配度存疑，仅供参考',

  // ---- options：静态结构 ----
  'options.title': '智能题库助手',
  'options.subtitle': '学习辅助 · 答案与解析参考',
  'options.section.parse': '解析设置',
  'options.parse.desc': '选择模型供应商并填写密钥，识别题目后给出答案与解析',
  'options.api.enable': '启用 API 解析',
  'options.api.enableDesc': '关闭后仅使用本地题库与 OCR 兜底',
  'options.provider.label': '解析供应商',
  'options.provider.note':
    '首次保存时会请求对应域名的访问授权；模型是否支持图片以「模型名称」旁的实时判定为准',
  'options.custom.baseUrl.label': '自定义 baseURL',
  'options.custom.baseUrl.placeholder': 'https://example.com/v1',
  'options.custom.baseUrl.note': 'OpenAI 兼容 baseURL（不含 /chat/completions）',
  'options.model.label': '模型名称',
  'options.model.placeholder': '留空使用预设默认（如 qwen-max / deepseek-chat）',
  'options.apiKey.label': 'API 密钥',
  'options.apiKey.placeholder': '请输入您的API密钥',
  'options.apiKey.localNote':
    '注意: 密钥仅保存在本机浏览器（storage.local），不随账号云同步，也不会上传到任何服务器。',
  'options.tiered.title': '分级模型',
  'options.tiered.recommend': '推荐',
  'options.tiered.desc': '日常用便宜模型，答案与选项不匹配时自动升级强模型重答；自定义/本地供应商不支持',
  'options.localDb.title': '本地题库',
  'options.localDb.desc': '历史题目快速匹配，命中后无需调用 API',
  'options.section.vision': '视觉模型 API',
  'options.vision.desc': '题干为图片时截图发给视觉模型识别；可与解析供应商解耦',
  'options.vision.enable': '图片题视觉识别',
  'options.vision.enableDesc': '仅图片题触发；关闭后图片题回退到本地 OCR',
  'options.vision.independent': '独立视觉 API',
  'options.vision.independentDesc': '解析模型无多模态能力（如 DeepSeek）时，用另一家供应商识图',
  'options.vision.provider.label': '视觉供应商',
  'options.vision.custom.label': '视觉 baseURL',
  'options.vision.key.label': '视觉 API 密钥',
  'options.vision.key.placeholder': '该视觉供应商的密钥',
  'options.vision.key.localNote': '注意: 密钥仅保存在本机浏览器（storage.local），不随账号云同步',
  'options.vision.model.label': '视觉模型名称',
  'options.vision.model.placeholder': '如 qwen-vl-plus / glm-4.6v-flash',
  'options.vision.model.note': '跟随解析供应商/独立接入时，留空使用预设',
  'options.section.local': '本地模型接入',
  'options.local.desc':
    '接入本地部署的 OpenAI 兼容服务（Ollama / LM Studio / vLLM 等），无需 API 密钥；开启后优先于云供应商',
  'options.localParse.title': '本地解析模型',
  'options.localParse.desc': '文字题由本地模型解析',
  'options.localParse.endpoint.label': '本地解析端点',
  'options.localParse.endpoint.placeholder': 'http://127.0.0.1:11434/v1（Ollama）',
  'options.localParse.model.label': '解析模型名',
  'options.localParse.model.placeholder': '如 qwen2.5:7b / deepseek-r1:8b',
  'options.localVision.title': '本地视觉模型',
  'options.localVision.desc': '图片题由本地模型识别（优先于独立视觉 API）',
  'options.localVision.endpoint.label': '本地视觉端点',
  'options.localVision.endpoint.placeholder': 'http://127.0.0.1:11434/v1',
  'options.localVision.model.label': '本地视觉模型名',
  'options.localVision.model.placeholder': '如 qwen2.5vl:7b / minicpm-v:8b',
  'options.testBtn': '测试连接',
  'options.section.agent': '本地 Agent',
  'options.agent.desc': '云端 API 不可用或未配置时，自动切换到本机 Agent 服务获取答案',
  'options.agent.enable': '启用本地 Agent',
  'options.agent.enableDesc': '默认关闭；开启后按下方策略参与答题',
  'options.agent.mode.label': '切换策略',
  'options.agent.mode.fallback': '云端优先，失败降级到本地',
  'options.agent.mode.preferred': '本地优先，失败回退云端',
  'options.agent.mode.only': '仅使用本地 Agent',
  'options.agent.transport.label': '通信方式',
  'options.agent.transport.http': 'HTTP + SSE',
  'options.agent.transport.ws': 'WebSocket',
  'options.agent.endpoint.label': 'Agent 端点',
  'options.agent.endpoint.placeholder': 'http://127.0.0.1:8765',
  'options.agent.token.label': '访问令牌（可选）',
  'options.agent.token.placeholder': '留空表示不鉴权',
  'options.agent.token.localNote': '令牌仅保存在本机浏览器（storage.local），不随账号云同步',
  'options.agent.test': '测试连接',
  'options.agent.testing': '正在探测…',
  'options.agent.testOk': '已连接 {0}（{1}ms）',
  'options.agent.testFail': '连接失败：{0}',
  'options.agent.wsUnsupported': '当前浏览器不支持 WebSocket 传输（需 Chrome MV3）',
  'source.localAgent': '本地 Agent',
  'options.section.video': '视频控制',
  'options.video.desc': '倍速播放、播完自动连播下一节、切标签页不暂停',
  'options.video.enable': '启用视频控制',
  'options.video.enableDesc': '仅对学习平台视频页生效',
  'options.video.rate.label': '默认倍速',
  'options.video.autoNext': '播完自动连播下一节',
  'options.video.autoNextDesc': '自动点击播放器或课程目录中的「下一节」',
  'options.video.keepPlaying': '切标签页不暂停',
  'options.video.keepPlayingDesc': '拦截站点在页面不可见时的自动暂停；手动暂停仍然有效',
  'options.video.resume': '跨页面进度续播',
  'options.video.resumeDesc': '整页跳转后自动回到原播放进度（浏览器不允许跨文档保活，此为可用替代）',
  'options.video.overlay': '显示页面内控制条',
  'options.video.overlayDesc': '视频右下角浮动控制条，可拖拽与折叠',
  'options.section.platforms': '平台注入管理',
  'options.platforms.desc': '控制内容脚本注入到哪些学习平台；关闭后立即生效（已打开的页面需刷新）',
  'options.section.bank': '题库与数据',
  'options.bank.link': '打开题库管理 →',
  'options.bank.desc': '搜索条目、错题本更正答案、今日复习、导出 JSON/CSV',
  'options.data.label': '数据说明',
  'options.data.text':
    '所有数据（设置、本地题库、答案缓存）仅保存在本机浏览器（IndexedDB 与 chrome.storage），不经过任何服务器，不上传、不收集你的答题数据与个人信息。唯一的网络请求是：解析题目时，把题目文本发送给你自己配置的模型服务商。',
  'options.boundary.label': '使用边界',
  'options.boundary.text':
    '本工具仅提供答案与解析，供学习参考，不自动填写、不自动提交。请合理使用，并遵守所在平台的考试规则与诚信要求。',
  'options.shortcuts.label': '快捷键',
  'options.shortcut.rerun': '重新识别',
  'options.shortcut.toggle': '启用/禁用',
  'options.shortcuts.modify': '可在 chrome://extensions/shortcuts 修改',
  'options.save': '保存设置',

  // ---- options：动态状态 ----
  'options.saved': '设置已保存',
  'options.authFailed': '授权未完成: {0}',
  'options.warning.noModel': '警告: 未配置任何可用的解析模型（云密钥或本地解析端点），API功能将无法使用',
  'options.bankSize': '当前本地题库：{0} 条',
  'options.platform.enabled': '{0} 已启用注入',
  'options.platform.disabled': '{0} 已停用注入',
  'options.model.customRequired': '请填写模型名（自定义供应商必填）',
  'options.model.useDefault': '未填写，使用默认 {0}',
  'options.vision.noPresets': '该视觉供应商无预设视觉模型',
  'options.vision.customRequired': '未填写视觉模型名（自定义视觉供应商必填）',
  'options.vision.followCustomRequired': '未填写视觉模型名（自定义供应商需显式填写）',
  'options.vision.noPresetsFallback': '该供应商无预设视觉模型，图片题走本地 OCR',
  'options.vision.hint': '；图片题请在下方「视觉模型 API」接入',
  'options.keyHint.qwen':
    '获取通义千问API密钥: <a href="https://dashscope.console.aliyun.com/overview" target="_blank" rel="noreferrer">DashScope 控制台</a>',
  'options.keyHint.deepseek':
    '获取 DeepSeek API密钥: <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer">DeepSeek 开放平台</a>',
  'options.keyHint.moonshot':
    '获取 Kimi API密钥: <a href="https://platform.moonshot.cn/console/api-keys" target="_blank" rel="noreferrer">Moonshot 开放平台</a>',
  'options.keyHint.glm':
    '获取智谱 API密钥: <a href="https://open.bigmodel.cn/usercenter/apikeys" target="_blank" rel="noreferrer">BigModel 控制台</a>',
  'options.keyHint.custom': '自定义供应商的密钥由你的服务提供方发放',

  // ---- 供应商/链路来源标注（chains.ts / presets.ts 共用） ----
  'provider.localParse': '本地解析模型',
  'provider.localVision': '本地视觉模型',
  'provider.thirdParty': '第三方API',
  'provider.qwen': '通义千问',
  'provider.deepseek': 'DeepSeek',
  'provider.moonshot': 'Moonshot Kimi',
  'provider.glm': '智谱 GLM',
  'provider.option.qwen': '通义千问（DashScope）',
  'provider.option.deepseek': 'DeepSeek',
  'provider.option.moonshot': 'Moonshot Kimi',
  'provider.option.glm': '智谱 GLM（BigModel）',
  'provider.option.custom': '自定义（OpenAI 兼容）',

  // ---- 平台名（options 平台注入管理列表） ----
  'platform.name.yuketang': '雨课堂（yuketang）',
  'platform.name.rainclassroom': '雨课堂（rainclassroom）',
  'platform.name.xuetangx': '学堂在线',
  'platform.name.zhihuishu': '智慧树',
  'platform.name.icourse163': '中国大学MOOC',
  'platform.name.chaoxing': '超星学习通',
  'platform.name.imooc': '慕课网',
  'platform.name.study163': '网易云课堂',
  'platform.name.bilibili': '哔哩哔哩',

  // ---- 模型能力行（model-capabilities.ts formatCapabilityLine） ----
  'model.cap.ok': '✓ {0}：多模态模型{1}',
  'model.cap.okHeuristic': '✓ {0}：疑似多模态（名称含视觉特征）',
  'model.cap.textOnly': '✗ {0}：纯文本模型{1}',
  'model.cap.textOnlyVision': '✗ {0}：纯文本模型，图片题将失败{1}',
  'model.cap.unknown': '？{0}：未收录，无法自动判定（若实际支持图片请忽略此提示）',

  // ---- 视觉接入状态（chains.ts getVisionStatus） ----
  'vision.status.ok': '视觉API已接入：{0} {1}',
  'vision.status.okIndependent': '视觉API已接入：{0} {1}（独立）',
  'vision.status.okNative': '原生多模态模型无需接入视觉模型（当前：{0} {1}）',
  'vision.status.okShared': '视觉API已接入：第三方API（与解析共用端点）',
  'vision.status.warnLocalIncomplete': '本地视觉模型配置不完整（端点与模型名必填）',
  'vision.status.warnIndependentCustom': '独立视觉API配置不完整（自定义需填 baseURL、模型名与密钥）',
  'vision.status.warnIndependentKey': '独立视觉API配置不完整（供应商密钥未填写）',
  'vision.status.warnCustomNoModel': '自定义供应商未配置视觉模型名称，图片题将使用本地OCR',
  'vision.status.warnNoVision': '使用无多模态模型不接入视觉模型API无法使用，请接入独立视觉API或本地视觉模型',

  // ---- 来源标注后缀（chains.ts sourceLabel） ----
  'chain.suffix.vision': '（视觉）',
  'chain.suffix.strong': '·强模型',

  // ---- 题库管理页（bank） ----
  'bank.title': '题库管理',
  'bank.statTotal': '总数 {0}',
  'bank.statWrong': '错题 {0}',
  'bank.statDue': '今日复习 {0}',
  'bank.searchPlaceholder': '搜索题目或答案…',
  'bank.filterAll': '全部',
  'bank.filterWrong': '错题本',
  'bank.filterDue': '今日复习',
  'bank.exportJson': '导出 JSON',
  'bank.exportCsv': '导出 CSV',
  'bank.clear': '清空题库',
  'bank.footer': '数据仅保存在本机浏览器 · 导出文件请自行妥善保管',
  'bank.answerPrefix': '答案: {0}',
  'bank.badgeWrong': '错题',
  'bank.badgeCorrect': '已确认',
  'bank.badgeDue': '今日复习（第 {0} 轮）',
  'bank.opFix': '更正答案',
  'bank.opConfirm': '确认正确',
  'bank.opMarkWrong': '标记答案有误',
  'bank.opRemember': '记住 ✓',
  'bank.opForget': '忘记',
  'bank.opDelete': '删除',
  'bank.promptAnswer': '输入正确答案：',
  'bank.confirmDelete': '确定删除该条目？',
  'bank.confirmClear': '确定清空全部题库？此操作不可恢复。',
  'bank.cleared': '题库已清空',
  'bank.cancelled': '已取消',
  'bank.opFailed': '操作失败: {0}',
  'bank.empty': '题库为空。在页面解析框点击「保存到题库」即可沉淀答案。',
  'bank.emptyFiltered': '没有符合条件的条目。',
  'bank.filenamePrefix': '题库',
};

export type MessageKey = keyof typeof zh;

const en: Record<MessageKey, string> = {
  'panel.title': 'Question Bank Assistant',
  'panel.collapsedTitle': 'Assistant (collapsed)',
  'panel.collapseTip': 'Collapse/Expand',
  'panel.closeTip': 'Close',
  'panel.qLabel': 'Question',
  'panel.aLabel': 'Answer',
  'panel.eLabel': 'Explanation',
  'panel.noExplanation': '(no explanation)',
  'panel.lowConfidence': '⚠️ Answer does not clearly match the options — for reference only',
  'panel.source': 'Source: {0}',
  'panel.unknownSource': 'Unknown',
  'panel.visionBadge': 'Vision',
  'panel.save': 'Save to bank',
  'panel.saved': 'Saved ✓',
  'panel.reportWrong': 'Wrong answer',
  'panel.wrongRecorded': 'Added to wrong-answer book ✓',
  'panel.rerun': 'Re-scan',
  'panel.processing': 'Working…',
  'panel.actionFailed': '{0} failed, click to retry',
  'panel.imageOnly': '(image question, see screenshot)',
  'panel.generating': 'Generating…',
  'panel.generatingVision': 'Vision model generating…',
  'panel.generateFailed': 'Generation failed',
  'panel.batchHint': '{0} questions on this page, {1} resolved (batch request)',
  'panel.batchMiss': 'No answer resolved',
  'panel.batchDoubt': '{0} (doubtful)',

  'toast.recognizing': 'Scanning question…',
  'toast.noQuestion': 'No valid question detected',
  'toast.imageDetected': 'Image question detected, using vision model…',
  'toast.encryptedFont': 'Encrypted page font detected, switching to screenshot recognition…',
  'toast.fontDecoded': 'Decrypted the page font and restored the question text',
  'toast.noQuestionContent': 'No valid question content detected',
  'toast.recent': 'This question was just handled, please wait',
  'toast.recentBatch': 'This page was just handled, please wait',
  'toast.answerReady': 'Explanation ready ✓',
  'toast.batchDone': 'Batch parsing done ✓',
  'toast.enabled': 'Assistant enabled',
  'toast.disabled': 'Assistant disabled',
  'toast.pluginDisabled': 'Assistant is disabled (Alt+S to enable)',

  'popup.title': 'Question Bank Assistant',
  'popup.ready': 'Ready',
  'popup.welcome': 'Welcome',
  'popup.enableToggle': 'Enable assistant',
  'popup.currentQuestion': 'Current question',
  'popup.answerSection': 'Answer & explanation',
  'popup.noAnswerYet': 'No question detected, or unable to find an answer.',
  'popup.tryManualPrefix': 'Try clicking',
  'popup.rerun': '"Re-scan"',
  'popup.configApiSuffix': 'for stronger parsing.',
  'popup.configApi': 'Configure API',
  'popup.or': ', or ',
  'popup.rerunBtn': 'Re-scan',
  'popup.settingsBtn': 'Settings',
  'popup.enabled': 'Assistant enabled',
  'popup.disabled': 'Assistant disabled',
  'popup.toggleFailed': 'Toggle failed',
  'popup.rerunning': 'Re-scanning...',
  'popup.unsupportedPage': 'Page not supported (learning platforms only)',
  'popup.processing': 'Processing: {0}...',
  'popup.answerFound': 'Answer found ({0})',
  'popup.footerAnswer': 'Answer: {0}',
  'popup.noAnswer': 'No answer found',
  'popup.batchQuestion': '{0} questions on this page (batch)',
  'popup.error': 'Error: {0}',
  'popup.dueReview': '{0} due for review today · click to open bank',
  'popup.answerLabel': 'Answer:',
  'popup.explainLabel': 'Explanation:',
  'popup.source': 'Source: {0}',
  'popup.lowConfidence': '⚠️ Answer does not clearly match the options — for reference only',

  'options.title': 'Question Bank Assistant',
  'options.subtitle': 'Learning aid · Answer & explanation reference',
  'options.section.parse': 'Parsing',
  'options.parse.desc': 'Pick a model provider, fill in the key; detected questions get answers & explanations',
  'options.api.enable': 'Enable API parsing',
  'options.api.enableDesc': 'When off, only local bank and OCR fallback are used',
  'options.provider.label': 'Parsing provider',
  'options.provider.note':
    'First save requests host permission for the provider; image support is judged live next to "Model name"',
  'options.custom.baseUrl.label': 'Custom baseURL',
  'options.custom.baseUrl.placeholder': 'https://example.com/v1',
  'options.custom.baseUrl.note': 'OpenAI-compatible baseURL (without /chat/completions)',
  'options.model.label': 'Model name',
  'options.model.placeholder': 'Empty = preset default (e.g. qwen-max / deepseek-chat)',
  'options.apiKey.label': 'API key',
  'options.apiKey.placeholder': 'Enter your API key',
  'options.apiKey.localNote':
    'Note: keys are stored in this browser only (storage.local), never synced or uploaded.',
  'options.tiered.title': 'Tiered models',
  'options.tiered.recommend': 'Recommended',
  'options.tiered.desc': 'Cheap model daily; auto-upgrades to a strong model when the answer mismatches. Not for custom/local providers',
  'options.localDb.title': 'Local question bank',
  'options.localDb.desc': 'Fast matching for seen questions, no API call on hit',
  'options.section.vision': 'Vision model API',
  'options.vision.desc': 'Image questions are screenshotted for a vision model; decoupled from the parsing provider',
  'options.vision.enable': 'Vision for image questions',
  'options.vision.enableDesc': 'Image questions only; falls back to local OCR when off',
  'options.vision.independent': 'Independent vision API',
  'options.vision.independentDesc': 'When the parsing model lacks vision (e.g. DeepSeek), use another provider',
  'options.vision.provider.label': 'Vision provider',
  'options.vision.custom.label': 'Vision baseURL',
  'options.vision.key.label': 'Vision API key',
  'options.vision.key.placeholder': "Key of that vision provider",
  'options.vision.key.localNote': 'Note: keys are stored in this browser only (storage.local), never synced',
  'options.vision.model.label': 'Vision model name',
  'options.vision.model.placeholder': 'e.g. qwen-vl-plus / glm-4.6v-flash',
  'options.vision.model.note': 'Leave empty to use the preset for the follow/independent provider',
  'options.section.local': 'Local models',
  'options.local.desc':
    'Connect local OpenAI-compatible servers (Ollama / LM Studio / vLLM…), no API key needed; takes priority over cloud providers',
  'options.localParse.title': 'Local parsing model',
  'options.localParse.desc': 'Text questions are parsed locally',
  'options.localParse.endpoint.label': 'Local parsing endpoint',
  'options.localParse.endpoint.placeholder': 'http://127.0.0.1:11434/v1 (Ollama)',
  'options.localParse.model.label': 'Parsing model name',
  'options.localParse.model.placeholder': 'e.g. qwen2.5:7b / deepseek-r1:8b',
  'options.localVision.title': 'Local vision model',
  'options.localVision.desc': 'Image questions use the local model (priority over independent vision API)',
  'options.localVision.endpoint.label': 'Local vision endpoint',
  'options.localVision.endpoint.placeholder': 'http://127.0.0.1:11434/v1',
  'options.localVision.model.label': 'Local vision model name',
  'options.localVision.model.placeholder': 'e.g. qwen2.5vl:7b / minicpm-v:8b',
  'options.testBtn': 'Test connection',
  'options.section.agent': 'Local Agent',
  'options.agent.desc': 'Switch to a local agent service automatically when the cloud API is unavailable or unconfigured',
  'options.agent.enable': 'Enable local Agent',
  'options.agent.enableDesc': 'Off by default; once enabled it joins the answer pipeline per the policy below',
  'options.agent.mode.label': 'Switching policy',
  'options.agent.mode.fallback': 'Cloud first, fall back to local',
  'options.agent.mode.preferred': 'Local first, fall back to cloud',
  'options.agent.mode.only': 'Local Agent only',
  'options.agent.transport.label': 'Transport',
  'options.agent.transport.http': 'HTTP + SSE',
  'options.agent.transport.ws': 'WebSocket',
  'options.agent.endpoint.label': 'Agent endpoint',
  'options.agent.endpoint.placeholder': 'http://127.0.0.1:8765',
  'options.agent.token.label': 'Access token (optional)',
  'options.agent.token.placeholder': 'Leave empty for no auth',
  'options.agent.token.localNote': 'The token is stored in this browser only (storage.local), never synced',
  'options.agent.test': 'Test connection',
  'options.agent.testing': 'Probing…',
  'options.agent.testOk': 'Connected {0} ({1}ms)',
  'options.agent.testFail': 'Connection failed: {0}',
  'options.agent.wsUnsupported': 'WebSocket transport is not supported in this browser (Chrome MV3 required)',
  'source.localAgent': 'Local Agent',
  'options.section.video': 'Video control',
  'options.video.desc': 'Playback speed, auto-play next chapter, keep playing in background',
  'options.video.enable': 'Enable video control',
  'options.video.enableDesc': 'Applies to video pages on supported learning platforms',
  'options.video.rate.label': 'Default speed',
  'options.video.autoNext': 'Auto-play next chapter',
  'options.video.autoNextDesc': 'Clicks the next button in the player or chapter list when a video ends',
  'options.video.keepPlaying': 'Keep playing when tab is hidden',
  'options.video.keepPlayingDesc': 'Blocks site-level auto pause on visibility change; manual pause still works',
  'options.video.resume': 'Resume across page loads',
  'options.video.resumeDesc': 'Restores playback position after a full navigation (browsers cannot keep a document alive across navigations)',
  'options.video.overlay': 'Show in-page control bar',
  'options.video.overlayDesc': 'Floating bar at the bottom-right of the video, draggable and collapsible',
  'options.section.platforms': 'Platform injection',
  'options.platforms.desc': 'Choose which learning platforms get the content script; effective immediately (refresh open pages)',
  'options.section.bank': 'Bank & data',
  'options.bank.link': 'Open bank manager →',
  'options.bank.desc': 'Search entries, wrong-answer book, due reviews, export JSON/CSV',
  'options.data.label': 'Data note',
  'options.data.text':
    'All data (settings, bank, answer cache) stays in this browser (IndexedDB and chrome.storage). No server involved, nothing uploaded. The only network request sends the question text to the model provider you configured.',
  'options.boundary.label': 'Usage boundary',
  'options.boundary.text':
    'This tool only shows answers and explanations for study reference — it never auto-fills or submits. Use responsibly and follow your platform\'s rules.',
  'options.shortcuts.label': 'Shortcuts',
  'options.shortcut.rerun': 'Re-scan',
  'options.shortcut.toggle': 'Enable/disable',
  'options.shortcuts.modify': 'Editable at chrome://extensions/shortcuts',
  'options.save': 'Save settings',

  'options.saved': 'Settings saved',
  'options.authFailed': 'Authorization incomplete: {0}',
  'options.warning.noModel': 'Warning: no usable parsing model configured (cloud key or local endpoint), API parsing will not work',
  'options.bankSize': 'Local bank: {0} entries',
  'options.platform.enabled': '{0} injection enabled',
  'options.platform.disabled': '{0} injection disabled',
  'options.model.customRequired': 'Enter a model name (required for custom providers)',
  'options.model.useDefault': 'Empty, using default {0}',
  'options.vision.noPresets': 'This vision provider has no preset vision model',
  'options.vision.customRequired': 'Enter a vision model name (required for custom vision providers)',
  'options.vision.followCustomRequired': 'Enter a vision model name (required for custom providers)',
  'options.vision.noPresetsFallback': 'No preset vision model for this provider; image questions use local OCR',
  'options.vision.hint': '; configure a vision model under "Vision model API" below',
  'options.keyHint.qwen':
    'Get a Qwen API key: <a href="https://dashscope.console.aliyun.com/overview" target="_blank" rel="noreferrer">DashScope console</a>',
  'options.keyHint.deepseek':
    'Get a DeepSeek API key: <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer">DeepSeek platform</a>',
  'options.keyHint.moonshot':
    'Get a Kimi API key: <a href="https://platform.moonshot.cn/console/api-keys" target="_blank" rel="noreferrer">Moonshot platform</a>',
  'options.keyHint.glm':
    'Get a Zhipu API key: <a href="https://open.bigmodel.cn/usercenter/apikeys" target="_blank" rel="noreferrer">BigModel console</a>',
  'options.keyHint.custom': 'Custom provider keys come from your provider',

  'provider.localParse': 'Local parsing model',
  'provider.localVision': 'Local vision model',
  'provider.thirdParty': 'Third-party API',
  'provider.qwen': 'Qwen',
  'provider.deepseek': 'DeepSeek',
  'provider.moonshot': 'Moonshot Kimi',
  'provider.glm': 'Zhipu GLM',
  'provider.option.qwen': 'Qwen (DashScope)',
  'provider.option.deepseek': 'DeepSeek',
  'provider.option.moonshot': 'Moonshot Kimi',
  'provider.option.glm': 'Zhipu GLM (BigModel)',
  'provider.option.custom': 'Custom (OpenAI-compatible)',

  'platform.name.yuketang': 'Rain Classroom (yuketang)',
  'platform.name.rainclassroom': 'Rain Classroom (rainclassroom)',
  'platform.name.xuetangx': 'XuetangX',
  'platform.name.zhihuishu': 'Zhihuishu',
  'platform.name.icourse163': 'iCourse MOOC',
  'platform.name.chaoxing': 'Chaoxing',
  'platform.name.imooc': 'Imooc',
  'platform.name.study163': 'NetEase Cloud Classroom',
  'platform.name.bilibili': 'Bilibili',

  'model.cap.ok': '✓ {0}: multimodal model{1}',
  'model.cap.okHeuristic': '✓ {0}: likely multimodal (vision keywords in name)',
  'model.cap.textOnly': '✗ {0}: text-only model{1}',
  'model.cap.textOnlyVision': '✗ {0}: text-only model, image questions will fail{1}',
  'model.cap.unknown': '? {0}: not in database, cannot auto-detect (ignore if it supports images)',

  'vision.status.ok': 'Vision API ready: {0} {1}',
  'vision.status.okIndependent': 'Vision API ready: {0} {1} (independent)',
  'vision.status.okNative': 'Native multimodal model, no vision API needed (current: {0} {1})',
  'vision.status.okShared': 'Vision API ready: third-party API (shared endpoint)',
  'vision.status.warnLocalIncomplete': 'Local vision model config incomplete (endpoint & model name required)',
  'vision.status.warnIndependentCustom':
    'Independent vision API config incomplete (custom: baseURL, model & key required)',
  'vision.status.warnIndependentKey': 'Independent vision API config incomplete (provider key missing)',
  'vision.status.warnCustomNoModel':
    'Custom provider has no vision model name; image questions fall back to local OCR',
  'vision.status.warnNoVision':
    'Text-only models need an independent vision API or local vision model for image questions',

  'chain.suffix.vision': ' (vision)',
  'chain.suffix.strong': ' ·strong',

  'bank.title': 'Question Bank',
  'bank.statTotal': 'Total {0}',
  'bank.statWrong': 'Wrong {0}',
  'bank.statDue': 'Due today {0}',
  'bank.searchPlaceholder': 'Search questions or answers…',
  'bank.filterAll': 'All',
  'bank.filterWrong': 'Wrong book',
  'bank.filterDue': 'Due today',
  'bank.exportJson': 'Export JSON',
  'bank.exportCsv': 'Export CSV',
  'bank.clear': 'Clear bank',
  'bank.footer': 'Data stays in this browser · keep exported files safe',
  'bank.answerPrefix': 'Answer: {0}',
  'bank.badgeWrong': 'wrong',
  'bank.badgeCorrect': 'confirmed',
  'bank.badgeDue': 'due today (round {0})',
  'bank.opFix': 'Fix answer',
  'bank.opConfirm': 'Mark correct',
  'bank.opMarkWrong': 'Mark wrong',
  'bank.opRemember': 'Remember ✓',
  'bank.opForget': 'Forget',
  'bank.opDelete': 'Delete',
  'bank.promptAnswer': 'Enter the correct answer: ',
  'bank.confirmDelete': 'Delete this entry?',
  'bank.confirmClear': 'Clear the entire bank? This cannot be undone.',
  'bank.cleared': 'Bank cleared',
  'bank.cancelled': 'Cancelled',
  'bank.opFailed': 'Operation failed: {0}',
  'bank.empty': 'The bank is empty. Click "Save to bank" on the answer panel to add entries.',
  'bank.emptyFiltered': 'No matching entries.',
  'bank.filenamePrefix': 'Bank',
};

const DICTS: Record<Locale, Record<MessageKey, string>> = { zh, en };

/** 取文案：占位符 {0} {1}… 按参数顺序替换；键缺失回落 zh，再缺失返回键名 */
export function t(key: MessageKey, ...params: Array<string | number>): string {
  let text = DICTS[getLocale()][key] ?? zh[key] ?? key;
  params.forEach((param, i) => {
    text = text.replaceAll(`{${i}}`, String(param));
  });
  return text;
}

/**
 * 批量套用静态 HTML 文案：
 * - data-i18n="key" → textContent
 * - data-i18n-placeholder="key" → placeholder 属性
 * - data-i18n-html="key" → innerHTML（含链接等富文本的提示）
 */
export function applyI18n(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n as MessageKey);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder as MessageKey));
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-html]').forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml as MessageKey);
  });
}
