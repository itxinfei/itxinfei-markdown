/* CR-105 / F-30：工作区 RAG 真机链路（本地假 OpenAI 服务，零真实密钥、零公网）。
 * 覆盖：本地索引 → 路径+行号来源 → 发送确认 → 带 [n] 引用回答 → 无命中直接“未找到依据”且零请求。
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const MOCK_PORT = 18766;
const ENDPOINT = `http://127.0.0.1:${MOCK_PORT}/v1`;
const KEY = "sk-test-cr105-never-persist";
const OUT = "docs/benchmarks/ui-contrast/ui-cr105-rag.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr105-rag.png";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-rag-ui-"));
const docA = path.join(root, "发布流程.md");
const docB = path.join(root, "无关记录.md");
const filler = Array.from({ length: 30 }, (_, index) => `普通记录第 ${index + 1} 条，仅用于填充。`).join("\n");
fs.writeFileSync(
  docA,
  `# 发布流程\n\n## 发布前\n发布前必须完成双人复核。\n\n## 回滚\n回滚由值班同学执行。\n\n## 填充\n${filler}\n\n发布前必须完成双人复核。\n\n结尾。\n`
);
fs.writeFileSync(docB, "# 无关记录\n\n这是另一个不相关的文件。\n");

const requests = [];
const server = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => { raw += chunk; });
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : null;
    requests.push({ url: req.url, body });
    res.setHeader("Content-Type", "application/json");
    if (req.url?.endsWith("/models")) {
      res.end(JSON.stringify({ object: "list", data: [{ id: "mock-rag-model", object: "model" }] }));
      return;
    }
    if (req.url?.endsWith("/chat/completions")) {
      const user = String(body?.messages?.[1]?.content || "");
      const rag = user.includes("【资料1】");
      if (body?.stream) {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        const chunks = rag
          ? ["根据资料，发布前", "必须完成双人复核", " [1]。"]
          : ["未找到依据"];
        let index = 0;
        const timer = setInterval(() => {
          if (index < chunks.length) {
            res.write(
              `data: ${JSON.stringify({
                id: "mock-rag",
                object: "chat.completion.chunk",
                model: "mock-rag-model",
                choices: [{ index: 0, delta: { content: chunks[index] }, finish_reason: null }],
              })}\n\n`
            );
            index += 1;
            return;
          }
          res.write(
            `data: ${JSON.stringify({
              id: "mock-rag",
              object: "chat.completion.chunk",
              model: "mock-rag-model",
              choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
              usage: { prompt_tokens: 51, completion_tokens: 12, total_tokens: 63 },
            })}\n\n`
          );
          res.write("data: [DONE]\n\n");
          res.end();
          clearInterval(timer);
        }, 30);
        return;
      }
      res.end(
        JSON.stringify({
          id: "mock-rag",
          object: "chat.completion",
          model: "mock-rag-model",
          choices: [{ index: 0, message: { role: "assistant", content: "未找到依据" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        })
      );
      return;
    }
    res.end("{}");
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
          const message = JSON.parse(e.data);
          if (message.id && pending.has(message.id)) {
            pending.get(message.id)(message);
            pending.delete(message.id);
          }
        };
        const send = (method, params = {}) =>
          new Promise((resolve) => {
            const next = ++id;
            pending.set(next, resolve);
            ws.send(JSON.stringify({ id: next, method, params }));
          });
        const ev = async (expression) => {
          const message = await send("Runtime.evaluate", {
            expression,
            returnByValue: true,
            awaitPromise: true,
          });
          if (message?.result?.exceptionDetails) {
            throw new Error(`eval: ${JSON.stringify(message.result.exceptionDetails).slice(0, 400)}`);
          }
          return message?.result?.result?.value;
        };
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { send, ev } = await connect();
await ev(`(async () => {
  localStorage.setItem('xinfeimd-ai-enabled', '1');
  localStorage.setItem('xinfeimd-ai-endpoint', ${JSON.stringify(ENDPOINT)});
  localStorage.setItem('xinfeimd-ai-model', 'mock-rag-model');
  localStorage.setItem('xinfeimd-ai-retries', '0');
  localStorage.setItem('xinfeimd-sidebar-visible', '1');
  localStorage.setItem('xinfeimd-sidebar-view', 'ai');
  localStorage.setItem('xinfeimd-theme', 'light');
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-rag-allowed', '1');
  await window.__TAURI_INTERNALS__.invoke('ai_set_key', { endpoint: ${JSON.stringify(ENDPOINT)}, key: ${JSON.stringify(KEY)} });
  return true;
})()`);
await send("Page.reload", { ignoreCache: true });
await sleep(1200);
for (let i = 0; i < 60; i += 1) {
  if (await ev(`Boolean(window.__TAURI_INTERNALS__?.invoke)`)) break;
  await sleep(300);
}
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(300);
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === 'AI')?.click()`);
await sleep(300);

/* 用快速打开真实加载工作区内的 md，设置 currentDocPath。 */
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-quick-open' })`);
let opened = false;
for (let i = 0; i < 40; i += 1) {
  const visible = await ev(`Boolean(document.querySelector('.quick-open'))`);
  if (visible) {
    const count = await ev(`document.querySelectorAll('.quick-open-item').length`);
    if (count > 0) {
      await ev(`document.querySelector('.quick-open-item')?.click()`);
      opened = true;
      break;
    }
  }
  await sleep(200);
}
await sleep(600);

