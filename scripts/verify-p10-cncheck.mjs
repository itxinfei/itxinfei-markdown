/* P-10 真机链路：中文错别字/叠字/连续标点/自定义词表 → 视图波浪线；
   代码块不误标，关闭开关后清零，磁盘 Markdown 原样。 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-p10-cncheck.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-p10-cncheck.png";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-p10-"));
const doc = path.join(root, "中文检查.md");
const body = [
  "# 中文检查",
  "",
  "请**在次**确认，这是的的重复，按装完成后再走。",
  "",
  "标点错误，，后面还有。。两处。",
  "",
  "```text",
  "在次 只出现在代码块，不应标红。",
  "```",
  "",
  "结尾保留。",
].join("\n");
fs.writeFileSync(doc, body);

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
  cn: localStorage.getItem('xinfeimd-cncheck'),
  extra: localStorage.getItem('xinfeimd-cncheck-extra'),
  exports: localStorage.getItem('xinfeimd-custom-exports'),
}))()`);
await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-sidebar-visible', '0');
  localStorage.setItem('xinfeimd-theme', 'light');
  localStorage.removeItem('xinfeimd-cncheck');
  localStorage.setItem('xinfeimd-cncheck-extra', '按装=安装');
  localStorage.removeItem('xinfeimd-custom-exports');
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
await sleep(800);

const records = [];
function rec(name, pass, detail) {
  records.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}

const check = await ev(`(() => {
  const errors = [...document.querySelectorAll('.spell-error')];
  const code = document.querySelector('.ProseMirror pre, .ProseMirror code')?.textContent || '';
  return {
    count: errors.length,
    texts: errors.map(n => n.textContent),
    titles: errors.map(n => n.getAttribute('title')),
    inCode: [...document.querySelectorAll('.ProseMirror pre .spell-error, .ProseMirror code .spell-error')].length,
    body: document.querySelector('.ProseMirror')?.textContent?.includes('结尾保留') || false,
    codeText: code.includes('在次'),
  };
})()`);
rec("CNCHECK-OPENED", opened && check.body, JSON.stringify({ opened, body: check.body }));
rec("CNCHECK-FINDS-TYPOS", ["在次", "的的", "按装"].every((word) => check.texts.includes(word)), JSON.stringify(check.texts));
rec("CNCHECK-PUNCTUATION", check.count >= 5, JSON.stringify(check.count));
rec("CNCHECK-CODE-EXCLUDED", check.inCode === 0 && check.codeText, JSON.stringify({ inCode: check.inCode, codeText: check.codeText }));
rec("CNCHECK-TOOLTIP", check.titles.some((title) => title?.includes("安装")), JSON.stringify(check.titles));

await ev(`(() => {
  localStorage.setItem('xinfeimd-cncheck', '0');
  window.dispatchEvent(new CustomEvent('xinfeimd:cncheck-change'));
  return true;
})()`);
await sleep(400);
const off = await ev(`document.querySelectorAll('.spell-error').length`);
rec("CNCHECK-SWITCH-OFF", off === 0, String(off));
await ev(`(() => {
  localStorage.removeItem('xinfeimd-cncheck');
  window.dispatchEvent(new CustomEvent('xinfeimd:cncheck-change'));
  return true;
})()`);
await sleep(400);

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-save' })`);
await sleep(500);
const disk = fs.readFileSync(doc, "utf8");
const normal = (text) => text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
rec("CNCHECK-MARKDOWN-UNCHANGED", normal(disk) === normal(body) && disk.includes("**在次**"), disk.slice(0, 60));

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
  if (${JSON.stringify(saved.cn)} === null) localStorage.removeItem('xinfeimd-cncheck');
  else localStorage.setItem('xinfeimd-cncheck', ${JSON.stringify(saved.cn)});
  if (${JSON.stringify(saved.extra)} === null) localStorage.removeItem('xinfeimd-cncheck-extra');
  else localStorage.setItem('xinfeimd-cncheck-extra', ${JSON.stringify(saved.extra)});
  if (${JSON.stringify(saved.exports)} === null) localStorage.removeItem('xinfeimd-custom-exports');
  else localStorage.setItem('xinfeimd-custom-exports', ${JSON.stringify(saved.exports)});
  return true;
})()`);

const pass = records.filter((item) => item.pass).length;
const report = {
  meta: { source: "Tauri 2 桌面窗口 Windows WebView2，CDP :9333，dev", command: "node scripts/verify-p10-cncheck.mjs", at: new Date().toISOString(), root },
  pass,
  total: records.length,
  records,
  check,
  disk,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
fs.rmSync(root, { recursive: true, force: true });
console.log(JSON.stringify({ pass, total: records.length, report: OUT, shot: SHOT }));
process.exit(pass === records.length ? 0 : 1);
