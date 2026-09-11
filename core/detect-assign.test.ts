// @vitest-environment jsdom
/**
 * D2：选项按 DOM 位置归属到各题（assignOptionsToQuestions）。
 * 场景：同页多题时，页面级检测到的选项须归给"包含它的题"或"紧邻其前的题"。
 */
import { describe, expect, it } from 'vitest';
import { assignOptionsToQuestions, type DetectedOption } from './detect';

function opt(text: string): DetectedOption {
  const el = document.createElement('div');
  el.textContent = text;
  document.body.appendChild(el);
  return { element: el, text };
}

function q(label: string): HTMLElement {
  const el = document.createElement('div');
  el.dataset.q = label;
  el.textContent = `题目${label}`;
  document.body.appendChild(el);
  return el;
}

describe('assignOptionsToQuestions（D2 选项归属）', () => {
  it('两题依次排列：各选项归给紧邻的前题', () => {
    const q1 = q('1');
    const o1 = opt('A. 甲');
    const o2 = opt('B. 乙');
    const q2 = q('2');
    const o3 = opt('A. 丙');
    const o4 = opt('B. 丁');

    const groups = assignOptionsToQuestions([q1, q2], [o1, o2, o3, o4]);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.map((o) => o.text)).toEqual(['A. 甲', 'B. 乙']);
    expect(groups[1]!.map((o) => o.text)).toEqual(['A. 丙', 'B. 丁']);
  });

  it('选项包含在题元素内 → 归给该题（containment 优先）', () => {
    const q1 = q('1');
    const inner = document.createElement('div');
    inner.textContent = 'A. 内嵌选项';
    q1.appendChild(inner);
    const q2 = q('2');

    const groups = assignOptionsToQuestions([q1, q2], [
      { element: inner, text: 'A. 内嵌选项' },
    ]);
    expect(groups[0]).toHaveLength(1);
    expect(groups[1]).toHaveLength(0);
  });

  it('游离于所有题目之前的选项被丢弃', () => {
    const orphan = opt('A. 无主选项');
    const q1 = q('1');
    const o1 = opt('A. 甲');

    const groups = assignOptionsToQuestions([q1], [orphan, o1]);
    expect(groups[0]!.map((o) => o.text)).toEqual(['A. 甲']);
  });

  it('无选项 → 各题均为空数组', () => {
    const q1 = q('1');
    const q2 = q('2');
    const groups = assignOptionsToQuestions([q1, q2], []);
    expect(groups).toEqual([[], []]);
  });
});
