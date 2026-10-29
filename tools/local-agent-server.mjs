#!/usr/bin/env node
/**
 * 本地 Agent 参考实现（第一阶段联调用，不参与扩展构建）。
 *
 * 作用：把「插件 ↔ 本地 Agent」的完整链路跑通，同时作为 DSH 等后续实现的契约样板。
 *
 * 端点：
 *   GET  /v1/agent/health          健康探测   → { ok, version, transport }
 *   POST /v1/agent/answer          答题（SSE）→ AgentEvent 流
 *   WS   /v1/agent/ws              WebSocket  → 同语义事件流（需 npm i -D ws）
 *
 * 运行：
 *   node tools/local-agent-server.mjs                     # 默认 mock，端口 8765
 *   node tools/local-agent-server.mjs --port 9000 --token secret
 *   node tools/local-agent-server.mjs --upstream http://127.0.0.1:11434/v1 --model qwen2.5:7b
 */
import http from 'node:http';

const VERSION = '0.1.0';
const args = parseArgs(process.argv.slice(2));
const PORT = Number(args.port ?? 8765);
const TOKEN = args.token ?? '';
const UPSTREAM = args.upstream ?? '';
const MODEL = args.model ?? '';
const UPSTREAM_KEY = args.key ?? '';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

function log(...parts) {
  console.log('[agent]', ...parts);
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

function authorized(req) {
  if (!TOKEN) return true;
  return (req.headers.authorization ?? '') === `Bearer ${TOKEN}`;
}

/** 简易延迟 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Mock 策略：可离线跑通全链路，回答确定、可断言。
 * 真实能力由 --upstream 转发到任意 OpenAI 兼容模型。
 */
function mockAnswer({ question, options }) {
  const text = String(question ?? '');
  const opts = Array.isArray(options) ? options : [];
  const letters = 'ABCDEFGH';

  let index = 0;
  const inline = /([A-H])\s*[.、)）:：]/.exec(text)?.[1];
  if (inline) index = Math.max(0, letters.indexOf(inline));

  // 简单算术题：直接把结果算出来，便于联调时肉眼确认链路通畅
  const arithmetic = /^\s*(-?\d+)\s*([+\-*/])\s*(-?\d+)\s*=?\s*\??\s*$/.exec(text);
  if (arithmetic) {
    const a = Number(arithmetic[1]);
    const b = Number(arithmetic[3]);
    const op = arithmetic[2];
    const value = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
    const hit = opts.findIndex((o) => String(o).replace(/^[A-H][.、)）:：]\s*/, '').trim() === String(value));
    index = hit >= 0 ? hit : 0;
  } else if (opts.length > 0 && index >= opts.length) {
    index = 0;
  }

  const letter = opts.length > 0 ? letters[index] ?? 'A' : '';
  const optionText = opts[index] ? String(opts[index]) : '';
  return {
    answer: optionText || letter || 'A',
    explanation: `本地 Agent（mock）依据题干与选项推导：${text.slice(0, 60) || '（无题干）'} → 选择 ${letter || 'A'}。`,
    confidence: 0.82,
  };
}

