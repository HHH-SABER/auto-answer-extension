// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyI18n,
  getLocale,
  resolveLocale,
  setLocaleOverride,
  t,
  type MessageKey,
} from './i18n';

afterEach(() => {
  setLocaleOverride(null);
});

describe('resolveLocale（语言解析）', () => {
  it('zh 前缀 → zh，其余 → en', () => {
    expect(resolveLocale('zh-CN')).toBe('zh');
    expect(resolveLocale('zh')).toBe('zh');
    expect(resolveLocale('en-US')).toBe('en');
    expect(resolveLocale('fr')).toBe('en');
    expect(resolveLocale(undefined)).toBe('en');
    expect(resolveLocale(null)).toBe('en');
  });
});

describe('getLocale / setLocaleOverride', () => {
  it('override 优先；null 恢复自动解析（测试环境 navigator=en-US → en）', () => {
    setLocaleOverride('zh');
    expect(getLocale()).toBe('zh');
    setLocaleOverride(null);
    expect(getLocale()).toBe('en');
    setLocaleOverride('en');
    expect(getLocale()).toBe('en');
  });
});

describe('t（取文案 + 占位符）', () => {
  it('zh：占位符按顺序替换', () => {
    setLocaleOverride('zh');
    expect(t('panel.batchHint', 5, 4)).toContain('本页共 5 题，已解析 4 题');
    expect(t('options.bankSize', 12)).toBe('当前本地题库：12 条');
  });

  it('en：同一键位输出英文', () => {
    setLocaleOverride('en');
    expect(t('panel.title')).toBe('Question Bank Assistant');
    expect(t('panel.batchHint', 5, 4)).toContain('5 questions on this page, 4 resolved');
  });

  it('override 影响后续 t() 调用（内容脚本按用户语言渲染）', () => {
    setLocaleOverride('zh');
    expect(t('panel.qLabel')).toBe('题目');
    setLocaleOverride('en');
    expect(t('panel.qLabel')).toBe('Question');
  });
});

describe('能力行/来源标注/视觉状态键（v1.17 core 耦合文案收尾）', () => {
  it('zh：能力行与来源标注保持既有文案', () => {
    setLocaleOverride('zh');
    expect(t('model.cap.ok', 'qwen-vl-plus', ' · 原生多模态')).toBe('✓ qwen-vl-plus：多模态模型 · 原生多模态');
    expect(t('model.cap.textOnlyVision', 'glm-5.2', '')).toBe('✗ glm-5.2：纯文本模型，图片题将失败');
    expect(t('model.cap.textOnly', 'deepseek-chat', '')).toBe('✗ deepseek-chat：纯文本模型');
    expect(t('vision.status.warnNoVision')).toContain('请接入独立视觉API或本地视觉模型');
    expect(t('chain.suffix.vision')).toBe('（视觉）');
    expect(t('chain.suffix.strong')).toBe('·强模型');
  });

  it('en：能力行与来源标注输出英文', () => {
    setLocaleOverride('en');
    expect(t('model.cap.ok', 'qwen-vl-plus', '')).toContain('multimodal model');
    expect(t('model.cap.textOnlyVision', 'glm-5.2', '')).toContain('image questions will fail');
    expect(t('vision.status.okIndependent', 'Qwen', 'qwen-vl-plus')).toBe(
      'Vision API ready: Qwen qwen-vl-plus (independent)',
    );
    expect(t('chain.suffix.vision')).toBe(' (vision)');
    expect(t('chain.suffix.strong')).toBe(' ·strong');
  });
});

