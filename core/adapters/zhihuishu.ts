/**
 * 智慧树（zhihuishu.com）适配器。
 *
 * 选择器依据社区脚本（OCS / Autovisor 智慧树刷课助手）公开的真实结构：
 * - 考试/作业：.examPaper_subject（题根）→ .subject_describe / .smallStem_describe 题干，
 *   .subject_node .nodeLab 选项
 * - H5 作业/测验：.questionBox / .ques-detail / .questionLi → .questionTitle / .stem 题干，
 *   .option-list / .radio-view / .checkbox-view / Element UI 选项
 * - AI 课程：.questionContent 可能是整卷包装器（由 isPageLevelContainer 拒绝）
 * 未逐项真机实测（verified=false）。
 */
import type { PlatformAdapter } from './types';
import { textWithoutOptions } from './stem';

const OPTION_SELECTORS = [
  '.examPaper_subject .subject_node .nodeLab',
  '.subject_node .nodeLab',
  'ul.radio-view > li',
  'ul.checkbox-view > li',
  '.option-list > li',
  '.optionUl label',
  '.el-radio-group > label.el-radio',
  '.el-checkbox-group > label.el-checkbox',
  '.answerBg .answer_p',
  '.stem_answer .answer_p',
];

export const zhihuishuAdapter: PlatformAdapter = {
  id: 'zhihuishu',
  label: '智慧树',
  domains: ['zhihuishu.com'],
  verified: false,
  questionSelectors: [
    // 考试/作业（.examPaper_subject 结构）
    '.examPaper_subject .subject_describe > div',
    '.examPaper_subject .smallStem_describe > div:nth-child(2)',
    // H5 作业 / 测验 / AI 课程
    '.questionBox .questionTitle',
    '.questionBox .question-title',
    '.questionBox .questionName',
    '.ques-detail .questionTitle',
    '.ques-detail .question-title',
    '.ques-detail .stem',
    '.questionLi h3',
    '.questionLi .mark_name',
    // 单题容器兜底（题干与选项同容器，由 extractQuestionText 剔除选项）
    '.examPaper_subject',
    '.questionBox',
    '.ques-detail',
    '.questionLi',
  ],
  optionSelectors: OPTION_SELECTORS,
  extractQuestionText(element: Element): string {
    return textWithoutOptions(element, OPTION_SELECTORS);
  },
};
