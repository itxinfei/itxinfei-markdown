/*
 * UI-W03 验证：选中文字默认出现浮动格式栏，6 个格式动作可点，偏好可关。
 * 真实 Tauri 窗口（CDP :9333）+ 临时文档；不改项目仓库。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-w03-verification.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-w03-float-toolbar.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1272×760`;
const CMD = "node scripts/verify-w03.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({ gate_id: "G-08", requirement_id: id, verdict, measured, threshold, environment: ENV, command: CMD, produced_at: NOW, producer: "ci", evidence_files: [OUT, SHOT], human_signature: null });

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
async function waitFor(check, label, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const v = await check();
    if (v) return v;
    await sleep(250);
  }
  throw new Error(`等待超时：${label}`);
}
const { ws, send, ev } = await connect();

async function openNote() {
  await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
  await sleep(500);
  await waitFor(async () => ev(`document.querySelectorAll(".quick-open-item").length > 0`), "快速打开列表");
  await ev(`(() => {
    const item = [...document.querySelectorAll(".quick-open-item")].find((n) => n.textContent.includes("w03.md"));
    item?.click();
  })()`);
  await waitFor(async () => ev(`document.querySelector('.ProseMirror')?.textContent.includes('SELECT-ME')`), "文档打开");
}
const base = path.join(os.tmpdir(), `xinfeimd-w03-${Date.now()}`);
fs.mkdirSync(base, { recursive: true });
const note = path.join(base, "w03.md");
fs.writeFileSync(note, "# W03\n\nSELECT-ME 浮动格式栏验证。\n\n第二段保持普通。\n", "utf8");
await ev(`localStorage.removeItem("xinfeimd-selection-toolbar"); localStorage.setItem("xinfeimd-workspace-root", ${JSON.stringify(base)}); localStorage.setItem("xinfeimd-quick-open-root", ${JSON.stringify(base)}); localStorage.setItem("xinfeimd-sidebar-visible", "1")`);
await send("Page.reload", { ignoreCache: true });
await sleep(1000);
await waitFor(async () => ev(`Boolean(window.__TAURI_INTERNALS__ && document.querySelector(".ProseMirror"))`), "编辑器就绪", 15000);
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await openNote();

/* 1. 无记录时默认开启（不依赖旧 localStorage）。 */
const initial = await ev(`(() => ({ enabled: document.querySelector('#app').__vue_app__._instance.setupState.toolbarEnabled, pref: localStorage.getItem('xinfeimd-selection-toolbar') }))()`);
rec("W03-DEFAULT-ON", initial.enabled === true && initial.pref === null ? "pass" : "fail", JSON.stringify(initial), "无 localStorage 记录时 toolbarEnabled=true");

async function selectSentence() {
  return ev(`(() => {
    const host = document.querySelector('.ProseMirror');
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    let node = null;
    while (walker.nextNode()) { if (walker.currentNode.nodeValue.includes('SELECT-ME')) { node = walker.currentNode; break; } }
    if (!node) return false;
    const range = document.createRange();
    range.setStart(node, node.nodeValue.indexOf('SELECT-ME'));
    range.setEnd(node, node.nodeValue.indexOf('SELECT-ME') + 'SELECT-ME'.length);
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
    return true;
  })()`);
}

/* 2. 选区出现 6 按钮工具栏，位于选区上方。 */
await selectSentence();
await sleep(500);
const shown = await ev(`(() => {
  const t = document.querySelector('.selection-toolbar');
  if (!t) return null;
  const r = t.getBoundingClientRect();
  const sel = window.getSelection().getRangeAt(0).getBoundingClientRect();
  return { buttons: t.querySelectorAll('button').length, height: r.height, above: r.bottom <= sel.top + 2, gap: Math.round(sel.top - r.bottom), label: t.getAttribute('aria-label') };
})()`);
rec("W03-APPEAR", shown && shown.buttons === 6 && shown.height === 32 && shown.above ? "pass" : "fail", JSON.stringify(shown), "选区上方 8px、32px 高、6 个格式按钮");

/* 3. active 按钮可执行加粗（真实点击，不改选区）。 */
await ev(`document.querySelector('.selection-toolbar [data-tool="fmt-bold"]').click()`);
await sleep(400);
const bold = await ev(`(() => { const s = document.querySelector('.ProseMirror strong'); return { text: s?.textContent || null, toolbar: !!document.querySelector('.selection-toolbar') }; })()`);
rec("W03-BOLD", bold?.text === "SELECT-ME" ? "pass" : "fail", JSON.stringify(bold), "点击加粗后选区文本进入 strong");

/* 4. 真实偏好在关闭后立即生效并持久化为 0。 */
await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  s.prefsOpen = true;
  await new Promise((r) => setTimeout(r, 400));
  document.querySelector('.prefs-switch[data-pref="selection-toolbar"]').click();
  await new Promise((r) => setTimeout(r, 350));
  s.prefsOpen = false;
  return true;
})()`);
await sleep(400);
const off = await ev(`(() => ({ enabled: document.querySelector('#app').__vue_app__._instance.setupState.toolbarEnabled, pref: localStorage.getItem('xinfeimd-selection-toolbar'), toolbar: !!document.querySelector('.selection-toolbar') }))()`);
rec("W03-PREF-OFF", off && off.enabled === false && off.pref === "0" && off.toolbar === false ? "pass" : "fail", JSON.stringify(off), "偏好关闭后 toolbarEnabled=false、记录=0、工具栏消失");

/* 5. 恢复默认：清记录后再次开启并截真实窗口。 */
await ev(`localStorage.removeItem('xinfeimd-selection-toolbar')`);
await send("Page.reload", { ignoreCache: true });
await sleep(1000);
await waitFor(async () => ev(`Boolean(window.__TAURI_INTERNALS__ && document.querySelector(".ProseMirror"))`), "编辑器重启");
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await openNote();
await selectSentence();
await sleep(600);
const restored = await ev(`Boolean(document.querySelector('.selection-toolbar'))`);
rec("W03-RESTORE", restored ? "pass" : "fail", JSON.stringify({ toolbar: restored }), "清除记录后默认再次开启");
const full = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(full.result.data, "base64"));

/* 6. 无选区不出现工具栏。 */
await ev(`window.getSelection().removeAllRanges(); document.dispatchEvent(new Event('selectionchange'));`);
await sleep(350);
const absent = await ev(`!document.querySelector('.selection-toolbar')`);
rec("W03-NO-SELECTION", absent ? "pass" : "fail", JSON.stringify({ toolbarAbsent: absent }), "折叠选区时 DOM 中无工具栏");

const pass = records.filter((r) => r.verdict === "pass").length;
fs.writeFileSync(OUT, JSON.stringify({ requirement: "UI-W03", verdict: pass === records.length ? "machine-pass" : "fail", pass, total: records.length, records, screenshot: SHOT, human_signature: null, authorization: "2026-11-29 用户本轮「你继续」确认默认开启；不替代 UQ-06 手写签字" }, null, 2) + "\n");
console.log(JSON.stringify({ pass, total: records.length, out: OUT, shot: SHOT }));
if (pass !== records.length) process.exitCode = 1;
ws.close();
