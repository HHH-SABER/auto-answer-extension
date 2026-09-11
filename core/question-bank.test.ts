import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  saveToBank,
  findInBank,
  listBank,
  deleteFromBank,
  bankSize,
  clearBank,
  setBankFeedback,
  markBankReviewed,
  getDueReviews,
  updateBankAnswer,
  getFromBank,
  exportBankJson,
  exportBankCsv,
} from './question-bank';

// 每个用例使用受控的系统时间。
// 注意：toFake 只伪造 Date——fake-indexeddb 依赖真实定时器调度事务回调，
// 默认的全套 fake timers 会让 IDB 请求永远挂起。
beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2026-09-11T08:00:00Z'), toFake: ['Date'] });
  await clearBank();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('question-bank 基础', () => {
  it('保存并按相似度命中', async () => {
    await saveToBank('1. 什么是HTML的全称？', '超文本标记语言', 'HTML 全称');
    const match = await findInBank('什么是HTML的全称');
    expect(match).not.toBeNull();
    expect(match!.answer).toBe('超文本标记语言');
    expect(match!.source).toBe('用户添加');
  });

  it('空题干/空答案抛错', async () => {
    await expect(saveToBank('。。', 'x')).rejects.toThrow('题目不能为空');
    await expect(saveToBank('题目', '')).rejects.toThrow('答案不能为空');
  });

  it('删除与计数', async () => {
    await saveToBank('题目甲', '答甲');
    await saveToBank('题目乙', '答乙');
    expect(await bankSize()).toBe(2);
    await deleteFromBank('题目甲');
    expect(await bankSize()).toBe(1);
    expect(await getFromBank('题目甲')).toBeUndefined();
  });

  it('重复保存同一题保留复习进度', async () => {
    await saveToBank('题目甲', '答甲');
    await markBankReviewed('题目甲', true); // stage 0 → 1
    await saveToBank('题目甲', '答甲-更新'); // 重新解析保存
    const entry = await getFromBank('题目甲');
    expect(entry!.reviewStage).toBe(1);
    expect(entry!.answer).toBe('答甲-更新');
  });
});

describe('question-bank 反馈与错题本', () => {
  it('保存时携带反馈', async () => {
    await saveToBank('题目甲', '错误答案', '', '用户反馈', 'wrong');
    const entry = await getFromBank('题目甲');
    expect(entry!.feedback).toBe('wrong');
  });

  it('setBankFeedback 标记有误 → 复习进度归零并排除出待复习', async () => {
    await saveToBank('题目甲', '答甲');
    await markBankReviewed('题目甲', true); // stage 1
    await setBankFeedback('题目甲', 'wrong');
    const entry = await getFromBank('题目甲');
    expect(entry!.reviewStage).toBe(0);
    expect(await getDueReviews()).toHaveLength(0);
  });

  it('updateBankAnswer 更正答案；确认正确后离开错题本', async () => {
    await saveToBank('题目甲', '错误答案', '', '用户反馈', 'wrong');
    await updateBankAnswer('题目甲', '正确答案');
    const entry = await getFromBank('题目甲');
    expect(entry!.answer).toBe('正确答案');
    await setBankFeedback('题目甲', 'correct');
    expect((await getFromBank('题目甲'))!.feedback).toBe('correct');
  });

  it('setBankFeedback 不存在的题目抛错', async () => {
    await expect(setBankFeedback('不存在', 'correct')).rejects.toThrow();
  });
});

describe('question-bank 间隔复习', () => {
  it('新记录未到期，跨过 1 天间隔后进入待复习', async () => {
    await saveToBank('题目甲', '答甲');
    expect(await getDueReviews()).toHaveLength(0); // 刚创建，未到期

    // 时间推进 1 天（stage 0 间隔）
    vi.setSystemTime(new Date('2026-09-12T08:00:01Z'));
    const due = await getDueReviews();
    expect(due).toHaveLength(1);
    expect(due[0]!.question).toBe('题目甲');
  });

  it('记住 → 按 stage 推进下一次间隔（stage 1 = 2 天）', async () => {
    await saveToBank('题目甲', '答甲');
    vi.setSystemTime(new Date('2026-09-12T08:00:01Z')); // 第 1 天到期
    expect(await getDueReviews()).toHaveLength(1);

    await markBankReviewed('题目甲', true); // stage 1，基线 = 现在
    expect(await getDueReviews()).toHaveLength(0); // 2 天后才再次到期

    vi.setSystemTime(new Date('2026-09-14T08:00:01Z')); // +2 天
    expect(await getDueReviews()).toHaveLength(1);
  });

  it('忘记 → 回到第 0 轮（次日再次到期）', async () => {
    await saveToBank('题目甲', '答甲');
    vi.setSystemTime(new Date('2026-09-12T08:00:01Z'));
    await markBankReviewed('题目甲', false); // 忘记 → stage 0，基线 = 现在
    expect(await getDueReviews()).toHaveLength(0);

    vi.setSystemTime(new Date('2026-09-13T08:00:01Z')); // +1 天
    expect(await getDueReviews()).toHaveLength(1);
  });

  it('完成全部 5 轮后不再进入待复习', async () => {
    await saveToBank('题目甲', '答甲');
    // 依次走完 5 轮（每次到点记住）
    const offsets = [1, 2, 4, 7, 15];
    let t = new Date('2026-09-11T08:00:00Z').getTime();
    for (const days of offsets) {
      t += days * 86400000 + 1000;
      vi.setSystemTime(new Date(t));
      expect(await getDueReviews()).toHaveLength(1);
      await markBankReviewed('题目甲', true);
      expect(await getDueReviews()).toHaveLength(0);
    }
    // 再过很久也不到期
    vi.setSystemTime(new Date(t + 365 * 86400000));
    expect(await getDueReviews()).toHaveLength(0);
  });
});

describe('question-bank 导出', () => {
  it('JSON 导出包含完整条目', async () => {
    await saveToBank('题目甲', '答甲', '解析甲', '通义千问 (Qwen)');
    const json = await exportBankJson();
    const parsed = JSON.parse(json);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].question).toBe('题目甲');
    expect(parsed[0].answer).toBe('答甲');
  });

  it('CSV 导出转义引号并含表头', async () => {
    await saveToBank('带"引号"的题', '答');
    const csv = await exportBankCsv();
    expect(csv.split('\r\n')[0]).toBe('question,answer,explanation,source,feedback,timestamp');
    expect(csv).toContain('"带""引号""的题"');
  });
});
