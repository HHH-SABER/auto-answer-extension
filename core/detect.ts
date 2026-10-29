/**
 * 题目/选项 DOM 检测（仅内容脚本上下文使用）。
 * 策略（B3 平台适配器框架）：平台适配器选择器优先 → 通用选择器 → 启发式评分兜底。
 * 平台专属选择器（如雨课堂 yt-* 家族）位于 core/adapters/，通用列表只保留跨平台模式。
 */
import { getActiveAdapter, mergeSelectors } from './adapters';
import { stripQuestionNoise } from './text';

export interface DetectedOption {
  element: Element;
  text: string;
}

export interface QuestionData {
  element: Element;
  text: string;
  options: DetectedOption[];
}

// ======================
// 配置
// ======================

/** 目标学习平台域名（与 wxt.config.ts 的 matches 保持一致，作为纵深防御） */
const LEARNING_PLATFORM_DOMAINS = [
  'yuketang.cn',
  'yuketang.com',
  'rainclassroom.cn',
  'rainclassroom.com',
  'xuetangx.com',
  'zhihuishu.com',
  'icourse163.org',
  'chaoxing.com',
  'imooc.com',
  'study.163.com',
  'bilibili.com',
];

/**
 * hostname 是否属于目标学习平台（精确后缀匹配，与 core/adapters 的域名解析一致）。
 * 纯函数可单测；R1 审查项：替代旧的 url.includes 子串判断（后者可被 notyuketang.cn 类相似域误判）。
 */
export function hostnameMatchesLearningPlatform(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return LEARNING_PLATFORM_DOMAINS.some(
    (domain) => h === domain || h.endsWith(`.${domain}`),
  );
}

export function isSupportedLearningPage(): boolean {
  const hostname = window.location.hostname;
  return hostnameMatchesLearningPlatform(hostname);
}

const QUESTION_KEYWORDS = [
  '问题', '题目', 'question', 'problem', 'exam', 'test', 'quiz', '考察', '下列', '以下',
  '选择', '答案', '正确', '错误', '单选', '多选', '填空', '判断', '匹配', '排序',
];

const OPTION_KEYWORDS = [
  '选项', '选择', 'choice', 'option', 'answer', 'A.', 'B.', 'C.', 'D.', 'a.', 'b.', 'c.', 'd.',
];

/**
 * 通用选择器（跨平台兜底；平台专属选择器在 core/adapters/，检测时适配器优先）。
 * 雨课堂 yt-* 家族已迁至 adapters/yuketang.ts（在其他平台是纯噪音）。
 */
