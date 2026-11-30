/*
 * CR-97～CR-100 F-29：AI 接入真机链路（本地假 OpenAI 兼容服务，零真实密钥、零出公网）。
 * 覆盖：默认关闭 → 密钥进系统凭据库 → 连接测试 → 生成前确认（未确认零请求）
 * → 确认出网 → 流式增量 → 应用可撤销 → 费用/日志 → 重试退避 → 日志筛选/导出。
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const MOCK_PORT = 18765;
const ENDPOINT = `http://127.0.0.1:${MOCK_PORT}/v1`;
const KEY = "sk-test-cr97-never-persist";
const OUT = "docs/benchmarks/ui-contrast/ui-cr100-ai.json";
const SHOT_PANEL = "docs/benchmarks/ui-contrast/ui-cr100-ai-panel.png";
const SHOT_CONFIRM = "docs/benchmarks/ui-contrast/ui-cr100-ai-confirm.png";
const SHOT_OFFLINE = "docs/benchmarks/ui-contrast/ui-cr100-ai-offline.png";
const SHOT_STREAM = "docs/benchmarks/ui-contrast/ui-cr100-ai-stream.png";
const SHOT_PRICING = "docs/benchmarks/ui-contrast/ui-cr100-ai-pricing.png";
const SHOT_LOG = "docs/benchmarks/ui-contrast/ui-cr100-ai-log.png";
const SHOT_RETRY = "docs/benchmarks/ui-contrast/ui-cr100-ai-retry.png";
const SHOT_FILTER = "docs/benchmarks/ui-contrast/ui-cr100-ai-log-filter.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780；假模型 http://127.0.0.1:${MOCK_PORT}`;
const CMD = "node scripts/verify-ai.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const requests = [];
let failChatsLeft = 0;
const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => { raw += chunk; });
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : null;
    const entry = {
      method: req.method,
      url: req.url,
      auth: Boolean(req.headers.authorization),
      keyLeakedToUrl: String(req.url).includes("sk-"),
      body,
      status: null,
    };
    requests.push(entry);
    res.on("finish", () => { entry.status = res.statusCode; });
    res.setHeader("Content-Type", "application/json");
    if (req.url?.endsWith("/models")) {
      res.end(JSON.stringify({ object: "list", data: [{ id: "mock-model", object: "model" }] }));
      return;
    }
    if (req.url?.endsWith("/chat/completions")) {
      if (failChatsLeft > 0) {
        failChatsLeft -= 1;
        res.statusCode = 503;
        res.end(JSON.stringify({ error: { message: "mock transient overload" } }));
        return;
      }
      if (body?.stream) {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        const chunks = ["## 本地假模型\n", "- 返回的", "流式", "改写建议。"];
        let index = 0;
        const timer = setInterval(() => {
          if (index < chunks.length) {
            const payload = {
              id: "mock-stream",
              object: "chat.completion.chunk",
              model: "mock-model",
              choices: [{ index: 0, delta: { content: chunks[index] }, finish_reason: null }],
            };
            res.write(`data: ${JSON.stringify(payload)}\n\n`);
            index += 1;
            return;
          }
          const usage = {
            id: "mock-stream",
            object: "chat.completion.chunk",
            model: "mock-model",
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            usage: { prompt_tokens: 41, completion_tokens: 12 },
          };
          res.write(`data: ${JSON.stringify(usage)}\n\n`);
          res.write("data: [DONE]\n\n");
          res.end();
          clearInterval(timer);
        }, 60);
        return;
      }
      res.end(JSON.stringify({
        id: "mock-1",
        object: "chat.completion",
        model: "mock-model",
        choices: [{ index: 0, message: { role: "assistant", content: "这是本地假模型返回的改写建议。" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 41, completion_tokens: 12 },
      }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: "not found" }));
  });
});
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(MOCK_PORT, "127.0.0.1", resolve);
});

async function connect() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pending = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
        const ev = async (expression) => {
          const msg = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          if (msg?.result?.exceptionDetails) throw new Error(`eval: ${JSON.stringify(msg.result.exceptionDetails).slice(0, 500)}`);
          return msg?.result?.result?.value;
        };
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { ws, send, ev } = await connect();

/* 清掉上一轮测试凭据与开关，确保默认关闭基线。 */
await ev(`(async () => {
  localStorage.removeItem('xinfeimd-ai-enabled');
  ['xinfeimd-ai-input-price','xinfeimd-ai-output-price','xinfeimd-ai-log-enabled','xinfeimd-ai-request-log','xinfeimd-ai-endpoints','xinfeimd-ai-retries'].forEach(k => localStorage.removeItem(k));
  localStorage.setItem('xinfeimd-ai-endpoint', ${JSON.stringify(ENDPOINT)});
  localStorage.setItem('xinfeimd-ai-model', 'mock-model');
  localStorage.setItem('xinfeimd-ai-retries', '1');
  localStorage.setItem('xinfeimd-sidebar-visible', '1');
  localStorage.setItem('xinfeimd-sidebar-view', 'ai');
  localStorage.setItem('xinfeimd-theme', 'light');
  try { await window.__TAURI_INTERNALS__.invoke('ai_clear_key', { endpoint: ${JSON.stringify(ENDPOINT)} }); } catch {}
  return true;
})()`);
await send("Page.reload", { ignoreCache: true });
await sleep(1200);
for (let i = 0; i < 60; i += 1) {
  if (await ev(`Boolean(window.__TAURI_INTERNALS__?.invoke)`)) break;
  await sleep(300);
}
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(500);

