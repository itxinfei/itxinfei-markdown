/*
 * CR-94 Mermaid：真实窗口预览、源码折叠、错误降级、导出保留。
 * 依赖 `pnpm tauri dev` 且 CDP :9333。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-cr94-mermaid.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr94-mermaid.png";
const SHOT_ERR = "docs/benchmarks/ui-contrast/ui-cr94-mermaid-error.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-mermaid.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i += 1) {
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
          if (msg?.result?.exceptionDetails) throw new Error(`eval: ${JSON.stringify(msg.result.exceptionDetails).slice(0, 400)}`);
          return msg?.result?.result?.value;
        };
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const diagrams = [
  ["flowchart", "flowchart LR\n  A[开始] --> B{判断}\n  B -->|是| C[结束]"],
  ["sequence", "sequenceDiagram\n  participant A\n  participant B\n  A->>B: 请求\n  B-->>A: 响应"],
  ["class", "classDiagram\n  class User {\n    +String name\n    +login()\n  }"],
  ["state", "stateDiagram-v2\n  [*] --> 待办\n  待办 --> 完成\n  完成 --> [*]"],
  ["gantt", "gantt\n  title 计划\n  dateFormat YYYY-MM-DD\n  任务A :a1, 2026-01-01, 3d"],
  ["pie", "pie title 占比\n  \"A\" : 40\n  \"B\" : 60"],
];

const base = path.join(os.tmpdir(), `xinfeimd-mermaid-${Date.now()}`);
fs.mkdirSync(base, { recursive: true });
const OUT_HTML = path.join(base, "mermaid-export.html");
const md = [
  "# Mermaid 11.13 预览",
  "",
  ...diagrams.flatMap(([name, body]) => [`## ${name}`, "", "```mermaid", body, "```", ""]),
  "## 错误降级",
  "",
  "```mermaid",
  "flowchart LR",
  "  A --> ",
  "```",
  "",
].join("\n");
fs.writeFileSync(path.join(base, "mermaid.md"), md, "utf8");

const { ws, send, ev } = await connect();
await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(base)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(base)});
  localStorage.setItem('xinfeimd-last-export', ${JSON.stringify(OUT_HTML)});
  localStorage.removeItem('xinfeimd-export-dir');
  localStorage.removeItem('xinfeimd-frontmatter-export');
  localStorage.setItem('xinfeimd-css-preset', 'default');
  return true;
})()`);
await send("Page.reload", { ignoreCache: true });
await sleep(1200);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`Boolean(window.__TAURI_INTERNALS__?.invoke)`)) break;
  await sleep(300);
}
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
await sleep(700);
for (let i = 0; i < 30; i += 1) {
  if (await ev(`Boolean([...document.querySelectorAll('.quick-open-item')].find(n => n.textContent.includes('mermaid.md')))`)) break;
  await sleep(300);
}
await ev(`[...document.querySelectorAll('.quick-open-item')].find(n => n.textContent.includes('mermaid.md'))?.click()`);
await sleep(800);
/* 光标移到标题：真实 mousedown/mouseup，避免默认落点留在最后一个 mermaid 块。 */
const h1 = await ev(`(() => { const r = document.querySelector('.ProseMirror h1').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: h1.x, y: h1.y, button: "left", clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: h1.x, y: h1.y, button: "left", clickCount: 1 });
await sleep(400);

let state = null;
for (let i = 0; i < 100; i += 1) {
  state = await ev(`(() => ({
    total: document.querySelectorAll('.mermaid-widget').length,
    ready: document.querySelectorAll('.mermaid-widget[data-state="ready"]').length,
    error: document.querySelectorAll('.mermaid-widget[data-state="error"]').length,
    svg: document.querySelectorAll('.mermaid-widget .mermaid-body svg').length,
    hidden: document.querySelectorAll('.ProseMirror .mermaid-source-hidden').length,
    placeholder: document.querySelectorAll('.mermaid-placeholder').length,
    errors: [...document.querySelectorAll('.mermaid-widget[data-state="error"] .mermaid-error')].map(n => n.textContent).slice(0, 5),
    blocks: [...document.querySelectorAll('.ProseMirror pre')].map(n => n.getAttribute('data-language') || ''),
  }))()`);
  if (state.ready + state.error >= diagrams.length + 1) break;
  await sleep(350);
}

const records = [];
const rec = (id, ok, measured, threshold) => records.push({
  gate_id: "G-08", requirement_id: `CR94-${id}`, verdict: ok ? "pass" : "fail",
  measured: JSON.stringify(measured), threshold,
  environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
  evidence_files: [OUT, SHOT, SHOT_ERR], human_signature: null,
});
rec("RENDER", state?.ready === diagrams.length && state?.error === 1 && state?.svg >= diagrams.length, state, `${diagrams.length} 个合法图全部渲染 SVG，1 个错误块降级`);
rec("ERROR-FALLBACK", state?.error >= 1 && await ev(`Boolean(document.querySelector('.mermaid-widget[data-state="error"] .mermaid-fallback-source'))`), state, "语法错误块显示错误与源码");
rec("SOURCE-HIDDEN", state?.hidden === diagrams.length + 1, state, "每个 mermaid 代码块源码均折叠");
rec("EDITABLE", await ev(`(() => {
  const host = document.querySelector('.ProseMirror');
  host.focus();
  document.execCommand('insertText', false, '可编辑');
  const inserted = host.textContent.includes('可编辑');
  /* 证据截图不留测试文本。 */
  document.execCommand('undo');
  return inserted;
})()`), { inserted: true }, "编辑区仍可输入");

/* 点击预览进入源码态：预览消失、源码露出。 */
await ev(`(() => {
  const w = document.querySelector('.mermaid-widget');
  w.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  return true;
})()`);
await sleep(500);
const sourceState = await ev(`(() => ({
  widget: document.querySelectorAll('.mermaid-widget').length,
  visibleSource: [...document.querySelectorAll('.ProseMirror > pre')].filter(n => !n.classList.contains('mermaid-source-hidden')).length,
}))()`);
rec("CLICK-SOURCE", sourceState.widget === diagrams.length && sourceState.visibleSource === 1, sourceState, "点击预览后该块恢复源码可编辑");

/* 回到标题处，让预览重新铺满，再截真实窗口与导出。 */
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: h1.x, y: h1.y, button: "left", clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: h1.x, y: h1.y, button: "left", clickCount: 1 });
await sleep(1200);
await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:export', { detail: 'overwrite' }))`);
await sleep(2200);
const html = fs.existsSync(OUT_HTML) ? fs.readFileSync(OUT_HTML, "utf8") : "";
const body = html.slice(html.indexOf("<body>"), html.lastIndexOf("</body>"));
rec("EXPORT-SVG", (body.match(/<svg/g) || []).length >= diagrams.length && body.includes("mermaid-widget"), { svg: (body.match(/<svg/g) || []).length, bytes: body.length }, "导出 HTML 保留 Mermaid SVG");
rec("EXPORT-ERROR", body.includes("mermaid-error") && body.includes("mermaid-fallback-source"), { bytes: body.length }, "导出 HTML 保留错误态与源码");

/* 错误块单独取证：滚到错误预览再截一张，避免证据只看到前两个图。 */
await ev(`document.querySelector('.mermaid-widget[data-state="error"]')?.scrollIntoView({ block: 'center' })`);
await sleep(600);
const shotErr = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_ERR, Buffer.from(shotErr.result.data, "base64"));
await ev(`document.querySelector('.ProseMirror h1')?.scrollIntoView({ block: 'start' })`);
await sleep(500);
const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));
const pass = records.filter((r) => r.verdict === "pass").length;
fs.writeFileSync(OUT, JSON.stringify({ requirement: "CR-94", verdict: pass === records.length ? "machine-pass" : "fail", pass, total: records.length, diagrams: diagrams.map(([name]) => name), records, html: OUT_HTML, screenshots: [SHOT, SHOT_ERR], human_signature: null }, null, 2) + "\n");
console.log(JSON.stringify({ pass, total: records.length, state, sourceState, html: OUT_HTML }));
ws.close();
if (pass !== records.length) process.exitCode = 1;