export const GENERIC_QUESTION_SELECTORS = [
  '.question-container .question-title',
  '.exam-question .title',
  '.quiz-question .content',
  '.question-bank-item .question-text',
  '.test-question .text',
  '.topic-content .question',
  '.subject-content .title',
  '.problem-description',
  '.question-body',
  '.question-title',
  '.problem-title',
  '.exercise-title',
  '.question',
  '.problem',
  '.exam-question-text',
  '.quiz-question-text',
  '.test-question-text',
  '.assessment-question-text',
  '.question-stem',
  '.question-content',
  '.zhihu-question .QuestionHeader-title',
  '.exam-detail .question-content',
  '.question-area .title',
  '.quiz-container .question',
  '.tk-main .title',
  '.wenjuanxing .question-title',
  '.kaoshiwang .question-content',
  '.xuetangx-question .title',
  '.icourse-question .content',
  '.zhixuewang-question .question-text',
  '#main .question-text',
  '.current-question .content',
  '.exercise-content .question',
  '.topic-detail .question',
  '.question-main',
  '.question-wrapper',
  '.question-main-content',
  '.question-detail-content',
  '.question-content-area',
  '.exercise-question-content',
  '.exam-question-content',
  '.quiz-question-content',
  '.practice-question-content',
  '.knowledge-point-question',
  '.assessment-question',
  '.exam-paper-question',
  '.question-stem-content',
  '.question-description',
  '.exam-item .question',
  '.current-question .question-text',
  '.question-text-container',
  '[class*="stem-content"]',
  '[class*="question-main"]',
  '[class*="question-description"]',
  '.question-card .question-text',
  '.question-item .content',
  '.question-block .text',
  '.question-section .title',
  '.question-panel .content',
  '.question-modal .title',
  '.question-page .content',
  '.question-sheet .text',
  '.question-book .content',
  '[class*="question"]',
  '[class*="problem"]',
  '[class*="stem"]',
  '[class*="topic"]',
  '[class*="subject"]',
  '[class*="exam"]',
  '[class*="test"]',
  '[class*="quiz"]',
  '[class*="assessment"]',
  '[class*="exercise"]',
  '[class*="question"][class*="title"]',
  '[class*="question"][class*="content"]',
  '[class*="question"][class*="text"]',
  '[class*="problem"][class*="content"]',
  '[class*="problem"][class*="text"]',
  '[class*="topic"][class*="text"]',
  '[class*="subject"][class*="text"]',
  '[class*="exam"][class*="text"]',
  '[class*="test"][class*="text"]',
  '[class*="quiz"][class*="text"]',
  '[data-role="question"]',
  '[data-type="question"]',
  '[data-question-id]',
  '[data-problem-id]',
  '[data-topic-id]',
  '[data-subject-id]',
  '[data-exam-id]',
  '[data-test-id]',
  '[data-quiz-id]',
  '[data-assessment-id]',
  '[data-exercise-id]',
  '[id*="question"]',
  '[id*="problem"]',
  '[id*="topic"]',
  '[id*="subject"]',
  '[id*="exam"]',
  '[id*="test"]',
  '[id*="quiz"]',
  '[id*="assessment"]',
  '[id*="exercise"]',
  '[aria-label*="question"]',
  '[aria-label*="problem"]',
  '[aria-label*="topic"]',
  '[aria-label*="subject"]',
  '[aria-label*="exam"]',
  '[aria-label*="test"]',
  '[aria-label*="quiz"]',
  '[aria-labelledby*="question"]',
  '[aria-labelledby*="problem"]',
  '[aria-labelledby*="topic"]',
  '[aria-labelledby*="subject"]',
  '[aria-labelledby*="exam"]',
  '[aria-labelledby*="test"]',
  '[aria-labelledby*="quiz"]',
  'table tr td.question-column',
  'table tr th.question-header',
  '.question-table .question-cell',
  'ul.question-list li.question-item .content',
  'ol.question-list li.question-item .content',
  '.question-list .question',
  '.problem-list .problem',
  '.question-content',
  '.question-text',
  '.topic-content',
  '.subject-content',
  '.problem-content',
  '.exam-content',
  '.test-content',
  '.quiz-content',
  '.assessment-content',
  '.exercise-content',
];

/**
 * 通用选择器（跨平台兜底；平台专属选择器在 core/adapters/，检测时适配器优先）。
 * 雨课堂 yt-* 家族已迁至 adapters/yuketang.ts。
 */