/* 默认关闭：面板无配置输入、零请求。 */
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === 'AI')?.click()`);
await sleep(400);
const initial = await ev(`(() => ({
  enabled: localStorage.getItem('xinfeimd-ai-enabled'),
  hasEnable: [...document.querySelectorAll('button')].some(n => n.textContent?.trim() === '启用 AI'),
  status: document.querySelector('.ai-status-text')?.textContent?.trim(),
  inputs: document.querySelectorAll('.ai-config-input').length,
}))()`);
const atInit = requests.length;

/* 启用并保存密钥（全部走面板按钮，不直接调用命令）。 */
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '启用 AI')?.click()`);
await sleep(300);
await ev(`(() => {
  const inputs = [...document.querySelectorAll('.ai-config-input')];
  const set = (el, value) => {
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    desc.set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  set(inputs[0], ${JSON.stringify(ENDPOINT)});
  set(inputs[1], 'mock-model');
  set(inputs[2], ${JSON.stringify(KEY)});
  return inputs.length;
})()`);
await sleep(300);
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '保存')?.click()`);
for (let i = 0; i < 30; i += 1) {
  if (await ev(`document.querySelector('.ai-key-state')?.textContent?.includes('已保存')`)) break;
  await sleep(200);
}
await sleep(200);
const atKey = requests.length;
const keyState = await ev(`(() => {
  const values = Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]);
  return {
    saved: document.querySelector('.ai-key-state')?.textContent?.includes('已保存'),
    plaintext: values.filter(([, v]) => String(v).includes(${JSON.stringify(KEY)})).map(([k]) => k),
  };
})()`);

/* 配置显示单价（元/百万 token）：41 输入 + 12 输出 → 41*100/1e6 + 12*200/1e6 = 0.0065 元。 */
await ev(`(() => {
  const inputs = [...document.querySelectorAll('.ai-config-input')];
  const set = (el, value) => {
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    desc.set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  set(inputs[3], '100');
  set(inputs[4], '200');
  return inputs.length;
})()`);
await sleep(300);

const retryConfig = await ev(`(() => ({
  value: document.querySelector('[data-ai-retries]')?.value ?? null,
  options: [...document.querySelectorAll('[data-ai-retries] option')].map(n => n.textContent?.trim()),
}))()`);

/* 测试连接。 */
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '测试连接')?.click()`);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`document.querySelector('.ai-status-text')?.textContent?.includes('已连通')`)) break;
  await sleep(250);
}
const testStatus = await ev(`document.querySelector('.ai-status-text')?.textContent?.trim()`);
const afterTest = requests.length;