describe('供应商名与平台名键（options 下拉/平台列表双语）', () => {
  it('zh：下拉 option 与平台名保持既有文案', () => {
    setLocaleOverride('zh');
    expect(t('provider.option.qwen')).toBe('通义千问（DashScope）');
    expect(t('provider.option.glm')).toBe('智谱 GLM（BigModel）');
    expect(t('provider.option.custom')).toBe('自定义（OpenAI 兼容）');
    expect(t('platform.name.chaoxing')).toBe('超星学习通');
    expect(t('platform.name.icourse163')).toBe('中国大学MOOC');
    expect(t('provider.localVision')).toBe('本地视觉模型');
    expect(t('provider.thirdParty')).toBe('第三方API');
  });

  it('en：下拉 option 与平台名输出英文', () => {
    setLocaleOverride('en');
    expect(t('provider.option.qwen')).toBe('Qwen (DashScope)');
    expect(t('provider.option.glm')).toBe('Zhipu GLM (BigModel)');
    expect(t('provider.option.custom')).toBe('Custom (OpenAI-compatible)');
    expect(t('platform.name.chaoxing')).toBe('Chaoxing');
    expect(t('platform.name.icourse163')).toBe('iCourse MOOC');
    expect(t('provider.localVision')).toBe('Local vision model');
    expect(t('provider.thirdParty')).toBe('Third-party API');
  });
});

describe('bank 页键（zh/en 齐平）', () => {
  it('zh：统计/操作/空态文案', () => {
    setLocaleOverride('zh');
    expect(t('bank.statTotal', 8)).toBe('总数 8');
    expect(t('bank.badgeDue', 3)).toBe('今日复习（第 3 轮）');
    expect(t('bank.answerPrefix', 'B')).toBe('答案: B');
    expect(t('bank.empty')).toContain('保存到题库');
    expect(t('bank.opFailed', 'x')).toBe('操作失败: x');
  });

  it('en：统计/操作/空态文案', () => {
    setLocaleOverride('en');
    expect(t('bank.statTotal', 8)).toBe('Total 8');
    expect(t('bank.badgeDue', 3)).toBe('due today (round 3)');
    expect(t('bank.answerPrefix', 'B')).toBe('Answer: B');
    expect(t('bank.empty')).toContain('Save to bank');
    expect(t('bank.opFailed', 'x')).toBe('Operation failed: x');
  });
});

describe('词典契约（防键位漂移）', () => {
  it('核心键在 zh/en 下均为真实文案（非键名回落）', () => {
    const probeKeys: MessageKey[] = ['panel.title', 'popup.title', 'options.title', 'options.keyHint.custom'];
    for (const key of probeKeys) {
      setLocaleOverride('zh');
      expect(t(key), `zh 异常: ${key}`).not.toBe(key);
      setLocaleOverride('en');
      expect(t(key), `en 异常: ${key}`).not.toBe(key);
    }
  });

  it('HTML 中 data-i18n / data-i18n-placeholder / data-i18n-html 引用的键全部存在于词典', () => {
    const sources = [
      { file: '../entrypoints/options/index.html', langs: ['zh', 'en'] },
      { file: '../entrypoints/popup/index.html', langs: ['zh', 'en'] },
    ] as const;

    const usedKeys = new Set<string>();
    for (const { file } of sources) {
      const html = readFileSync(resolve(import.meta.dirname, file), 'utf8');
      for (const m of html.matchAll(/data-i18n(?:-placeholder|-html)?="([^"]+)"/g)) {
        usedKeys.add(m[1]!);
      }
    }
    expect(usedKeys.size).toBeGreaterThan(40); // 改版后的页面文案规模守门

    for (const key of usedKeys) {
      setLocaleOverride('zh');
      expect(t(key as MessageKey), `zh 缺键: ${key}`).not.toBe(key);
      setLocaleOverride('en');
      expect(t(key as MessageKey), `en 缺键: ${key}`).not.toBe(key);
    }
  });
});

describe('applyI18n（静态 HTML 批量套用）', () => {
  it('textContent / placeholder / html 三类属性分别套用', () => {
    document.body.innerHTML = `
      <span data-i18n="panel.title"></span>
      <input data-i18n-placeholder="options.model.placeholder" />
      <div data-i18n-html="options.keyHint.custom"></div>`;
    setLocaleOverride('zh');
    applyI18n(document);

    expect(document.querySelector('span')!.textContent).toBe('题库助手');
    expect(document.querySelector('input')!.getAttribute('placeholder')).toBe(
      '留空使用预设默认（如 qwen-max / deepseek-chat）',
    );
    expect(document.querySelector('div')!.innerHTML).toContain('自定义供应商的密钥');
  });
});