const records = [];
function rec(name, pass, detail) {
  records.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}

const loaded = await ev(`(() => ({
  quickOpenVisible: Boolean(document.querySelector('.quick-open')),
  fileName: document.querySelector('.tab-name')?.textContent?.trim() || '',
  editorText: document.querySelector('.ProseMirror')?.textContent?.includes('发布前必须完成双人复核') || false,
}))()`);
rec("OPEN-WORKSPACE-FILE", opened && loaded.editorText, JSON.stringify(loaded));

const scopeReady = await ev(`(() => {
  const button = [...document.querySelectorAll('.ai-scope')].find(n => n.textContent?.trim() === '工作区问答');
  if (!button || button.disabled) return false;
  button.click();
  return true;
})()`);
await sleep(250);
const authState = await ev(`(() => ({
  checked: document.querySelector('[data-ai-rag-allowed]')?.checked === true,
  generateDisabled: [...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '检索并问答')?.disabled ?? null,
}))()`);
rec("RAG-SCOPE-ENABLED", scopeReady && authState.checked && authState.generateDisabled === false, JSON.stringify(authState));

await ev(`(() => {
  const area = document.querySelector('.ai-instruction');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  setter.set.call(area, '发布前需要做什么复核？');
  area.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`);
await sleep(200);
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '检索并问答')?.click()`);
await sleep(300);
const atConfirm = requests.length;
const confirmText = await ev(`document.querySelector('.ai-confirm')?.textContent?.trim() || ''`);
rec("CONFIRM-BEFORE-SEND", confirmText.includes("未命中则不发送") && atConfirm === 0, confirmText.slice(0, 80));

await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '允许本次发送')?.click()`);
for (let i = 0; i < 60; i += 1) {
  if (await ev(`document.querySelector('.ai-rag-source') && !document.querySelector('.ai-hint')?.textContent?.includes('正在流式接收')`)) break;
  await sleep(200);
}
await sleep(400);
const result = await ev(`(() => ({
  answer: document.querySelector('.ai-diff-block:last-child .ai-diff-text')?.textContent?.trim() || '',
  sources: [...document.querySelectorAll('.ai-rag-source-path')].map(n => n.textContent?.trim()),
  warning: document.querySelector('.ai-error')?.textContent?.trim() || '',
  status: document.querySelector('.ai-status-text')?.textContent?.trim() || '',
  hasApply: [...document.querySelectorAll('button')].some(n => n.textContent?.trim() === '应用'),
}))()`);
const ragRequest = requests.find((item) => String(item.body?.messages?.[1]?.content || "").includes("【资料1】"));
const prompt = String(ragRequest?.body?.messages?.[1]?.content || "");
rec("RAG-ANSWER-CITED", result.answer.includes("[1]") && result.warning === "", JSON.stringify(result));
rec("RAG-SOURCE-PATH-LINE", result.sources.some((line) => line.includes("发布流程.md:")), JSON.stringify(result.sources));
rec("RAG-SOURCE-LINE-SECOND-OCCURRENCE", result.sources.some((line) => line.startsWith("发布流程.md:41-")), JSON.stringify(result.sources));
rec("RAG-PROMPT-HAS-LINE", prompt.includes("发布流程.md:") && prompt.includes("【问题】发布前需要做什么复核？"), "");
rec("RAG-READONLY-NO-APPLY", !result.hasApply, "");