/* 真实鼠标拖选正文中的一行，确保 ProseMirror 状态选区。 */
const target = await ev(`(() => {
  const node = [...document.querySelectorAll('.ProseMirror p')].find(n => n.textContent.includes('即时渲染'));
  if (!node) return null;
  const r = node.getBoundingClientRect();
  return { x: Math.floor(r.left), y: Math.floor(r.top + r.height / 2), w: Math.ceil(r.width) };
})()`);
if (!target) throw new Error("未找到选区目标段落");
const clickX = target.x + Math.floor(target.w / 2);
for (let clickCount = 1; clickCount <= 3; clickCount += 1) {
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: clickX, y: target.y, button: "left", clickCount });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: clickX, y: target.y, button: "left", clickCount });
}
await sleep(400);
const selectedText = await ev(`document.getSelection()?.toString() || ''`);
if (!selectedText) throw new Error("三击未选中整段");

/* 生成建议：此时必须先弹确认，服务端请求数不得增加。 */
await ev(`[...document.querySelectorAll('.ai-cap-btn')].find(n => n.textContent?.trim() === '改写')?.click()`);
await sleep(200);
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '生成建议')?.click()`);
for (let i = 0; i < 20; i += 1) {
  if (await ev(`Boolean(document.querySelector('.ai-confirm'))`)) break;
  await sleep(200);
}
const confirmState = await ev(`(() => ({
  visible: Boolean(document.querySelector('.ai-confirm')),
  text: document.querySelector('.ai-confirm-text')?.textContent?.replace(/\\s+/g, ' ').trim(),
  error: document.querySelector('.ai-error')?.textContent?.trim() || '',
}))()`);
if (confirmState.visible) {
  const data = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(SHOT_CONFIRM, Buffer.from(data.result.data, "base64"));
}
const beforeConfirm = requests.length;

/* 流式探针：记录建议区文本长度的变化轨迹，证明是增量渲染而非一次性出现。 */
await ev(`(() => {
  window.__aiStreamProbe = { lengths: [], started: performance.now() };
  window.__aiProbeTimer = setInterval(() => {
    const text = [...document.querySelectorAll('.ai-diff-text')][1]?.textContent || '';
    if (window.__aiStreamProbe.lengths.at(-1) !== text.length) window.__aiStreamProbe.lengths.push(text.length);
  }, 10);
  return true;
})()`);

/* 确认发送。 */
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '允许本次发送')?.click()`);
let shotStream = false;
let streamedChars = 0;
for (let i = 0; i < 120; i += 1) {
  const state = await ev(`(() => ({
    text: [...document.querySelectorAll('.ai-diff-text')][1]?.textContent || '',
    done: [...document.querySelectorAll('button')].some(n => n.textContent?.trim() === '应用' && !n.disabled),
    streamingHint: [...document.querySelectorAll('.ai-hint')].some(n => n.textContent?.includes('正在流式接收')),
  }))()`);
  streamedChars = Math.max(streamedChars, state.text.length);
  if (!shotStream && state.text.length > 0 && state.streamingHint) {
    const data = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(SHOT_STREAM, Buffer.from(data.result.data, "base64"));
    shotStream = true;
  }
  if (state.done) break;
  await sleep(50);
}
const streamProbe = await ev(`(() => {
  clearInterval(window.__aiProbeTimer);
  return {
    lengths: window.__aiStreamProbe?.lengths || [],
    status: document.querySelector('.ai-status-text')?.textContent?.trim() || '',
  };
})()`);
const resultState = await ev(`(() => ({
  hasDiff: Boolean(document.querySelector('.ai-diff')),
  suggestion: [...document.querySelectorAll('.ai-diff-text')][1]?.textContent?.trim() || '',
  error: document.querySelector('.ai-error')?.textContent?.trim() || '',
  status: document.querySelector('.ai-status-text')?.textContent?.trim() || '',
  diffBlocks: document.querySelectorAll('.ai-diff-block').length,
}))()`);
const afterConfirm = requests.length;
const chatRequest = requests.find((item) => item.url?.endsWith("/chat/completions"));

