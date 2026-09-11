import {
  listBank,
  deleteFromBank,
  setBankFeedback,
  markBankReviewed,
  updateBankAnswer,
  getDueReviews,
  exportBankJson,
  exportBankCsv,
  clearBank,
  type BankEntry,
} from '../../core/question-bank';

type FilterMode = 'all' | 'wrong' | 'due';

let currentFilter: FilterMode = 'all';
let searchQuery = '';

const els = {
  statTotal: document.getElementById('stat-total')!,
  statWrong: document.getElementById('stat-wrong')!,
  statDue: document.getElementById('stat-due')!,
  search: document.getElementById('search') as HTMLInputElement,
  list: document.getElementById('list')!,
  status: document.getElementById('status')!,
};

function showStatus(message: string): void {
  els.status.textContent = message;
  setTimeout(() => {
    if (els.status.textContent === message) els.status.textContent = '';
  }, 2500);
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('zh-CN', { hour12: false });
}

/** 下载文本文件 */
function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function renderEntry(entry: BankEntry, due: boolean): HTMLElement {
  const card = document.createElement('div');
  card.className = 'entry';
  if (entry.feedback === 'wrong') card.classList.add('entry--wrong');
  if (due) card.classList.add('entry--due');

  const head = document.createElement('div');
  head.className = 'entry-head';
  const badges = document.createElement('span');
  const parts: string[] = [entry.source, fmtTime(entry.timestamp)];
  if (entry.feedback === 'wrong') parts.push('错题');
  if (entry.feedback === 'correct') parts.push('已确认');
  if (due) parts.push(`今日复习（第 ${(entry.reviewStage ?? 0) + 1} 轮）`);
  badges.textContent = parts.filter(Boolean).join(' · ');
  head.appendChild(badges);

  const q = document.createElement('div');
  q.className = 'entry-q';
  q.textContent = entry.question;

  const a = document.createElement('div');
  a.className = 'entry-a';
  a.textContent = `答案: ${entry.answer}`;

  card.append(head, q, a);
  if (entry.explanation) {
    const ex = document.createElement('div');
    ex.className = 'entry-ex';
    ex.textContent = entry.explanation;
    card.appendChild(ex);
  }

  // ---- 操作按钮 ----
  const ops = document.createElement('div');
  ops.className = 'entry-ops';
  const op = (label: string, fn: () => Promise<void>) => {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await fn();
        await load();
      } catch (err) {
        showStatus(`操作失败: ${err instanceof Error ? err.message : String(err)}`);
        btn.disabled = false;
      }
    });
    ops.appendChild(btn);
  };

  if (entry.feedback === 'wrong') {
    op('更正答案', async () => {
      const next = window.prompt('输入正确答案：', entry.answer);
      if (next !== null && next.trim()) await updateBankAnswer(entry.question, next);
    });
    op('确认正确', async () => setBankFeedback(entry.question, 'correct'));
  } else {
    op('标记答案有误', async () => setBankFeedback(entry.question, 'wrong'));
  }
  if (due) {
    op('记住 ✓', async () => markBankReviewed(entry.question, true));
    op('忘记', async () => markBankReviewed(entry.question, false));
  }
  op('删除', async () => {
    if (window.confirm('确定删除该条目？')) await deleteFromBank(entry.question);
    else throw new Error('已取消');
  });

  card.appendChild(ops);
  return card;
}

async function load(): Promise<void> {
  const [all, due] = await Promise.all([listBank(), getDueReviews()]);
  const dueKeys = new Set(due.map((e) => e.question));

  els.statTotal.textContent = `总数 ${all.length}`;
  const wrongCount = all.filter((e) => e.feedback === 'wrong').length;
  els.statWrong.textContent = `错题 ${wrongCount}`;
  els.statDue.textContent = `今日复习 ${due.length}`;

  const query = searchQuery.trim().toLowerCase();
  let entries = all;
  if (currentFilter === 'wrong') entries = entries.filter((e) => e.feedback === 'wrong');
  if (currentFilter === 'due') entries = entries.filter((e) => dueKeys.has(e.question));
  if (query) {
    entries = entries.filter(
      (e) => e.question.toLowerCase().includes(query) || e.answer.toLowerCase().includes(query),
    );
  }

  els.list.textContent = '';
  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent =
      all.length === 0
        ? '题库为空。在页面解析框点击「保存到题库」即可沉淀答案。'
        : '没有符合条件的条目。';
    els.list.appendChild(empty);
    return;
  }
  for (const entry of entries) {
    els.list.appendChild(renderEntry(entry, dueKeys.has(entry.question)));
  }
}

// ---- 事件绑定 ----
els.search.addEventListener('input', () => {
  searchQuery = els.search.value;
  void load();
});

document.querySelectorAll<HTMLButtonElement>('.filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentFilter = btn.dataset.filter as FilterMode;
    void load();
  });
});

document.getElementById('export-json')!.addEventListener('click', () => {
  void exportBankJson().then((json) =>
    download(`题库-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json'),
  );
});

document.getElementById('export-csv')!.addEventListener('click', () => {
  void exportBankCsv().then((csv) => {
    download(`题库-${new Date().toISOString().slice(0, 10)}.csv`, '\uFEFF' + csv, 'text/csv');
  });
});

document.getElementById('clear-bank')!.addEventListener('click', () => {
  if (!window.confirm('确定清空全部题库？此操作不可恢复。')) return;
  void clearBank().then(() => {
    showStatus('题库已清空');
    void load();
  });
});

void load();