export const GENERIC_OPTION_SELECTORS = [
  '.options-container .option',
  '.exam-question .choice',
  '.quiz-options .option',
  '.question-bank-item .answer-option',
  '.test-question .choice-item',
  '.options .option',
  '.choices .choice',
  '.answer-options .answer-option',
  '.multiple-choice-options .option',
  '.single-choice-options .option',
  '.true-false-options .option',
  '.fill-blank-options .option',
  '.matching-options .option',
  '.ordering-options .option',
  '.option',
  '.choice',
  '.answer',
  '.zhihu-question .RichContent .content',
  '.exam-detail .option-item',
  '.question-area .choice',
  '.quiz-container .option',
  '.wenjuanxing .choice-item',
  '.xuetangx-question .option-item',
  '.icourse-question .choice-item',
  '.zhixuewang-question .answer-option',
  '.kaoshiwang .option-item',
  '.option-container .option-item',
  '.choices-container .choice',
  '.answer-options .option',
  '.question-options .option',
  '.option-list .option',
  '.options-wrap .option',
  '.radio-option',
  '.checkbox-option',
  '.true-false-option',
  '.option-content',
  '.choice-content',
  '.answer-choice',
  '.multiple-choice-option',
  '.single-choice-option',
  '.judgment-option',
  '.option-label',
  '.choice-label',
  '.option-text',
  '.choice-text',
  '.answer-text',
  '.option-main',
  '.choice-main',
  '.option-wrapper',
  '.choice-wrapper',
  '.option-box',
  '.choice-box',
  '.option-item-content',
  '.choice-item-content',
  '.radio-box',
  '.checkbox-box',
  '.true-false-box',
  '.answer-option-text',
  '.choice-option-text',
  '.option-text-content',
  '.choice-text-content',
  '.answer-text-content',
  '.option-inner',
  '.choice-inner',
  '.answer-inner',
  '.option-item',
  '.choice-item',
  '.answer-option',
  '[class*="option-item"]',
  '[class*="choice-item"]',
  '[class*="answer-option"]',
  '[class*="option"]',
  '[class*="choice"]',
  '[class*="answer"]',
  '[class*="radio"]',
  '[class*="checkbox"]',
  '[class*="true-false"]',
  '[class*="multiple-choice"]',
  '[class*="single-choice"]',
  '[class*="judgment"]',
  '[class*="option"][class*="item"]',
  '[class*="option"][class*="content"]',
  '[class*="option"][class*="text"]',
  '[class*="option"][class*="label"]',
  '[class*="choice"][class*="item"]',
  '[class*="choice"][class*="content"]',
  '[class*="choice"][class*="text"]',
  '[class*="choice"][class*="label"]',
  '[class*="answer"][class*="option"]',
  '[class*="answer"][class*="choice"]',
  '[class*="answer"][class*="text"]',
  '[data-role="option"]',
  '[data-role="choice"]',
  '[data-role="answer"]',
  '[data-type="option"]',
  '[data-type="choice"]',
  '[data-type="answer"]',
  '[data-option-id]',
  '[data-choice-id]',
  '[data-answer-id]',
  '[name*="answer"]',
  '[name*="option"]',
  '[name*="choice"]',
  '[id*="option"]',
  '[id*="choice"]',
  '[id*="answer"]',
  '[aria-label*="option"]',
  '[aria-label*="choice"]',
  '[aria-label*="answer"]',
  '[aria-labelledby*="option"]',
  '[aria-labelledby*="choice"]',
  '[aria-labelledby*="answer"]',
  '[role="radio"]',
  '[role="checkbox"]',
  '[role="option"]',
  '[role="menuitemradio"]',
  '[role="menuitemcheckbox"]',
  '[type="radio"]',
  '[type="checkbox"]',
  '[type="radio"] + label',
  '[type="checkbox"] + label',
  '[type="radio"] ~ span',
  '[type="checkbox"] ~ span',
  'table tr td.option-column',
  'table tr th.option-header',
  '.option-table .option-cell',
  '.choice-table .choice-cell',
  'ul.option-list li.option-item',
  'ol.option-list li.option-item',
  'ul.choice-list li.choice-item',
  'ol.choice-list li.choice-item',
  'ul.answer-list li.answer-item',
  'ol.answer-list li.answer-item',
  '.multiple-choice-option',
  '.answer-choice',
  '.choice-content',
  '.option-content',
  '.answer-option',
  '.choice-option',
  '.option-item',
  '.choice-item',
  '.answer-item',
];

// ======================
// B3：适配器优先的选择器链（hostname 固定，缓存一次）
// ======================

let mergedSelectorCache: { question: string[]; option: string[] } | null = null;

