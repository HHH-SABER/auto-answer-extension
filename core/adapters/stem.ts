/**
 * 平台适配器共用的题干提取。
 *
 * 容器命中（.questionLi / .u-questionItem / .examPaper_subject / .container-problem 等）时，
 * 通用增强提取会把选项一起带进题干；这里按适配器登记的顺序逐项删除选项文本，
 * 保持题干只含问题与材料。
 */
export function textWithoutOptions(element: Element, optionSelectors: string[]): string {
  const raw = (element as HTMLElement).innerText || element.textContent || '';
  let out = raw;
  try {
    element.querySelectorAll(optionSelectors.join(',')).forEach((opt) => {
      const optionText = ((opt as HTMLElement).innerText || opt.textContent || '').trim();
      if (optionText.length > 1) out = out.replace(optionText, ' ');
    });
  } catch {
    // 非法选择器/跨域节点：保持原文
  }
  return out;
}
