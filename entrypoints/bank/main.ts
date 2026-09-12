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
import { applyI18n, getLocale, t } from '../../core/i18n';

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
  if (Number.isNaN(d.getTime())) return '';
  const localeTag = getLocale() === 'zh' ? 'zh-CN' : 'en-US';
  return d.toLocaleString(localeTag, { hour12: false });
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
  if (entry.feedback === 'wrong') parts.push(t('bank.badgeWrong'));
  if (entry.feedback === 'correct') parts.push(t('bank.badgeCorrect'));
  if (due) parts.push(t('bank.badgeDue', (entry.reviewStage ?? 0) + 1));
  badges.textContent = parts.filter(Boolean).join(' · ');
  head.appendChild(badges);

  const q = document.createElement('div');
  q.className = 'entry-q';
  q.textContent = entry.question;

  const a = document.createElement('div');
  a.className = 'entry-a';
  a.textContent = t('bank.answerPrefix', entry.answer);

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
        showStatus(t('bank.opFailed', err instanceof Error ? err.message : String(err)));
        btn.disabled = false;
      }
    });
    ops.appendChild(btn);
  };

  if (entry.feedback === 'wrong') {
    op(t('bank.opFix'), async () => {
      const next = window.prompt(t('bank.promptAnswer'), entry.answer);
      if (next !== null && next.trim()) await updateBankAnswer(entry.question, next);
    });
    op(t('bank.opConfirm'), async () => setBankFeedback(entry.question, 'correct'));
  } else {
    op(t('bank.opMarkWrong'), async () => setBankFeedback(entry.question, 'wrong'));
  }
  if (due) {
    op(t('bank.opRemember'), async () => markBankReviewed(entry.question, true));
    op(t('bank.opForget'), async () => markBankReviewed(entry.question, false));
  }
  op(t('bank.opDelete'), async () => {
    if (window.confirm(t('bank.confirmDelete'))) await deleteFromBank(entry.question);
    else throw new Error(t('bank.cancelled'));
  });

  card.appendChild(ops);
  return card;
}

async function load(): Promise<void> {
  const [all, due] = await Promise.all([listBank(), getDueReviews()]);
  const dueKeys = new Set(due.map((e) => e.question));

  els.statTotal.textContent = t('bank.statTotal', all.length);
  const wrongCount = all.filter((e) => e.feedback === 'wrong').length;
  els.statWrong.textContent = t('bank.statWrong', wrongCount);
  els.statDue.textContent = t('bank.statDue', due.length);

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
    empty.textContent = all.length === 0 ? t('bank.empty') : t('bank.emptyFiltered');
    els.list.appendChild(empty);
    return;
  }
  for (const entry of entries) {
    els.list.appendChild(renderEntry(entry, dueKeys.has(entry.question)));
  }
}

// ---- 静态文案（中/英） ----
applyI18n(document);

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
    download(`${t('bank.filenamePrefix')}-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json'),
  );
});

document.getElementById('export-csv')!.addEventListener('click', () => {
  void exportBankCsv().then((csv) => {
    download(
      `${t('bank.filenamePrefix')}-${new Date().toISOString().slice(0, 10)}.csv`,
      '\uFEFF' + csv,
      'text/csv',
    );
  });
});

document.getElementById('clear-bank')!.addEventListener('click', () => {
  if (!window.confirm(t('bank.confirmClear'))) return;
  void clearBank().then(() => {
    showStatus(t('bank.cleared'));
    void load();
  });
});

void load();