function questionSelectorList(): string[] {
  if (!mergedSelectorCache) {
    const adapter = getActiveAdapter();
    mergedSelectorCache = {
      question: mergeSelectors(adapter?.questionSelectors ?? [], GENERIC_QUESTION_SELECTORS),
      option: mergeSelectors(adapter?.optionSelectors ?? [], GENERIC_OPTION_SELECTORS),
    };
  }
  return mergedSelectorCache.question;
}

function optionSelectorList(): string[] {
  if (!mergedSelectorCache) void questionSelectorList();
  return mergedSelectorCache!.option;
}

/** 题干文本提取：适配器覆盖优先，默认通用增强提取；统一清理答题卡/题号导航噪音 */
export function extractQuestionText(element: Element): string {
  const adapter = getActiveAdapter();
  const raw = adapter?.extractQuestionText?.(element) ?? enhancedTextExtraction(element);
  return stripQuestionNoise(raw);
}

/** 选项文本提取：适配器覆盖优先 */
export function extractOptionText(element: Element): string {
  const adapter = getActiveAdapter();
  return adapter?.extractOptionText?.(element) ?? enhancedTextExtraction(element);
}

// ======================
// 题目检测
// ======================

// D1 热路径：启发式扫描上限与检测结果短 TTL 缓存
//（题干文本每次从元素重新提取，缓存只省选择器/扫描开销，不会用旧文本）
const HEURISTIC_SCAN_LIMIT = 600;
const QUESTION_CACHE_TTL_MS = 3000;
let cachedQuestion: { el: Element; ts: number } | null = null;

export function detectQuestionElement(): Element | null {
  const now = Date.now();
  if (cachedQuestion && now - cachedQuestion.ts < QUESTION_CACHE_TTL_MS && cachedQuestion.el.isConnected) {
    return cachedQuestion.el;
  }

  for (const selector of questionSelectorList()) {
    let elements: NodeListOf<Element>;
    try {
      elements = document.querySelectorAll(selector);
    } catch {
      continue; // 非法选择器防御
    }
    if (elements.length > 0) {
      for (const el of elements) {
        if (isValidQuestionElement(el)) {
          cachedQuestion = { el, ts: now };
          return el;
        }
      }
    }
  }
  const found = findQuestionByHeuristics();
  if (found) cachedQuestion = { el: found, ts: now };
  return found;
}

// ======================
// D2：同页多题检测
// ======================

/**
 * 多题检测：返回最多 max 个互不嵌套的题目元素（DOM 顺序）。
 * - 选择器优先：首个命中有效题目的选择器胜出（与单题行为一致，控制扫描开销）
 * - 包含去重：`[class*="question"]` 类宽选择器会同时命中父子层，保留最外层
 * - 无选择器命中 → 启发式扫描的所有过阈值候选（复用单题扫描核心）
 */
export function detectQuestionElements(max = 5): Element[] {
  const found: Element[] = [];

  const push = (el: Element): void => {
    for (const acc of found) {
      if (acc === el) return;
      if (acc.contains(el) || el.contains(acc)) return; // 嵌套重复，跳过
    }
    if (found.length < max) found.push(el);
  };

  for (const selector of questionSelectorList()) {
    let elements: NodeListOf<Element>;
    try {
      elements = document.querySelectorAll(selector);
    } catch {
      continue; // 非法选择器防御
    }
    for (const el of elements) {
      if (isValidQuestionElement(el)) {
        push(el);
        if (found.length >= max) return sortByDocumentOrder(found);
      }
    }
  }

  if (found.length === 0) {
    for (const { el } of collectHeuristicCandidates()) {
      if (!isValidQuestionElement(el)) continue;
      push(el);
      if (found.length >= max) break;
    }
  }

  return sortByDocumentOrder(found);
}

