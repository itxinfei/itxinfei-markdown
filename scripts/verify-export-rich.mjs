/*
 * CR-93 导出完整性：表格 / 任务 / 代码 / 公式 / 告警 / 图片，真实窗口。
 * 输出 HTML 保留编辑器视图结果；本地图片内联为 data URL。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-cr93-export.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr93-rich-doc.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-export-rich.mjs";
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

const base = path.join(os.tmpdir(), `xinfeimd-export-${Date.now()}`);
fs.mkdirSync(base, { recursive: true });
const OUT_HTML = path.join(base, "export-rich.html");
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64");
fs.writeFileSync(path.join(base, "pixel.png"), PIXEL);
fs.writeFileSync(path.join(base, "export-rich.md"), [
  "# 导出完整性",
  "",
  "普通段落 **加粗** `行内代码` [链接](https://example.com)。",
  "",
  "> [!NOTE]",
  "> 告警块内容",
  "",
  "| 列A | 列B |",
  "| --- | --- |",
  "| 1 | 2 |",
  "",
  "- [x] 已完成任务",
  "- [ ] 未完成任务",
  "",
  "```js",
  "const x = 1;",
  "```",
  "",
  "行内公式 $a^2+b^2=c^2$。",
  "",
  "$$",
  "\\int_0^1 x dx = \\frac{1}{2}",
  "$$",
  "",
  "![像素](pixel.png)",
  "",
].join("\n"), "utf8");

const { ws, send, ev } = await connect();
await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(base)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(base)});
  localStorage.setItem('xinfeimd-last-export', ${JSON.stringify(OUT_HTML)});
  localStorage.removeItem('xinfeimd-export-dir');
  localStorage.removeItem('xinfeimd-export-custom-dir');
  localStorage.removeItem('xinfeimd-export-after');
  localStorage.removeItem('xinfeimd-frontmatter-export');
  localStorage.setItem('xinfeimd-css-preset', 'default');
  return true;
})()`);
await send("Page.reload", { ignoreCache: true });
await sleep(1000);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`Boolean(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke)`)) break;
  await sleep(300);
}
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
await sleep(600);
for (let i = 0; i < 30; i += 1) {
  if (await ev(`Boolean([...document.querySelectorAll('.quick-open-item')].find(n => n.textContent.includes('export-rich.md')))`)) break;
  await sleep(300);
}
await ev(`[...document.querySelectorAll('.quick-open-item')].find(n => n.textContent.includes('export-rich.md'))?.click()`);
await sleep(1200);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`document.querySelector('.ProseMirror')?.textContent.includes('导出完整性')`)) break;
  await sleep(300);
}
/* 让视图层完成 KaTeX / 代码高亮 / 任务框装饰。 */
await sleep(1200);

const view = await ev(`(() => {
  const katex = document.querySelectorAll('.ProseMirror .katex').length;
  const table = document.querySelectorAll('.ProseMirror table').length;
  const task = document.querySelectorAll('.ProseMirror li[data-item-type="task"]').length;
  const alert = document.querySelectorAll('.ProseMirror .md-alert').length;
  const img = document.querySelector('.ProseMirror img:not(.ProseMirror-separator)')?.getAttribute('src') || null;
  return { katex, table, task, alert, img };
})()`);

await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:export', { detail: 'overwrite' }))`);
await sleep(1800);
const html = fs.existsSync(OUT_HTML) ? fs.readFileSync(OUT_HTML, "utf8") : "";
const body = html.slice(html.indexOf("<body>"), html.lastIndexOf("</body>"));
const checks = {
  "HTML 落盘": fs.existsSync(OUT_HTML) && html.includes("<!DOCTYPE html>"),
  "表格保留": /<table[\s>]/.test(body) && body.includes("列A"),
  "任务列表保留": /data-item-type="task"/.test(body) && /data-checked="true"/.test(body) && /data-checked="false"/.test(body),
  "代码高亮保留": /class="hljs-/.test(body) && !body.includes("code-lang-select"),
  "公式保留": /class="katex/.test(body) && !body.includes("math-source-hidden"),
  "告警保留": /class="[^"]*md-alert/.test(body),
  "图片内联": /<img[^>]+src="data:image\/png;base64,/.test(body),
  "链接保留": /href="https:\/\/example\.com"/.test(body),
  "无编辑器控件": !body.includes("contenteditable") && !body.includes("ProseMirror-selectednode"),
};
const records = Object.entries(checks).map(([name, ok]) => ({
  gate_id: "G-08", requirement_id: `CR93-${name}`, verdict: ok ? "pass" : "fail",
  measured: JSON.stringify({ source: { view, bytes: html.length } }), threshold: name,
  environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
  evidence_files: [OUT, SHOT], human_signature: null,
}));
const pass = records.filter((r) => r.verdict === "pass").length;
const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));
fs.writeFileSync(OUT, JSON.stringify({ requirement: "CR-93", verdict: pass === records.length ? "machine-pass" : "fail", pass, total: records.length, view, html: OUT_HTML, records, screenshot: SHOT, human_signature: null }, null, 2) + "\n");
console.log(JSON.stringify({ pass, total: records.length, view, html: OUT_HTML, checks }));
ws.close();
if (pass !== records.length) process.exitCode = 1;
