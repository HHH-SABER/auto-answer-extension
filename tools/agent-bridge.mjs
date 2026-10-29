#!/usr/bin/env node
/**
 * Agent 桥（人工/助手在环）：把插件发来的题目排队，由「我」（对话里的助手）读取并作答。
 *
 * 端点（与 tools/local-agent-server.mjs 的插件侧契约一致）：
 *   GET  /v1/agent/health      → { ok, version, transport }
 *   POST /v1/agent/answer      → SSE：stage → delta → done（等待 /admin/reply 或超时）
 * 运维端点（供助手轮询/作答，也可在浏览器里手动用）：
 *   GET  /admin/pending        → 当前待答题目列表
 *   POST /admin/reply          → { id, answer, explanation } 提交答案
 *   GET  /admin                → 简单控制台（查看待答 + 手动提交）
 *
 * 用法：
 *   node tools/agent-bridge.mjs [--port 8765] [--wait 110]
 */
import http from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = parseArgs(process.argv.slice(2));
const PORT = Number(args.port ?? 8765);
const WAIT_MS = Number(args.wait ?? 110) * 1000;
const VERSION = 'bridge-0.2.0';
/** 截图落地目录：助手可直接查看图片（字形加密时题干只能靠图） */
const INBOX_DIR = join(dirname(fileURLToPath(import.meta.url)), '.inbox');

/** dataURL → 本地文件，返回绝对路径 */
function saveImageDataUrl(id, dataUrl) {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.*)$/s.exec(String(dataUrl ?? ''));
  if (!match) return null;
  const ext = match[1] === 'jpg' ? 'jpeg' : match[1];
  try {
    mkdirSync(INBOX_DIR, { recursive: true });
    const file = join(INBOX_DIR, `q${id}.${ext}`);
    writeFileSync(file, Buffer.from(match[2], 'base64'));
    return file;
  } catch (err) {
    console.warn('[bridge] 截图保存失败:', err.message);
    return null;
  }
}

/** @type {Map<number, {id:number, reqId:string, question:string, options:string[], res:import('node:http').ServerResponse, createdAt:number, timer:NodeJS.Timeout}>} */
const pending = new Map();
let seq = 0;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { out[key] = next; i++; } else { out[key] = true; }
  }
  return out;
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'access-control-allow-origin': '*',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 把题目挂起，等助手作答 */
function enqueue(payload, res) {
  const id = ++seq;
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
    'access-control-allow-origin': '*',
  });
  const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  send({ type: 'stage', stage: 'thinking', detail: '等待助手作答' });

  const timer = setTimeout(() => {
    if (!pending.has(id)) return;
    send({ type: 'error', code: 'timeout', message: '助手未在等待时间内作答', retryable: true });
    res.write('data: [DONE]\n\n');
    res.end();
    pending.delete(id);
    console.log(`[bridge] #${id} 超时未答`);
  }, WAIT_MS);

  pending.set(id, {
    id,
    reqId: String(payload.reqId ?? ''),
    question: String(payload.question ?? ''),
    options: Array.isArray(payload.options) ? payload.options.map(String) : [],
    imagePath: saveImageDataUrl(id, payload.imageDataUrl),
    res,
    createdAt: Date.now(),
    timer,
  });
  const imageNote = pending.get(id).imagePath ? ` [截图 ${pending.get(id).imagePath}]` : '';
  console.log(`[bridge] #${id} 收到题目: ${String(payload.question ?? '').slice(0, 40)}${imageNote}`);
}

/** 提交答案并回传 SSE */
function reply(id, answer, explanation) {
  const item = pending.get(id);
  if (!item) return false;
  clearTimeout(item.timer);
  const send = (event) => item.res.write(`data: ${JSON.stringify(event)}\n\n`);
  const text = String(explanation ?? '');
  send({ type: 'stage', stage: 'answering' });
  if (text) send({ type: 'delta', explanation: text });
  send({ type: 'delta', answer: String(answer ?? '') });
  send({ type: 'done', answer: String(answer ?? ''), explanation: text });
  item.res.write('data: [DONE]\n\n');
  item.res.end();
  pending.delete(id);
  console.log(`[bridge] #${id} 已作答: ${answer}`);
  return true;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type,authorization',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    });
    return res.end();
  }

  if (url.pathname === '/v1/agent/health') {
    return json(res, 200, { ok: true, version: VERSION, transport: ['http-sse'], backend: 'assistant-in-the-loop' });
  }

  if (url.pathname === '/v1/agent/answer' && req.method === 'POST') {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return json(res, 400, { ok: false, error: 'invalid json' });
    }
    return enqueue(payload, res);
  }

  if (url.pathname === '/admin/pending') {
    const list = [...pending.values()].map((p) => ({
      id: p.id,
      reqId: p.reqId,
      question: p.question,
      options: p.options,
      imagePath: p.imagePath,
      ageMs: Date.now() - p.createdAt,
    }));
    return json(res, 200, list);
  }

  if (url.pathname === '/admin/reply' && req.method === 'POST') {
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return json(res, 400, { ok: false, error: 'invalid json' });
    }
    const ok = reply(Number(payload.id), payload.answer, payload.explanation);
    return json(res, ok ? 200 : 404, { ok });
  }

  if (url.pathname === '/admin') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(ADMIN_HTML);
  }

  return json(res, 404, { ok: false, error: 'not found' });
});

const ADMIN_HTML = `<!doctype html><meta charset="utf-8"><title>Agent 桥控制台</title>
<style>body{font:14px/1.6 system-ui;margin:24px;max-width:900px}h2{font-size:16px}
.q{border:1px solid #ddd;border-radius:8px;padding:12px;margin:12px 0}
textarea{width:100%;height:60px}input{width:100%;padding:6px;box-sizing:border-box}
button{padding:6px 14px;margin-top:6px}</style>
<h2>待答题目（每 2 秒刷新）</h2><div id="list">加载中…</div>
<script>
async function refresh(){
  const list = await (await fetch('/admin/pending')).json();
  const box = document.getElementById('list');
  if (!list.length) { box.textContent = '暂无待答题目，去页面上点「重新识别」'; return; }
  box.innerHTML = '';
  for (const q of list) {
    const el = document.createElement('div'); el.className = 'q';
    el.innerHTML = '<div><b>#' + q.id + '</b> ' + q.question.slice(0,200) + '</div>' +
      '<div style="color:#666">' + q.options.map((o,i)=>'ABCDEFGH'[i]+'. '+o).join(' | ') + '</div>' +
      '<input placeholder="答案（如 B 或选项内容）"/><textarea placeholder="解析（可选）"></textarea><button>提交</button>';
    el.querySelector('button').onclick = async () => {
      const answer = el.querySelector('input').value.trim();
      const explanation = el.querySelector('textarea').value.trim();
      await fetch('/admin/reply', {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:q.id,answer,explanation})});
      refresh();
    };
    box.appendChild(el);
  }
}
refresh(); setInterval(refresh, 2000);
</script>`;

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[bridge] listening http://127.0.0.1:${PORT}`);
  console.log(`[bridge] 插件端：GET /v1/agent/health  POST /v1/agent/answer`);
  console.log(`[bridge] 助手端：GET /admin/pending  POST /admin/reply  控制台 http://127.0.0.1:${PORT}/admin`);
  console.log(`[bridge] 单题等待上限 ${WAIT_MS / 1000}s`);
});

process.on('SIGINT', () => {
  for (const item of pending.values()) clearTimeout(item.timer);
  server.close(() => process.exit(0));
});