/** 按 DOM 顺序排序（选项归属依赖题目先后） */
function sortByDocumentOrder(els: Element[]): Element[] {
  return [...els].sort((a, b) => {
    const pos = a.compareDocumentPosition(b);
    return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}

/**
 * 把页面级检测到的选项按 DOM 位置归属到各题：
 * 选项要么被某题元素包含，要么位于某题元素之后（取最后一个满足者，即紧邻的前题）。
 * 前置于所有题目的游离选项被丢弃。
 */
export function assignOptionsToQuestions(
  questions: Element[],
  options: DetectedOption[],
): DetectedOption[][] {
  const result: DetectedOption[][] = questions.map(() => []);
  for (const opt of options) {
    let owner = -1;
    for (let i = 0; i < questions.length; i++) {
      const pos = questions[i]!.compareDocumentPosition(opt.element);
      if (pos & Node.DOCUMENT_POSITION_CONTAINED_BY) {
        // opt 在 questions[i] 内部——最精确的归属，直接定主
        owner = i;
        break;
      }
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
        // opt 在 questions[i] 之后——暂定归属，继续找更靠后的题
        owner = i;
      }
    }
    if (owner >= 0) result[owner]!.push(opt);
  }
  return result;
}

/**
 * 整页/题组外层容器识别：这类元素不应被当作单题题干（否则会把考试头部信息、
 * 答题卡导航、操作按钮全部带进题干，污染模型输入与题库匹配）。
 *
 * 判定信号：
 * - 内部含 ≥2 个单题容器（.questionLi / .TiMu / .queBox / [data-questionid] 等）
 * - 同时命中 ≥2 类页面 chrome（答题卡 / 上一题下一题 / 题量满分考试时间 / 姓名学号）
 * - 子树元素数量异常（正常单题容器远低于该规模）
 */
export function isPageLevelContainer(element: Element): boolean {
  const nestedQuestions = element.querySelectorAll(
    '.questionLi, .TiMu, .queBox, .singleQuesId, [data-questionid], .question-item, .questionDetail',
  ).length;
  if (nestedQuestions >= 2) return true;

  const text = (element as HTMLElement).innerText || element.textContent || '';
  const chromeMarkers = [
    /答题卡/,
    /(?:上一题|下一题)/,
    /(?:题量|满分|考试时间)\s*[：:]/,
    /姓名\s*[：:][\s\S]{0,20}?学号\s*[：:]/,
  ];
  if (chromeMarkers.filter((marker) => marker.test(text)).length >= 2) return true;

  return element.querySelectorAll('*').length > 200;
}

export function isValidQuestionElement(element: Element): boolean {
  const text = (element as HTMLElement).innerText?.trim() ?? '';
  if (!text) return false;
  const rect = element.getBoundingClientRect();

  if (text.length < 5 || text.length > 1000) return false;
  if (rect.width < 100 || rect.height < 20) return false;
  if (isPageLevelContainer(element)) return false;

  const computed = window.getComputedStyle(element);
  if (computed.visibility === 'hidden' || computed.display === 'none') return false;

  const questionIndicators: RegExp[] = [
    /\?$/,
    /^[0-9]+[.、]/,
    /^(问题|题目|question|problem):/i,
    /(下列|以下).*(正确|错误|是|否)/i,
    /(单选|多选|填空|判断|简答|论述|问答|综合|材料)/i,
    /(?:^|\s)(?:q|q\.|q:|question)\s*(?:\d+\.?)?(?:\s*:)?\s*/i,
    /，\(\)$/,
    /\(\s*\)$/,
    /[.。；;]$/,
    /(?:特征|目标|作用|功能|定义|含义|意义|目的|本质|区别|联系)\s*[是为：]/i,
    /(?:^|\s)(?:正确|错误|对|错)\s*的\s*是/i,
    /(?:^|\s)(?:选择|选出)\s*(?:正确|错误|最佳|最优)\s*(?:选项|答案)/i,
    /(?:^|\s)(?:下列|以下)\s*(?:哪|哪项|哪个|哪些)\s*(?:是|不是|正确|错误)/i,
    /(?:^|\s)(?:说明|解释|简述|概述|详述)\s*(?:什么|下列|以下)/i,
    /(?:^|\s)(?:属于|不属于)\s*(?:哪类|哪项|哪个)/i,
    /[(（][0-9]+[)）]/,
    /[(（][A-Za-z][)）]/,
    /^[0-9]+[.、]\s*[A-Za-z0-9\u4e00-\u9fa5]/,
    /(?:单选|多选|判断)题\s*[0-9]+[.、]/i,
    /\s*(?:A\.|B\.|C\.|D\.)/i,
    /(?:对|错)\s*[：:]\s*/i,
    /(?:√|×)\s*/i,
  ];

  const hasQuestionKeywords = QUESTION_KEYWORDS.some((keyword) =>
    text.toLowerCase().includes(keyword.toLowerCase()),
  );
  const hasQuestionMark = (text.match(/\?/g) ?? []).length > 0;
  const hasOptionReferences = /[A-Da-d][.、)）]/.test(text);

  const nextSiblings = getNextSiblings(element, 10);
  const hasFollowingOptions = nextSiblings.some((el) => isPossibleOptionElement(el));

  const style = window.getComputedStyle(element);
  const hasBoldStyle = parseInt(style.fontWeight, 10) >= 600 || style.fontWeight === 'bold';
  const hasLargeFont = parseFloat(style.fontSize) > 14;

  const isTextContainer = ['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SPAN'].includes(element.tagName);

  const className = typeof element.className === 'string' ? element.className : '';
  const hasPlatformClass =
    /question|stem|exam/i.test(className) || className.includes('yt-');

  const hasPlatformDataAttr =
    element.hasAttribute('data-question-id') ||
    element.hasAttribute('data-yt-id') ||
    element.hasAttribute('data-stem');

  let hasParentPlatformClass = false;
  let parent = element.parentElement;
  let level = 0;
  while (parent && level < 5) {
    const parentClass = typeof parent.className === 'string' ? parent.className : '';
    if (/question|exam/i.test(parentClass) || parentClass.includes('yt-')) {
      hasParentPlatformClass = true;
      break;
    }
    parent = parent.parentElement;
    level++;
  }

  let score = 0;
  if (questionIndicators.some((indicator) => indicator.test(text))) score += 50;
  if (hasQuestionKeywords) score += 30;
  if (hasQuestionMark && text.length > 10) score += 25;
  if (hasOptionReferences) score += 20;
  if (hasFollowingOptions) score += 35;
  if (hasBoldStyle || hasLargeFont) score += 15;
  if (isTextContainer) score += 10;
  if (hasPlatformClass) score += 25;
  if (hasPlatformDataAttr) score += 30;
  if (hasParentPlatformClass) score += 20;

  return score >= 60;
}