await ev(`[...document.querySelectorAll('.ai-rag-source-path')].find(n => n.textContent?.includes('发布流程.md:41-'))?.click()`);
let selection = "";
for (let i = 0; i < 20; i += 1) {
  selection = await ev(`window.getSelection()?.toString() || ''`);
  if (selection.includes("双人复核")) break;
  await sleep(200);
}
rec("RAG-SOURCE-CLICK", selection.includes("双人复核"), selection);
const selectedOccurrence = await ev(`(() => {
  const root = document.querySelector('.ProseMirror');
  const sel = window.getSelection();
  if (!root || !sel || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  const needle = '发布前必须完成双人复核。';
  const first = root.textContent.indexOf(needle);
  const last = root.textContent.lastIndexOf(needle);
  let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node === range.startContainer) {
      return { start: total + range.startOffset, first, last };
    }
    total += node.textContent.length;
    node = walker.nextNode();
  }
  return null;
})()`);
rec(
  "RAG-SOURCE-CLICK-SECOND-OCCURRENCE",
  selectedOccurrence && selectedOccurrence.last > selectedOccurrence.first
    && selectedOccurrence.start >= selectedOccurrence.last,
  JSON.stringify(selectedOccurrence)
);

await ev(`document.querySelector('.ai-rag-sources')?.scrollIntoView({ block: 'center' })`);
await sleep(300);
const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

/* 无命中：保留当前工作区，直接换一个语料不存在的问题。 */
for (let i = 0; i < 40; i += 1) {
  if (!(await ev(`document.querySelector('.ai-hint')?.textContent?.includes('正在流式接收')`))) break;
  await sleep(200);
}
await ev(`(() => {
  const area = document.querySelector('.ai-instruction');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  setter.set.call(area, 'ZZZ-NOT-FOUND-9999 的审批人是谁？');
  area.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`);
await sleep(200);
const beforeMiss = requests.length;
await ev(`[...document.querySelectorAll('button')].find(n => n.textContent?.trim() === '检索并问答')?.click()`);
await sleep(250);
const missPending = await ev(`Boolean(document.querySelector('.ai-confirm'))`);
await ev(`document.querySelector('.ai-confirm .ai-btn-accent')?.click()`);
await sleep(900);
for (let i = 0; i < 60; i += 1) {
  if (await ev(`document.querySelector('.ai-error')?.textContent?.includes('未找到依据')`)) break;
  await sleep(200);
}
const miss = await ev(`({ error: document.querySelector('.ai-error')?.textContent?.trim() || '', status: document.querySelector('.ai-status-text')?.textContent?.trim() || '', answer: document.querySelector('.ai-diff-block:last-child .ai-diff-text')?.textContent?.trim() || '', sources: document.querySelectorAll('.ai-rag-source').length, pending: ${JSON.stringify(missPending)} })`);
rec("NO-EVIDENCE-ZERO-REQUEST", miss.error === "未找到依据" && requests.length === beforeMiss, JSON.stringify(miss));

const pass = records.filter((item) => item.pass).length;
const report = {
  meta: {
    source: "Tauri 2 桌面窗口 Windows WebView2，CDP :9333，dev",
    command: "node scripts/verify-rag.mjs",
    at: new Date().toISOString(),
    workspace: root,
    mock_endpoint: ENDPOINT,
    key_persisted: false,
  },
  pass,
  total: records.length,
  records,
  result,
  miss,
  mock_requests: requests.map((item) => ({
    url: item.url,
    has_sources: String(item.body?.messages?.[1]?.content || "").includes("【资料1】"),
    model: item.body?.model || null,
  })),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
await ev(`window.__TAURI_INTERNALS__.invoke('ai_clear_key', { endpoint: ${JSON.stringify(ENDPOINT)} }).catch(() => {})`);
server.close();
fs.rmSync(root, { recursive: true, force: true });
console.log(JSON.stringify({ pass, total: records.length, report: OUT }));
process.exit(pass === records.length ? 0 : 1);
