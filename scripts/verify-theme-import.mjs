/*
 * CR-95 F-15：用户自备 Typora 主题 CSS 导入 + 选择器兼容 + 作用域隔离。
 * 依赖 pnpm tauri dev、CDP :9333。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-cr95-theme-import.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr95-theme-editor.png";
const SHOT_PREFS = "docs/benchmarks/ui-contrast/ui-cr95-theme-prefs.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-theme-import.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 80; i += 1) {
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

const base = path.join(os.tmpdir(), `xinfeimd-theme-${Date.now()}`);
fs.mkdirSync(base, { recursive: true });
const cssPath = path.join(base, "custom-theme.css");
fs.writeFileSync(cssPath, `/* 用户自备主题夹具，非官方资产 */
body { background-color: #faf0e6; color: #222222; }
#write { max-width: 900px; }
#write h1 { color: #b22222; border-bottom: 2px solid #b22222; }
#write blockquote { border-left: 4px solid #c86432; color: #555555; }
.md-fences { background-color: #eeeeee; }
.md-table td { border: 1px solid #785028; }
#write a { color: #0066cc; }
`, "utf8");
const md = [
  "# 主题导入验收",
  "",
  "正文段落，包含 [链接](https://example.com)。",
  "",
  "> 引用块用于验证左侧描边。",
  "",
  "```js",
  "const theme = 'custom';",
  "```",
  "",
  "| 列 A | 列 B |",
  "| ---- | ---- |",
  "| 1 | 2 |",
  "",
  "#write 未被解析为标题，只作为正文装饰。",
  "",
].join("\n");
fs.writeFileSync(path.join(base, "theme-demo.md"), md, "utf8");

const { ws, send, ev } = await connect();
await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(base)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(base)});
  localStorage.setItem('xinfeimd-css-preset', 'default');
  localStorage.removeItem('xinfeimd-user-css');
  localStorage.removeItem('xinfeimd-theme-name');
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
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
await sleep(700);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`Boolean([...document.querySelectorAll('.quick-open-item')].find(n => n.textContent.includes('theme-demo.md')))`)) break;
  await sleep(300);
}
await ev(`[...document.querySelectorAll('.quick-open-item')].find(n => n.textContent.includes('theme-demo.md'))?.click()`);
await sleep(900);

const measure = `(() => {
  const content = document.querySelector('.editor-content');
  const editor = document.querySelector('.ProseMirror');
  const h1 = editor.querySelector('h1');
  const quote = editor.querySelector('blockquote');
  const pre = editor.querySelector('pre');
  const td = editor.querySelector('table td');
  const link = editor.querySelector('a');
  const sidebar = document.querySelector('.sidebar');
  const cs = (node, pseudo) => node ? getComputedStyle(node, pseudo || null) : null;
  return {
    h1Color: cs(h1)?.color,
    editorBg: cs(content)?.backgroundColor,
    quoteBorder: cs(quote)?.borderLeftColor,
    preBg: cs(pre)?.backgroundColor,
    tdBorder: cs(td)?.borderTopColor,
    linkColor: cs(link)?.color,
    sidebarBg: cs(sidebar)?.backgroundColor,
    bodyBg: cs(document.body)?.backgroundColor,
  };
})()`;

const before = await ev(measure);
const imported = await ev(`window.__TAURI_INTERNALS__.invoke('import_theme_css', { path: ${JSON.stringify(cssPath)} })`);
if (!imported || !imported.css) throw new Error("import_theme_css 未返回 CSS");
await ev(`(() => {
  localStorage.setItem('xinfeimd-css-preset', 'default');
  localStorage.setItem('xinfeimd-user-css', ${JSON.stringify(imported.css)});
  localStorage.setItem('xinfeimd-theme-name', ${JSON.stringify(imported.name)});
  window.dispatchEvent(new CustomEvent('xinfeimd:editor-css-change'));
  return true;
})()`);
await sleep(600);
const after = await ev(measure);

const records = [];
const rec = (id, ok, measured, threshold) => records.push({
  gate_id: "G-08", requirement_id: `CR95-${id}`, verdict: ok ? "pass" : "fail",
  measured: JSON.stringify(measured), threshold,
  environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
  evidence_files: [OUT, SHOT, SHOT_PREFS], human_signature: null,
});