function findQuestionByHeuristics(): Element | null {
  return collectHeuristicCandidates()[0]?.el ?? null;
}

/** D1 启发式扫描的复用核心：返回所有过阈值的候选（DOM 顺序） */
function collectHeuristicCandidates(): Array<{ el: Element; score: number }> {
  const candidates: Array<{ el: Element; score: number }> = [];
  const containers = document.querySelectorAll('div, section, article, p, h1, h2, h3, h4');
  // D1: 扫描上限——超大页面（无限滚动）下单次识别开销恒定
  let scanned = 0;

  for (const container of containers) {
    scanned++;
    if (scanned > HEURISTIC_SCAN_LIMIT) break;

    const text = (container as HTMLElement).innerText?.trim() ?? '';
    if (text.length < 5 || text.length > 600) continue;
    if (window.getComputedStyle(container).display === 'none') continue;
    if (!(container as HTMLElement).offsetParent) continue;

    let score = 0;
    if (/\?$/.test(text)) score += 35;
    if (/^[0-9]+[.、]/.test(text)) score += 30;

    const lowerText = text.toLowerCase();
    for (const keyword of QUESTION_KEYWORDS) {
      if (lowerText.includes(keyword.toLowerCase())) {
        score += 15;
        break; // 关键词计一次，避免超长文本刷分
      }
    }

    if (text.length > 15 && text.length < 200) score += 20;

    const hasOptions = getNextSiblings(container, 8).some((el) => isPossibleOptionElement(el));
    if (hasOptions) score += 25;

    const style = window.getComputedStyle(container);
    if (parseInt(style.fontWeight, 10) >= 600 || style.fontWeight === 'bold' || parseFloat(style.fontSize) > 16) {
      score += 10;
    }

    const rect = container.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.7) score += 15;

    if (/^[0-9]+[.、]\s*[A-Za-z0-9\u4e00-\u9fa5]/.test(text)) score += 25;
    if (/\s*(?:A\.|B\.|C\.|D\.)/.test(text)) score += 20;
    if (/^.*\(\s*\)$/.test(text)) score += 20;

    const className = typeof container.className === 'string' ? container.className : '';
    if (/question|stem/i.test(className) || className.includes('yt-') || className.includes('exam-item')) {
      score += 30;
    }

    if (
      container.hasAttribute('data-question-id') ||
      container.hasAttribute('data-yt-id') ||
      container.hasAttribute('data-stem')
    ) {
      score += 35;
    }

    let parentScore = 0;
    let parent = container.parentElement;
    let parentLevel = 0;
    while (parent && parentLevel < 5) {
      const parentClass = typeof parent.className === 'string' ? parent.className : '';
      if (/question|exam/i.test(parentClass) || parentClass.includes('yt-')) {
        parentScore += 10 * (5 - parentLevel);
      }
      parent = parent.parentElement;
      parentLevel++;
    }
    score += parentScore;

    if (
      container.closest('.question-main-content') ||
      container.closest('.exam-item') ||
      container.closest('.yt-question-container')
    ) {
      score += 20;
    }

    if (score > 50) candidates.push({ el: container, score });
  }

  return candidates;
}