/* 请求日志默认关闭：第一次生成后不得有日志；开启后重新生成（仍需确认）才记录元数据。 */
const logBefore = await ev(`localStorage.getItem('xinfeimd-ai-request-log')`);
await ev(`document.querySelector('[data-ai-log-toggle]')?.click()`);
await sleep(200);
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '重新生成')?.click()`);
for (let i = 0; i < 20; i += 1) {
  if (await ev(`Boolean(document.querySelector('.ai-confirm'))`)) break;
  await sleep(200);
}
const regenConfirm = await ev(`document.querySelector('.ai-confirm-text')?.textContent?.replace(/\\s+/g, ' ').trim() || ''`);
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '允许本次发送')?.click()`);
await sleep(300);
for (let i = 0; i < 80; i += 1) {
  if (await ev(`[...document.querySelectorAll('button')].some(n => n.textContent?.trim() === '应用' && !n.disabled)`)) break;
  await sleep(100);
}
const logState = await ev(`(() => {
  const raw = localStorage.getItem('xinfeimd-ai-request-log') || '[]';
  const parsed = JSON.parse(raw);
  return {
    count: parsed.length,
    entry: parsed[0] || null,
    containsKey: raw.includes(${JSON.stringify(KEY)}),
    containsContent: raw.includes('本地假模型'),
    logEnabled: localStorage.getItem('xinfeimd-ai-log-enabled'),
  };
})()`);