rec("RUST-IMPORT", Boolean(imported.css.includes("#write h1") && imported.name === "custom-theme" && imported.path.endsWith("custom-theme.css")), { name: imported.name, bytes: imported.css.length }, "Rust 读取 .css，返回名称与原文");
rec("H1", after.h1Color === "rgb(178, 34, 34)" && before.h1Color !== after.h1Color, { before: before.h1Color, after: after.h1Color }, "h1 应用主题色");
rec("BODY-SCOPE", after.editorBg === "rgb(250, 240, 230)" && after.bodyBg === before.bodyBg, { editor: after.editorBg, bodyBefore: before.bodyBg, bodyAfter: after.bodyBg }, "body 规则重绑到编辑区，window 背景不变");
rec("QUOTE", after.quoteBorder === "rgb(200, 100, 50)", { before: before.quoteBorder, after: after.quoteBorder }, "引用左侧描边应用主题色");
rec("CODE", after.preBg === "rgb(238, 238, 238)", { before: before.preBg, after: after.preBg }, "代码块背景应用主题色");
rec("TABLE", after.tdBorder === "rgb(120, 80, 40)", { before: before.tdBorder, after: after.tdBorder }, "表格边框应用主题色");
rec("LINK", after.linkColor === "rgb(0, 102, 204)", { before: before.linkColor, after: after.linkColor }, "链接颜色应用主题色");
rec("CHROME", after.sidebarBg === before.sidebarBg, { before: before.sidebarBg, after: after.sidebarBg }, "侧栏 chrome 不被用户主题污染");

const shot1 = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot1.result.data, "base64"));

/* 主题切换不重启：通过偏好外观页切到深色再切回，已导入样式仍在。 */
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-preferences" }))`);
await sleep(500);
const prefs = await ev(`(() => ({
  open: Boolean(document.querySelector('[data-pref="theme-import"]')),
  importText: document.querySelector('[data-pref="theme-import"]')?.textContent?.trim(),
  themeName: document.querySelector('[data-pref="theme-name"]')?.textContent?.trim(),
  remove: Boolean(document.querySelector('[data-pref="theme-remove"]')),
}))()`);
rec("PREFS-ENTRY", prefs.open && prefs.themeName?.includes("custom-theme") && prefs.remove, prefs, "外观页有导入入口并显示当前主题名");
const shot2 = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_PREFS, Buffer.from(shot2.result.data, "base64"));

await ev(`document.querySelector('[data-pref="theme-dark"]')?.click()`);
await sleep(500);
const dark = await ev(measure);
await ev(`document.querySelector('[data-pref="theme-light"]')?.click()`);
await sleep(500);
const light = await ev(measure);
rec("SWITCH-NO-RESTART", dark.h1Color === "rgb(178, 34, 34)" && light.h1Color === "rgb(178, 34, 34)" && light.editorBg === "rgb(250, 240, 230)", { darkH1: dark.h1Color, lightH1: light.h1Color, lightBg: light.editorBg }, "浅/深切换后自定义主题仍生效");

/* 移除按钮真实点击：恢复默认，H1 不再红。 */
await ev(`document.querySelector('[data-pref="theme-remove"]')?.click()`);
await sleep(500);
const removed = await ev(measure);
rec("REMOVE", removed.h1Color !== "rgb(178, 34, 34)" && removed.editorBg !== "rgb(250, 240, 230)", { h1: removed.h1Color, bg: removed.editorBg }, "移除导入主题后恢复默认样式");

const pass = records.filter((r) => r.verdict === "pass").length;
fs.writeFileSync(OUT, JSON.stringify({ requirement: "CR-95", verdict: pass === records.length ? "machine-pass" : "fail", pass, total: records.length, before, after, records, screenshots: [SHOT, SHOT_PREFS], human_signature: null }, null, 2) + "\n");
console.log(JSON.stringify({ pass, total: records.length, before, after, prefs, imported: { name: imported.name, bytes: imported.css.length } }));
ws.close();
if (pass !== records.length) process.exitCode = 1;