// ======================
// 选项检测
// ======================

export function detectOptionElements(): DetectedOption[] {
  for (const selector of optionSelectorList()) {
    let elements: NodeListOf<Element>;
    try {
      elements = document.querySelectorAll(selector);
    } catch {
      continue;
    }
    if (elements.length > 0) {
      const validOptions = Array.from(elements).filter((el) => isValidOptionElement(el));
      if (validOptions.length >= 2) {
        return validOptions.map((el) => ({
          element: el,
          text: extractOptionText(el),
        }));
      }
    }
  }
  return findOptionsByHeuristics();
}

export function isValidOptionElement(element: Element): boolean {
  const text = (element as HTMLElement).innerText?.trim() ?? '';
  if (!text) return false;
  const rect = element.getBoundingClientRect();

  if (text.length < 2 || text.length > 150) return false;
  if (rect.width < 50 || rect.height < 15) return false;
  if (window.getComputedStyle(element).visibility === 'hidden') return false;

  const optionPatterns: RegExp[] = [
    /^[A-Da-d][.)、\s]/,
    /^[1-4][.)、\s]/,
    /^(正确|错误|对|错)$/,
    /^(是|否|yes|no)$/i,
    /^选项\s*[A-Da-d]/,
    /^[A-Da-d]\s*[.\-–—]\s*/,
    /^(√|×)$/,
    /^(T|F|t|f)$/i,
    /^True|False$/i,
    /^[(（]\d+[)）]$/,
    /^[A-Da-d][.)、\s]\s*[\u4e00-\u9fa5]/,
    /^[A-Da-d]\s*[：:]\s*/,
    /^[1-9]\s*[：:]\s*/,
    /^选项\s*[1-4]/,
    /^第\s*[1-4]\s*选项/,
    /^[一-四]、\s*/,
    /^[A-Da-d]、/,
    /^[A-Da-d]\s+/,
    /^[1-4]、/,
    /^[1-4]\s+/,
    /^[▢◯○●■□]\s*/,
    /^\s*(正确|错误|对|错)\s*$/,
    /^\s*(是|否)\s*$/,
    /^[(（]\d+[)）]/,
    /^\[\d+\]/,
    /^\[[A-Da-d]\]/,
  ];

  const hasOptionKeywords = OPTION_KEYWORDS.some((keyword) =>
    text.toLowerCase().includes(keyword.toLowerCase()),
  );

  const className = typeof element.className === 'string' ? element.className : '';
  const hasPlatformClass = /option|choice|answer/i.test(className) || className.includes('yt-');

  let parentScore = 0;
  let parent = element.parentElement;
  let level = 0;
  while (parent && level < 5) {
    const parentClass = typeof parent.className === 'string' ? parent.className : '';
    if (/option|choice|answer|question/i.test(parentClass) || parentClass.includes('yt-')) {
      parentScore += (5 - level) * 2;
    }
    parent = parent.parentElement;
    level++;
  }

  const inPlatformContainer =
    element.closest('.option-container') ??
    element.closest('.choices-container') ??
    element.closest('.yt-option-container');

  return (
    optionPatterns.some((pattern) => pattern.test(text)) ||
    hasOptionKeywords ||
    hasPlatformClass ||
    parentScore > 5 ||
    inPlatformContainer !== null
  );
}

