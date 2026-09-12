// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPanel, clampPosition, type PanelActions } from './panel';
import type { PanelData } from './panel';
import { setLocaleOverride } from './i18n';

// 断言中文面板文案，固定语言避免环境差异（jsdom navigator=en-US）
setLocaleOverride('zh');

const data: PanelData = {
  question: '什么是HTML的全称？',
  answer: 'A',
  explanation: 'HTML 全称是超文本标记语言',
  source: '通义千问',
};

const actions: PanelActions = {
  onSave: vi.fn().mockResolvedValue(undefined),
  onFeedbackWrong: vi.fn().mockResolvedValue(undefined),
  onRerun: () => undefined,
};

afterEach(() => {
  document.body.textContent = '';
});

describe('panel（jsdom 集成：Shadow DOM 生命周期）', () => {
  it('show 后在 shadow root 内渲染题目/答案/来源（样式隔离）', () => {
    const panel = createPanel();
    panel.show(data, actions);

    const host = document.getElementById('aa-panel-host')!;
    expect(host.shadowRoot).not.toBeNull();
    const root = host.shadowRoot!;
    expect(root.querySelector('.aa-question')!.textContent).toBe(data.question);
    expect(root.querySelector('.aa-answer')!.textContent).toBe('A');
    expect(root.querySelector('.aa-explain')!.textContent).toBe(data.explanation);
    expect(root.querySelector('.aa-meta')!.textContent).toContain('通义千问');
    // 操作按钮齐备
    const ops = [...root.querySelectorAll('.aa-op')].map((b) => b.textContent);
    expect(ops).toContain('保存到题库');
    expect(ops).toContain('答案有误');
    expect(ops).toContain('重新识别');
  });

  it('低置信结果显示警告且答案为警示样式', () => {
    const panel = createPanel();
    panel.show({ ...data, lowConfidence: true }, actions);
    const root = document.getElementById('aa-panel-host')!.shadowRoot!;
    expect(root.querySelector('.aa-warn')!.textContent).toContain('仅供参考');
    expect(root.querySelector('.aa-answer')!.classList.contains('aa-answer--low')).toBe(true);
  });

  it('showStreaming → updateStreaming 增量渲染 → show 收尾清除流式态', () => {
    const panel = createPanel();
    panel.showStreaming('图片题', { fromImage: true });
    let root = document.getElementById('aa-panel-host')!.shadowRoot!;
    expect(root.querySelector('.aa-question')!.textContent).toBe('图片题');
    expect(root.querySelector('.aa-meta')!.textContent).toContain('视觉');

    panel.updateStreaming({ answer: 'B', explanation: '解析前半' });
    expect(root.querySelector('.aa-answer')!.textContent).toBe('B');
    expect(root.querySelector('.aa-explain')!.textContent).toBe('解析前半');

    panel.show({ ...data, answer: 'A' }, actions);
    root = document.getElementById('aa-panel-host')!.shadowRoot!;
    // show 覆盖流式态：按钮恢复，答案为最终值
    expect(root.querySelector('.aa-answer')!.textContent).toBe('A');
    expect(root.querySelector('.aa-meta')!.textContent).not.toContain('生成中');
  });

  it('保存按钮点击 → 调用 onSave → 按钮进入已完成态', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const panel = createPanel();
    panel.show(data, { ...actions, onSave });

    const root = document.getElementById('aa-panel-host')!.shadowRoot!;
    const saveBtn = [...root.querySelectorAll('.aa-op')].find(
      (b) => b.textContent === '保存到题库',
    ) as HTMLButtonElement;
    saveBtn.click();
    await vi.waitFor(() => {
      expect(saveBtn.textContent).toBe('已保存 ✓');
      expect(saveBtn.disabled).toBe(true);
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it('保存失败 → 按钮恢复可重试', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('网络错误'));
    const panel = createPanel();
    panel.show(data, { ...actions, onSave });

    const root = document.getElementById('aa-panel-host')!.shadowRoot!;
    const saveBtn = [...root.querySelectorAll('.aa-op')].find(
      (b) => b.textContent === '保存到题库',
    ) as HTMLButtonElement;
    saveBtn.click();
    await vi.waitFor(() => {
      expect(saveBtn.textContent).toContain('失败');
      expect(saveBtn.disabled).toBe(false);
    });
  });

  it('单实例：重复 show 不新建 host，内容替换', () => {
    const panel = createPanel();
    panel.show(data, actions);
    panel.show({ ...data, question: '第二题' }, actions);
    expect(document.querySelectorAll('#aa-panel-host')).toHaveLength(1);
    expect(
      document.getElementById('aa-panel-host')!.shadowRoot!.querySelector('.aa-question')!
        .textContent,
    ).toBe('第二题');
  });

  it('hide/destroy 移除宿主节点', () => {
    const panel = createPanel();
    panel.show(data, actions);
    expect(document.getElementById('aa-panel-host')).not.toBeNull();
    panel.hide();
    expect(document.getElementById('aa-panel-host')).toBeNull();
    // hide 后可重新 show（复用同一句柄）
    panel.show(data, actions);
    expect(document.getElementById('aa-panel-host')).not.toBeNull();
    panel.destroy();
    expect(document.getElementById('aa-panel-host')).toBeNull();
  });
});

describe('clampPosition（拖拽边界，补充视口小于面板场景）', () => {
  it('窄视口（240px）下 340px 面板 x 夹取到 0', () => {
    expect(clampPosition(100, 50, 340, 200, 240, 800)).toEqual([0, 50]);
  });
});
