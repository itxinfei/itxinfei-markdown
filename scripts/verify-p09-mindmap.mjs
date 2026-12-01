/* P-09 真机链路：插入 Mermaid mindmap → 渲染 SVG → 源文件仍是标准 md 代码块。 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-p09-mindmap.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-p09-mindmap.png";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-p09-"));
const doc = path.join(root, "导图.md");
fs.writeFileSync(doc, "# 导图验证\n\n正文保留。\n");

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
        const send = (method, params = {}) => new Promise((resolve) => {
          const next = ++id;
          pending.set(next, resolve);
          ws.send(JSON.stringify({ id: next, method, params }));
        });
        const ev = async (expression) => {
          const message = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          if (message?.result?.exceptionDetails) throw new Error(`eval: ${JSON.stringify(message.result.exceptionDetails).slice(0, 400)}`);
          return message?.result?.result?.value;
        };
        return { send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { send, ev } = await connect();
const saved = await ev(`(() => ({
  workspace: localStorage.getItem('xinfeimd-workspace-root'),
  quick: localStorage.getItem('xinfeimd-quick-open-root'),
  sidebar: localStorage.getItem('xinfeimd-sidebar-visible'),
  view: localStorage.getItem('xinfeimd-sidebar-view'),
  theme: localStorage.getItem('xinfeimd-theme'),
}))()`);
await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-sidebar-visible', '0');
  localStorage.setItem('xinfeimd-theme', 'light');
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

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-quick-open' })`);
let opened = false;
for (let i = 0; i < 40; i += 1) {
  if (await ev(`document.querySelectorAll('.quick-open-item').length`) > 0) {
    await ev(`document.querySelector('.quick-open-item')?.click()`);
    opened = true;
    break;
  }
  await sleep(200);
}
await sleep(600);

const records = [];
function rec(name, pass, detail) {
  records.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}

await ev(`(() => {
  const view = document.querySelector('.ProseMirror');
  view.focus();
  const range = document.createRange();
  range.selectNodeContents(view);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return true;
})()`);
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'para-mindmap' })`);
await sleep(300);
/* 光标离开代码块，让视图层装饰显形。 */
const heading = await ev(`(() => {
  const rect = document.querySelector('.ProseMirror h1')?.getBoundingClientRect();
  return rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
})()`);
if (heading) {
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: heading.x, y: heading.y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: heading.x, y: heading.y, button: "left", clickCount: 1 });
}
await sleep(300);
let rendered = null;
for (let i = 0; i < 120; i += 1) {
  rendered = await ev(`({
    widget: Boolean(document.querySelector('.mermaid-widget')),
    svg: Boolean(document.querySelector('.mermaid-widget svg')),
    nodes: document.querySelectorAll('.mermaid-widget svg text, .mermaid-widget svg tspan').length,
    text: document.querySelector('.mermaid-widget')?.textContent?.trim() || '',
    error: document.querySelector('.mermaid-error')?.textContent?.trim() || '',
  })`);
  if (rendered.svg || rendered.error) break;
  await sleep(150);
}
rec("MINDMAP-RENDERED", opened && rendered.svg && rendered.text.includes("中心主题") && rendered.error === "", JSON.stringify(rendered));

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-save' })`);
await sleep(600);
const disk = fs.readFileSync(doc, "utf8");
rec("MINDMAP-STANDARD-MD", disk.includes("```mermaid\nmindmap") && disk.includes("root((中心主题))") && disk.includes("正文保留。"), disk.slice(-90));
rec("MINDMAP-NO-PRIVATE-STORE", !fs.existsSync(path.join(root, "导图.json")) && !fs.existsSync(path.join(root, ".xinfeimd")), "");

/* 源码模式：仍是可编辑的 fenced code，证明 RT 无损。 */
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'view-source' })`);
await sleep(400);
const source = await ev(`document.querySelector('.source-editor')?.value || ''`);
rec("MINDMAP-SOURCE-ROUNDTRIP", source.includes("```mermaid") && source.includes("root((中心主题))"), source.slice(-80));
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'view-source' })`);
await sleep(500);

await ev(`document.querySelector('.app')?.dispatchEvent(new MouseEvent('mousemove', { clientY: window.innerHeight - 8, bubbles: true }))`);
await sleep(300);
const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(saved.workspace)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(saved.quick)});
  localStorage.setItem('xinfeimd-theme', ${JSON.stringify(saved.theme || "light")});
  if (${JSON.stringify(saved.sidebar)} === null) localStorage.removeItem('xinfeimd-sidebar-visible');
  else localStorage.setItem('xinfeimd-sidebar-visible', ${JSON.stringify(saved.sidebar)});
  if (${JSON.stringify(saved.view)} === null) localStorage.removeItem('xinfeimd-sidebar-view');
  else localStorage.setItem('xinfeimd-sidebar-view', ${JSON.stringify(saved.view)});
  return true;
})()`);

const pass = records.filter((item) => item.pass).length;
const report = {
  meta: { source: "Tauri 2 桌面窗口 Windows WebView2，CDP :9333，dev", command: "node scripts/verify-p09-mindmap.mjs", at: new Date().toISOString(), root },
  pass,
  total: records.length,
  records,
  disk,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
fs.rmSync(root, { recursive: true, force: true });
console.log(JSON.stringify({ pass, total: records.length, report: OUT, shot: SHOT }));
process.exit(pass === records.length ? 0 : 1);