function findOptionsByHeuristics(): DetectedOption[] {
  const questionEl = detectQuestionElement();
  if (!questionEl) return [];

  const siblings = getNextSiblings(questionEl, 15);
  const children = Array.from(questionEl.querySelectorAll('*'));
  const candidates = [...siblings, ...children];
  const options: DetectedOption[] = [];

  for (const candidate of candidates) {
    if (window.getComputedStyle(candidate).display === 'none') continue;
    if (!(candidate as HTMLElement).offsetParent) continue;

    if (isValidOptionElement(candidate)) {
      options.push({ element: candidate, text: extractOptionText(candidate) });
    }
    if (options.length >= 8) break;
  }

  return options;
}

// ======================
// 通用工具
// ======================

function getNextSiblings(element: Element, count: number): Element[] {
  const siblings: Element[] = [];
  let next = element.nextElementSibling;
  while (next && siblings.length < count) {
    siblings.push(next);
    next = next.nextElementSibling;
  }
  return siblings;
}

function isPossibleOptionElement(element: Element): boolean {
  return isValidOptionElement(element);
}

/**
 * 增强文本提取：尝试多种 DOM 来源，取最长非空结果。
 * （历史版本的"字体混淆映射"依赖硬编码猜测的私有区映射，无法对真实混淆字体生效，已移除；
 *  私有区字符统一在 cleanText 中清除。）
 */
export function enhancedTextExtraction(element: Element): string {
  const el = element as HTMLElement;
  const texts: string[] = [];

  try {
    texts.push(el.innerText?.trim() ?? '');
  } catch { /* ignore */ }
  try {
    texts.push(element.textContent?.trim() ?? '');
  } catch { /* ignore */ }

  try {
    const textNodes = Array.from(element.childNodes).filter(
      (node) => node.nodeType === Node.TEXT_NODE,
    );
    texts.push(textNodes.map((node) => node.textContent?.trim() ?? '').join(' '));
  } catch { /* ignore */ }

  const validTexts = texts.filter((t) => t.length > 0);
  if (validTexts.length > 0) {
    validTexts.sort((a, b) => b.length - a.length);
    return validTexts[0]!.replace(/\s+/g, ' ');
  }

  // 兜底：常规来源全空时（如纯 canvas/伪元素渲染）再遍历整棵子树
  try {
    const allText = Array.from(element.querySelectorAll('*'))
      .map((e) => (e as HTMLElement).innerText?.trim() ?? '')
      .join(' ');
    if (allText) return allText.replace(/\s+/g, ' ');
  } catch { /* ignore */ }

  return '';
}
