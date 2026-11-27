/*
 * Release 产物真实桌面窗口烟测（CDP 9222）。
 *
 * 用途：对 tauri build 产出的 release exe 做最小可信验证——
 *   1) 页面确实在真实 WebView2 窗口完成加载；
 *   2) 编辑区存在且可编辑；
 *   3) 真实键盘输入被编辑区接受；
 *   4) 无未捕获异常 / console error；
 *   5) 留一张截图与原始 JSON 证据。
 *
 * 本脚本只记录观测事实，不写 verdict，不改门禁。
 * 运行前提：release exe 已带 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 启动。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = path.join(process.cwd(), "docs", "benchmarks", "release");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  let page;
  for (let i = 0; i < 120; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      page = targets.find(
        (t) => t.type === "page" && t.url && !/^about:/.test(t.url) && !/devtools/.test(t.url),
      );
      if (page) break;
    } catch {
      /* 窗口尚未起来 */
    }
    await sleep(500);
  }
  if (!page) throw new Error(`未找到 CDP page target（端口 ${PORT}）`);

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pend = new Map();
  const events = { exceptions: [], consoleErrors: [] };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
    if (m.method === "Runtime.exceptionThrown") {
      events.exceptions.push(m.params?.exceptionDetails?.text || "unknown");
    }
    if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
      events.consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
    }
  };
  const send = (method, params = {}) => new Promise((r) => {
    const n = ++id;
    pend.set(n, (m) => r(m.result ?? m.error));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r?.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r?.result?.value ?? null;
  };
  await send("Runtime.enable");
  return { ws, send, ev, events, target: { title: page.title, url: page.url } };
}

const ctx = await connect();
const probe = () => ctx.ev(`(()=>{
  const e = document.querySelector('.ProseMirror') || document.querySelector('[contenteditable="true"]');
  return {
    title: document.title,
    readyState: document.readyState,
    editorFound: !!e,
    editable: e ? e.getAttribute('contenteditable') : null,
    textLength: e ? (e.innerText || e.textContent || '').length : 0,
    bodyLength: (document.body.innerText || '').length
  };
})()`);

/* CDP target 出现时页面往往仍在 loading：先等到 readyState=complete 且编辑器挂载，
   再采样，避免把「窗口刚起、页面未就绪」误判为失败。最长等 20s。 */
let before = await probe();
for (let i = 0; i < 40; i += 1) {
  if (before.readyState === "complete" && before.editorFound) break;
  await sleep(500);
  before = await probe();
}
await sleep(400);
await ctx.ev(`(()=>{const e=document.querySelector('.ProseMirror')||document.querySelector('[contenteditable="true"]');if(e)e.focus();return !!e;})()`);
const marker = `RELEASE-SMOKE-${Date.now()}`;
const inserted = await ctx.send("Input.insertText", { text: marker });
await sleep(600);
const after = await probe();
const markerInDom = await ctx.ev(`document.body.innerText.includes(${JSON.stringify(marker)})`);

let screenshot = null;
try {
  const shot = await ctx.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  if (shot?.data) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const p = path.join(OUT_DIR, "release-smoke.png");
    fs.writeFileSync(p, Buffer.from(shot.data, "base64"));
    screenshot = path.relative(process.cwd(), p);
  }
} catch (e) {
  screenshot = `capture-failed: ${e.message}`;
}

const raw = {
  schema: "release-smoke-v1",
  generated_at: new Date().toISOString(),
  platform: `${process.platform} ${process.release?.name || ""}`,
  target: ctx.target,
  before,
  after,
  input: { marker, insertResult: inserted, markerInDom },
  exceptions: ctx.events.exceptions,
  consoleErrors: ctx.events.consoleErrors,
  screenshot,
  checks: {
    pageLoaded: before.readyState === "complete",
    editorReady: before.editorFound && before.editable === "true",
    inputAccepted: markerInDom === true && after.textLength > before.textLength,
    noExceptions: ctx.events.exceptions.length === 0,
    noConsoleErrors: ctx.events.consoleErrors.length === 0,
  },
};
ctx.ws.close();

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "release-smoke.json"), JSON.stringify(raw, null, 2));
console.log(JSON.stringify({ target: raw.target, checks: raw.checks, screenshot }, null, 2));
const failed = Object.entries(raw.checks).filter(([, v]) => !v).map(([k]) => k);
if (failed.length) { console.error("烟测未通过:", failed.join(", ")); process.exit(1); }
