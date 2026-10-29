# 本地 Agent 联调说明

插件侧把「本地 Agent」抽象成 `AgentTransport` 契约（见 `core/agent/protocol.ts`）。
本目录的 `local-agent-server.mjs` 是该契约的**参考实现**，用于第一阶段联调；
DSH 等后续实现只要满足同样的端点语义即可直接接入，无需改插件代码。

## 启动

```bash
# 默认 mock 后端（离线可跑，答案确定、便于断言）
node tools/local-agent-server.mjs

# 指定端口与令牌
node tools/local-agent-server.mjs --port 9000 --token my-secret

# 转发到任意 OpenAI 兼容模型（含本机 Ollama）
node tools/local-agent-server.mjs --upstream http://127.0.0.1:11434/v1 --model qwen2.5:7b
```

WebSocket 端点需要 `ws`（已在 devDependencies 中）：

```bash
npm i -D ws
```

## 端点契约

### `GET /v1/agent/health`

```json
{ "ok": true, "version": "0.1.0", "transport": ["http-sse", "ws"], "backend": "mock" }
```

### `POST /v1/agent/answer`（`text/event-stream`）

请求体：

```json
{
  "reqId": "req_xxx",
  "question": "1+1=?",
  "options": ["1", "2", "3", "4"],
  "imageDataUrl": "data:image/jpeg;base64,...",
  "locale": "zh"
}
```

响应为 SSE，每帧一个 `AgentEvent`，最后一帧固定 `data: [DONE]`：

```
data: {"type":"stage","stage":"thinking"}

data: {"type":"delta","explanation":"本地 A"}

data: {"type":"delta","answer":"2"}

data: {"type":"done","answer":"2","explanation":"...","confidence":0.82}

data: [DONE]
```

错误帧：

```
data: {"type":"error","code":"server","message":"upstream 502","retryable":true}
```

### `WS /v1/agent/ws`

客户端连上后发送：

```json
{ "type": "ask", "reqId": "req_xxx", "question": "...", "options": [], "token": "可选" }
```

服务端推送与 SSE 相同语义的事件（多一个 `reqId` 字段）。心跳：客户端发 `{"type":"ping"}`，服务端回 `{"type":"pong"}`。

## 插件侧配置

设置页 →「本地 Agent」：

| 配置 | 说明 |
|---|---|
| 启用 | 打开后才参与答题（默认关闭） |
| 切换策略 | 云端优先（fallback）/ 本地优先 / 仅本地 |
| 通信方式 | HTTP + SSE 或 WebSocket（WS 需 Chrome MV3） |
| 端点 | 默认 `http://127.0.0.1:8765`（WS 会自动换算为 `ws://.../v1/agent/ws`） |
| 访问令牌 | 可选，放在 `Authorization: Bearer` 头 / WS 的 `token` 字段 |

## 降级行为

| 场景 | 行为 |
|---|---|
| 云端未配置 | 直接走本地 Agent |
| 云端 401/403、429、5xx、超时、网络错误 | 自动切本地 Agent |
| 本地 Agent 连续失败 3 次 | 熔断 60 秒，期间只用云端 |
| 两端都不可用 | 抛出可读错误（含端点地址提示） |
| 用户取消 | 不降级 |

## 自测

```bash
curl -s http://127.0.0.1:8765/v1/agent/health
curl -N -X POST http://127.0.0.1:8765/v1/agent/answer \
  -H 'content-type: application/json' \
  -d '{"reqId":"t1","question":"1+1=?","options":["1","2","3","4"],"locale":"zh"}'

# 真连测试（HTTP 传输 + SSE 解析 + 错误分类）
AGENT_E2E=1 npx vitest run tests/agent-live.test.ts
```

## 人工/助手在环：`agent-bridge.mjs`

`local-agent-server.mjs` 是自动作答（mock 或转发模型）；`agent-bridge.mjs` 则是**把题目挂起，等人（或对话里的助手）作答**，用于没有任何 API 密钥时的联调。

```bash
node tools/agent-bridge.mjs --port 8765 --wait 60
```

- 插件侧契约与 `local-agent-server.mjs` 完全一致（`/v1/agent/health`、`/v1/agent/answer`），设置页端点填 `http://127.0.0.1:8765` 即可
- `GET /admin/pending` 查看待答题目（含 id、题干、选项、等待时长）
- `POST /admin/reply` 提交答案：`{ "id": 1, "answer": "B", "explanation": "..." }`
- `http://127.0.0.1:8765/admin` 是可视化控制台，可直接在浏览器里填答案
- 单题等待超过 `--wait` 秒仍未作答 → 回 `{type:"error",code:"timeout"}`，插件侧按超时降级