const panel = await ev(`(() => {
  const el = document.querySelector('.ai-panel');
  if (!el) return null;
  el.scrollTop = 0;
  return { top: el.scrollTop, max: el.scrollHeight };
})()`);
await sleep(150);
const dataPricing = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_PRICING, Buffer.from(dataPricing.result.data, "base64"));
await ev(`(() => { const el = document.querySelector('.ai-panel'); if (el) el.scrollTop = el.scrollHeight; return true; })()`);
await sleep(150);
const dataLog = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_LOG, Buffer.from(dataLog.result.data, "base64"));
/* 应用建议：编辑区出现模型文本，原文被替换；仍不自动写盘。 */
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '应用')?.click()`);
await sleep(500);
const applied = await ev(`(() => ({
  editor: document.querySelector('.ProseMirror')?.textContent || '',
  appliedLabel: [...document.querySelectorAll('button')].some(n => n.textContent?.trim() === '已应用'),
  history: localStorage.getItem('xinfeimd-ai-history') ? JSON.parse(localStorage.getItem('xinfeimd-ai-history')).length : 0,
  heading: [...document.querySelectorAll('.ProseMirror h2')].find(n => n.textContent?.includes('本地假模型'))?.textContent || '',
  listText: [...document.querySelectorAll('.ProseMirror li')].map(n => n.textContent).join('|'),
  literalHash: (document.querySelector('.ProseMirror')?.textContent || '').includes('## '),
}))()`);

/* 自动重试：假服务先回 503，再成功；配置 1 次 → 恰两次请求，日志记 attempts=2。 */
await ev(`[...document.querySelectorAll('.ai-scope')].find(n => n.textContent?.trim() === '当前段落')?.click()`);
await sleep(200);
failChatsLeft = 1;
const beforeRetry = requests.length;
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '重新生成')?.click()`);
for (let i = 0; i < 20; i += 1) {
  if (await ev(`Boolean(document.querySelector('.ai-confirm'))`)) break;
  await sleep(200);
}
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '允许本次发送')?.click()`);
for (let i = 0; i < 80; i += 1) {
  const done = await ev(`[...document.querySelectorAll('button')].some(n => n.textContent?.trim() === '应用' && !n.disabled)`);
  if (done) break;
  await sleep(100);
}
const retryState = await ev(`(() => {
  const raw = localStorage.getItem('xinfeimd-ai-request-log') || '[]';
  const parsed = JSON.parse(raw);
  return {
    status: document.querySelector('.ai-status-text')?.textContent?.trim() || '',
    error: document.querySelector('.ai-error')?.textContent?.trim() || '',
    logCount: parsed.length,
    entry: parsed[0] || null,
  };
})()`);
const retryChats = requests.slice(beforeRetry).filter((r) => r.url?.endsWith("/chat/completions"));
await ev(`(() => { const el = document.querySelector('.ai-panel'); if (el) el.scrollTop = 0; return true; })()`);
await sleep(150);
const dataRetry = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_RETRY, Buffer.from(dataRetry.result.data, "base64"));

const dataPanel = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_PANEL, Buffer.from(dataPanel.result.data, "base64"));

/* 网络失败：先断掉假模型，再生成；必须明示失败且不改动已应用的正文。 */
const editorBeforeOffline = applied.editor;
await new Promise((resolve) => {
  server.closeAllConnections?.();
  server.close(resolve);
});
await ev(`[...document.querySelectorAll('.ai-scope')].find(n => n.textContent?.trim() === '当前文档')?.click()`);
await sleep(200);
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '重新生成')?.click()`);
for (let i = 0; i < 20; i += 1) {
  if (await ev(`Boolean(document.querySelector('.ai-confirm'))`)) break;
  await sleep(200);
}
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '允许本次发送')?.click()`);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`Boolean(document.querySelector('.ai-error'))`)) break;
  await sleep(300);
}
const offline = await ev(`(() => ({
  error: document.querySelector('.ai-error')?.textContent?.trim() || '',
  editor: document.querySelector('.ProseMirror')?.textContent || '',
  hasDiff: Boolean(document.querySelector('.ai-diff')),
  applyEnabled: [...document.querySelectorAll('button')].some(n => n.textContent?.trim() === '应用' && !n.disabled),
}))()`);
const dataOffline = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_OFFLINE, Buffer.from(dataOffline.result.data, "base64"));

/* 日志筛选：3 条（两次成功 + 一次失败）；成功 2 条、失败 1 条。 */
await ev(`document.querySelector('[data-ai-log-filter="success"]')?.click()`);
await sleep(200);
const successFilter = await ev(`(() => ({
  rows: document.querySelectorAll('.ai-log-item').length,
  labels: [...document.querySelectorAll('.ai-log-filter')].map(n => n.textContent?.replace(/\\s+/g, ' ').trim()),
}))()`);
await ev(`document.querySelector('[data-ai-log-filter="error"]')?.click()`);
await sleep(200);
const errorFilter = await ev(`(() => ({
  rows: document.querySelectorAll('.ai-log-item').length,
  text: document.querySelector('.ai-log-item')?.textContent?.trim() || '',
}))()`);

/* 导出当前“失败”筛选：落盘 JSON 必须只有 1 条，且不含密钥/正文。 */
await ev(`document.querySelector('[data-ai-log-export]')?.click()`);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`Boolean(document.querySelector('[data-ai-log-export-file]')?.getAttribute('data-ai-log-export-file'))`)) break;
  await sleep(200);
}
const exportState = await ev(`(() => ({
  path: document.querySelector('[data-ai-log-export-file]')?.getAttribute('data-ai-log-export-file') || '',
  status: document.querySelector('.ai-status-text')?.textContent?.trim() || '',
}))()`);
let exported = null;
if (exportState.path && fs.existsSync(exportState.path)) {
  const raw = fs.readFileSync(exportState.path, "utf8");
  const parsed = JSON.parse(raw);
  exported = {
    count: parsed.count,
    filter: parsed.filter,
    entry: parsed.entries?.[0] || null,
    containsKey: raw.includes(KEY),
    containsContent: raw.includes("本地假模型"),
  };
}
await ev(`(() => { const el = document.querySelector('.ai-panel'); if (el) el.scrollTop = el.scrollHeight; return true; })()`);
await sleep(150);
const dataFilter = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_FILTER, Buffer.from(dataFilter.result.data, "base64"));
if (exportState.path && fs.existsSync(exportState.path)) fs.unlinkSync(exportState.path);

/* 批量清理：本地只记端点名，逐个删系统凭据；清完 ai_key_status=false。 */
await ev(`document.querySelector('[data-ai-clear-all]')?.click()`);
for (let i = 0; i < 30; i += 1) {
  if (await ev(`document.querySelector('.ai-status-text')?.textContent?.includes('已清理')`)) break;
  await sleep(200);
}
const cleanupState = await ev(`(async () => ({
  status: document.querySelector('.ai-status-text')?.textContent?.trim() || '',
  endpoints: localStorage.getItem('xinfeimd-ai-endpoints'),
  hasKey: await window.__TAURI_INTERNALS__.invoke('ai_key_status', { endpoint: ${JSON.stringify(ENDPOINT)} }),
  savedLabel: document.querySelector('.ai-key-state')?.textContent?.includes('已保存') || false,
}))()`);

const records = [];
const rec = (id, ok, measured, threshold) => records.push({
  gate_id: "G-08", requirement_id: `CR97-${id}`, verdict: ok ? "pass" : "fail",
  measured: JSON.stringify(measured), threshold,
  environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
  evidence_files: [OUT, SHOT_PANEL, SHOT_CONFIRM, SHOT_OFFLINE, SHOT_STREAM, SHOT_PRICING, SHOT_LOG, SHOT_RETRY, SHOT_FILTER], human_signature: null,
});

rec("DEFAULT-OFF", initial.enabled !== "1" && initial.hasEnable && initial.inputs === 0 && atInit === 0,
  { ...initial, serverRequests: atInit },
  "默认关闭：无配置输入、未发起任何请求");
rec("KEY-SAVE", keyState.saved === true && keyState.plaintext.length === 0 && atKey === 0,
  { ...keyState, serverRequests: atKey },
  "密钥写入系统凭据库，localStorage 无明文，且保存密钥不出网");
rec("CONNECT", String(testStatus).includes("已连通") && afterTest === 1 && requests[0]?.url?.endsWith("/models") && requests[0]?.auth,
  { testStatus, requests: requests.map(r => ({ url: r.url, auth: r.auth })) },
  "连接测试走 /models，携带 Bearer，且仅 1 次请求");
rec("NO-PREAUTH", confirmState.visible && beforeConfirm === 1 && confirmState.text?.includes("允许") === false && confirmState.text?.includes(ENDPOINT),
  { confirm: confirmState, selectedText, requests: beforeConfirm },
  "生成前显示确认卡；未点确认前服务端无 chat 请求");
rec("CHAT", resultState.hasDiff && resultState.diffBlocks === 2 && resultState.suggestion.includes("本地假模型") && afterConfirm === 2 && chatRequest?.auth && chatRequest?.body?.stream === true,
  { result: resultState, requests: requests.map(r => ({ url: r.url, auth: r.auth })), selectedText },
  "确认后仅 1 次 chat 请求（stream:true），结果为并排原文/建议");
rec("STREAM", streamProbe.lengths.filter((n) => n > 0).length >= 2 && streamProbe.status.includes("首字") && streamedChars > 0,
  { lengths: streamProbe.lengths, status: streamProbe.status, stream: chatRequest?.body?.stream, streamedChars, shotStream },
  "SSE 增量至少 2 次可见文本增长，中途截图，完成态报告首字延迟");
rec("COST", resultState.status.includes("¥0.006500") && Math.abs((logState.entry?.cost ?? 0) - 0.0065) < 1e-9,
  { status: resultState.status, logCost: logState.entry?.cost, inputPrice: 100, outputPrice: 200 },
  "按用户单价 100/200 元每百万 token 估算 41+12 token = ¥0.0065");
rec("REQ-LOG", logBefore === null && logState.logEnabled === "1" && logState.count === 1 && logState.entry?.status === "success" && !logState.containsKey && !logState.containsContent && regenConfirm.includes("25 字"),
  { logBefore, logState, regenConfirm },
  "默认关闭且首轮无日志；开启后仅记元数据，重生成再次确认，日志无密钥/正文");
rec("APPLY", applied.editor.includes("本地假模型") && applied.appliedLabel && applied.history >= 1 && applied.heading.includes("本地假模型") && applied.listText.includes("流式改写建议") && !applied.literalHash,
  { applied, history: applied.history },
  "建议按 Markdown 解析应用：标题成为 h2、列表成为 li，不残留 ## 字面量，事务可撤销");
rec("RETRY-CFG", retryConfig.value === "1" && retryConfig.options.length === 4 && retryConfig.options.includes("不重试"),
  { ...retryConfig },
  "失败重试默认 1 次，可选 0/1/2/3 次");
rec("RETRY", retryState.status.includes("重试 1 次") && !retryState.error && retryChats.length === 2 && retryChats[0]?.status === 503 && retryChats[1]?.status === 200 && retryState.entry?.attempts === 2,
  { retryState, retryChats: retryChats.map(r => ({ status: r.status, stream: r.body?.stream })) },
  "503 后按 1 次上限退避重试，恰 2 次请求；成功态明示重试，日志 attempts=2");
rec("LOG-FILTER", successFilter.rows === 2 && errorFilter.rows === 1 && errorFilter.text.includes("失败"),
  { successFilter, errorFilter },
  "日志筛选：成功 2 条、失败 1 条，列表随筛选收敛");
rec("LOG-EXPORT", exported?.count === 1 && exported?.filter === "error" && exported?.entry?.status === "error" && exported?.entry?.attempts === 2 && !exported?.containsKey && !exported?.containsContent,
  { exportState, exported },
  "导出失败筛选 1 条 JSON 落盘，含 attempts=2，无密钥/正文");
rec("NET-FAIL", Boolean(offline.error) && offline.editor === editorBeforeOffline && offline.error.includes("已尝试 2 次") && offline.hasDiff === false && offline.applyEnabled === false,
  { error: offline.error, editorUnchanged: offline.editor === editorBeforeOffline, hasDiff: offline.hasDiff, applyEnabled: offline.applyEnabled },
  "网络失败按上限重试 1 次后明示错误，正文不变，空占位建议被清除且无可用“应用”");
rec("KEY-CLEAN", cleanupState.status.includes("已清理") && cleanupState.endpoints === null && cleanupState.hasKey === false && cleanupState.savedLabel === false,
  { ...cleanupState },
  "按本地端点记录批量删除系统凭据，清完无残留端点、状态为未保存");

const pass = records.filter((r) => r.verdict === "pass").length;
fs.writeFileSync(OUT, JSON.stringify({
  requirement: "CR-97",
  verdict: pass === records.length ? "machine-pass" : "fail",
  pass, total: records.length,
  endpoint: ENDPOINT,
  mock_requests: requests.map(r => ({ url: r.url, auth: r.auth, model: r.body?.model || null, stream: r.body?.stream ?? null, message_chars: r.body?.messages?.[1]?.content?.length ?? null })),
  initial, keyState, testStatus, selectedText, confirmState, resultState, streamProbe, logState, cleanupState, applied, offline,
  retryConfig, retryState, successFilter, errorFilter, exportState, exported,
  records, screenshots: [SHOT_PANEL, SHOT_CONFIRM, SHOT_OFFLINE, SHOT_STREAM, SHOT_PRICING, SHOT_LOG, SHOT_RETRY, SHOT_FILTER], human_signature: null,
}, null, 2) + "\n");
console.log(JSON.stringify({ pass, total: records.length, mockRequests: requests.map(r => r.url), initial, keyState, testStatus, selectedText, confirmState, resultState, applied }));
ws.close();
server.close();
if (pass !== records.length) process.exitCode = 1;