/** 转发到 OpenAI 兼容端点 */
async function upstreamAnswer({ question, options, imageDataUrl, locale }) {
  const optionsText = (options ?? []).map((o, i) => `${'ABCDEFGH'[i] ?? i + 1}. ${o}`).join('\n');
  const system =
    '你是一个答题 Agent。请只输出 JSON：{"answer":"选项字母或答案","explanation":"简明中文解析"}。' +
    (locale === 'en' ? ' Answer in English.' : '');
  const userParts = [`题目：${question}`];
  if (optionsText) userParts.push(`选项：\n${optionsText}`);
  if (imageDataUrl) userParts.push('（题干含图片，请依据图片作答）');

  const content = imageDataUrl
    ? [
        { type: 'text', text: userParts.join('\n') },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ]
    : userParts.join('\n');

  const res = await fetch(`${UPSTREAM.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(UPSTREAM_KEY ? { authorization: `Bearer ${UPSTREAM_KEY}` } : {}),
    },
    body: JSON.stringify({
      model: MODEL || 'default',
      messages: [
        { role: 'system', content: system },
        { role: 'user', content },
      ],
      temperature: 0.1,
    }),
  });
  if (!res.ok) throw new Error(`upstream ${res.status}: ${await res.text().catch(() => '')}`);
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content ?? '';
  const parsed = extractJson(raw);
  return {
    answer: String(parsed?.answer ?? raw.trim().slice(0, 40) ?? ''),
    explanation: String(parsed?.explanation ?? ''),
    confidence: typeof parsed?.confidence === 'number' ? parsed.confidence : undefined,
  };
}

function extractJson(text) {
  const direct = tryParse(text);
  if (direct) return direct;
  const match = /\{[\s\S]*\}/.exec(text);
  return match ? tryParse(match[0]) : null;
}

function tryParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** 统一的作答入口 */
async function produce(request) {
  return UPSTREAM ? upstreamAnswer(request) : mockAnswer(request);
}

/** SSE 输出：stage → 逐字 delta → done */
async function streamAnswer(res, request) {
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
    'access-control-allow-origin': '*',
  });

  const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
  const startedAt = Date.now();

  try {
    send({ type: 'stage', stage: 'thinking' });
    const result = await produce(request);
    send({ type: 'stage', stage: 'answering' });

    // 逐字推送，模拟真实模型增量（也验证插件侧 STREAM_DELTA 链路）
    const explanation = result.explanation ?? '';
    for (let i = 0; i < explanation.length; i += 4) {
      send({ type: 'delta', explanation: explanation.slice(0, i + 4) });
      await sleep(12);
    }
    send({ type: 'delta', answer: result.answer });
    send({
      type: 'done',
      answer: result.answer,
      explanation,
      confidence: result.confidence,
    });
    log(`answer ok in ${Date.now() - startedAt}ms: ${String(request.question).slice(0, 30)}`);
  } catch (err) {
    send({
      type: 'error',
      code: 'server',
      message: err instanceof Error ? err.message : String(err),
      retryable: true,
    });
  } finally {
    res.write('data: [DONE]\n\n');
    res.end();
  }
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

  if (url.pathname === '/v1/agent/health' && req.method === 'GET') {
    return json(res, 200, {
      ok: true,
      version: VERSION,
      transport: ['http-sse', 'ws'],
      backend: UPSTREAM ? `upstream:${MODEL || 'default'}` : 'mock',
    });
  }

  if (url.pathname === '/v1/agent/answer' && req.method === 'POST') {
    if (!authorized(req)) return json(res, 401, { ok: false, error: 'unauthorized' });
    let payload;
    try {
      payload = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return json(res, 400, { ok: false, error: 'invalid json' });
    }
    return streamAnswer(res, {
      reqId: payload.reqId ?? 'unknown',
      question: payload.question ?? '',
      options: payload.options ?? [],
      imageDataUrl: payload.imageDataUrl,
      locale: payload.locale === 'en' ? 'en' : 'zh',
    });
  }

  return json(res, 404, { ok: false, error: 'not found' });
});

// ---- WebSocket（可选，需要 npm i -D ws）----
async function attachWebSocket() {
  let WebSocketServer;
  try {
    ({ WebSocketServer } = await import('ws'));
  } catch {
    log('未安装 ws，WebSocket 端点未启用（HTTP+SSE 仍可用）。需要时执行：npm i -D ws');
    return;
  }

  const wss = new WebSocketServer({ server, path: '/v1/agent/ws' });
  wss.on('connection', (socket) => {
    const state = { timer: null };

    const send = (event) => {
      if (socket.readyState === 1) socket.send(JSON.stringify(event));
    };

    socket.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return send({ type: 'error', code: 'protocol', message: 'invalid json', retryable: false });
      }

      if (msg.type === 'ping') return send({ type: 'pong' });
      if (msg.type !== 'ask') return;
      if (TOKEN && msg.token !== TOKEN) {
        return send({ reqId: msg.reqId, type: 'error', code: 'auth', message: 'unauthorized', retryable: false });
      }

      state.reqId = msg.reqId;      try {
        send({ reqId: msg.reqId, type: 'stage', stage: 'thinking' });
        const result = await produce({
          reqId: msg.reqId,
          question: msg.question ?? '',
          options: msg.options ?? [],
          imageDataUrl: msg.imageDataUrl,
          locale: msg.locale === 'en' ? 'en' : 'zh',
        });
        const explanation = result.explanation ?? '';
        for (let i = 0; i < explanation.length; i += 8) {
          send({ reqId: msg.reqId, type: 'delta', explanation: explanation.slice(0, i + 8) });
          await sleep(10);
        }
        send({ reqId: msg.reqId, type: 'delta', answer: result.answer });
        send({
          reqId: msg.reqId,
          type: 'done',
          answer: result.answer,
          explanation,
          confidence: result.confidence,
        });
      } catch (err) {
        send({
          reqId: msg.reqId,
          type: 'error',
          code: 'server',
          message: err instanceof Error ? err.message : String(err),
          retryable: true,
        });
      }
    });

    socket.on('close', () => clearInterval(state.timer));
  });

  log('WebSocket 端点已启用：ws://127.0.0.1:' + PORT + '/v1/agent/ws');
}

server.listen(PORT, '127.0.0.1', async () => {
  log(`listening on http://127.0.0.1:${PORT}`);
  log(`backend: ${UPSTREAM ? `upstream ${UPSTREAM} (${MODEL || 'default'})` : 'mock'}`);
  log(`health: curl http://127.0.0.1:${PORT}/v1/agent/health`);
  await attachWebSocket();
});

process.on('SIGINT', () => {
  log('shutting down');
  server.close(() => process.exit(0));
});
