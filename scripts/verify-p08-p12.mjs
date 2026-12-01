/* P-08 / P-12 真机链路：每日笔记落盘与不覆盖、写作统计与状态栏同口径。
 * 仅真实 Tauri 窗口 + CDP；写盘落在临时目录，结束后删除。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-p08-p12.json";
const SHOT_STATS = "docs/benchmarks/ui-contrast/ui-p12-writing-stats.png";
const SHOT_DAILY = "docs/benchmarks/ui-contrast/ui-p08-daily-note.png";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-p08-"));
const today = new Date();
const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
const dailyPath = path.join(root, `${date}.md`);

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
        return { send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { send, ev } = await connect();
const original = await ev(`(() => ({
  workspace: localStorage.getItem('xinfeimd-workspace-root'),
  quick: localStorage.getItem('xinfeimd-quick-open-root'),
  theme: localStorage.getItem('xinfeimd-theme'),
  sidebar: localStorage.getItem('xinfeimd-sidebar-visible'),
  view: localStorage.getItem('xinfeimd-sidebar-view'),
}))()`);
await ev(`(async () => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-theme', 'light');
  localStorage.setItem('xinfeimd-sidebar-visible', '0');
  localStorage.setItem('xinfeimd-sidebar-view', 'files');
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

const records = [];
function rec(name, pass, detail) {
  records.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-daily-note' })`);
let created = false;
for (let i = 0; i < 40; i += 1) {
  if (fs.existsSync(dailyPath)) { created = true; break; }
  await sleep(200);
}
const disk = created ? fs.readFileSync(dailyPath, "utf8") : "";
rec("DAILY-FILE-CREATED", created, dailyPath);
rec("DAILY-STANDARD-MD", disk.startsWith(`# ${date} 日记`) && disk.includes(`> 日期：${date}`) && disk.includes("## 今日记录"), disk.slice(0, 60));

let opened = "";
for (let i = 0; i < 40; i += 1) {
  opened = await ev(`({
    status: document.querySelector('.status-note')?.textContent?.trim() || '',
    body: document.querySelector('.ProseMirror')?.textContent?.includes('今日记录') || false,
  })`);
  if (opened.status === `${date}.md` && opened.body) break;
  await sleep(200);
}
rec("DAILY-OPENED", opened.status === `${date}.md` && opened.body, JSON.stringify(opened));
await ev(`document.querySelector('.app')?.dispatchEvent(new MouseEvent('mousemove', { clientY: window.innerHeight - 8, bubbles: true }))`);
await sleep(300);
const shotDaily = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_DAILY, Buffer.from(shotDaily.result.data, "base64"));

/* 磁盘已有当天文件：再次触发必须读盘，不得用模板覆盖。 */
fs.appendFileSync(dailyPath, "\nDISK-KEEP-P08\n");
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-daily-note' })`);
let kept = false;
for (let i = 0; i < 30; i += 1) {
  kept = await ev(`document.querySelector('.ProseMirror')?.textContent?.includes('DISK-KEEP-P08') || false`);
  if (kept) break;
  await sleep(200);
}
rec("DAILY-EXISTING-NOT-OVERWRITTEN", kept && fs.readFileSync(dailyPath, "utf8").includes("DISK-KEEP-P08"), "");

/* 收回测试标记，回到干净日记正文后再截统计图。 */
fs.writeFileSync(dailyPath, disk);
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-daily-note' })`);
for (let i = 0; i < 30; i += 1) {
  const clean = await ev(`!document.querySelector('.ProseMirror')?.textContent?.includes('DISK-KEEP-P08')`);
  if (clean) break;
  await sleep(200);
}
await sleep(4200);

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-writing-stats' })`);
await sleep(400);
const stats = await ev(`(() => {
  const modal = document.querySelector('.stats-dialog');
  const cells = [...document.querySelectorAll('.stats-cell')].map(cell => ({
    label: cell.querySelector('.stats-label')?.textContent?.trim(),
    value: cell.querySelector('strong')?.textContent?.trim(),
  }));
  const status = document.querySelector('.status-metrics')?.textContent?.trim() || '';
  const statusWords = Number((status.match(/(\\d+) 词/) || [])[1] || -1);
  return {
    open: Boolean(modal),
    cells,
    status,
    statusWords,
    buttons: [...modal?.querySelectorAll('button') || []].map(b => b.textContent?.trim()),
    target: modal?.querySelector('input[type=number]')?.value || '',
  };
})()`);
const statWords = Number(stats.cells.find((cell) => cell.label === "字数")?.value || -1);
rec("STATS-MODAL-OPEN", stats.open && stats.cells.length === 6, JSON.stringify(stats.cells));
rec("STATS-WORDCOUNT-SAME-AS-STATUSBAR", statWords === stats.statusWords, `stats=${statWords} status=${stats.statusWords}`);
rec("STATS-EXPORT-ACTION", stats.buttons.includes("导出报告"), JSON.stringify(stats.buttons));

await ev(`(() => {
  const input = document.querySelector('.stats-dialog input[type=number]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  setter.set.call(input, '100');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`);
await sleep(250);
const progress = await ev(`({
  target: document.querySelector('.stats-dialog input[type=number]')?.value,
  text: document.querySelector('.stats-progress-text')?.textContent?.trim(),
  fill: document.querySelector('.stats-progress-fill')?.style?.width,
  stored: localStorage.getItem('xinfeimd-writing-target'),
})`);
rec("STATS-TARGET-PERSISTED", progress.target === "100" && progress.stored === "100" && progress.fill !== "", JSON.stringify(progress));

const shotStats = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_STATS, Buffer.from(shotStats.result.data, "base64"));

await ev(`document.querySelector('.stats-close')?.click()`);
await sleep(200);
const closed = await ev(`!document.querySelector('.stats-dialog')`);
rec("STATS-ESC-CLOSE-BUTTON", closed, "");

await ev(`(async () => {
  localStorage.setItem('xinfeimd-writing-target', '1000');
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(original.workspace)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(original.quick)});
  localStorage.setItem('xinfeimd-theme', ${JSON.stringify(original.theme || "light")});
  if (${JSON.stringify(original.sidebar)} === null) localStorage.removeItem('xinfeimd-sidebar-visible');
  else localStorage.setItem('xinfeimd-sidebar-visible', ${JSON.stringify(original.sidebar)});
  if (${JSON.stringify(original.view)} === null) localStorage.removeItem('xinfeimd-sidebar-view');
  else localStorage.setItem('xinfeimd-sidebar-view', ${JSON.stringify(original.view)});
  return true;
})()`);

const pass = records.filter((item) => item.pass).length;
const report = {
  meta: {
    source: "Tauri 2 桌面窗口 Windows WebView2，CDP :9333，dev",
    command: "node scripts/verify-p08-p12.mjs",
    at: new Date().toISOString(),
    root,
    date,
  },
  pass,
  total: records.length,
  records,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
fs.rmSync(root, { recursive: true, force: true });
console.log(JSON.stringify({ pass, total: records.length, report: OUT, shots: [SHOT_DAILY, SHOT_STATS] }));
process.exit(pass === records.length ? 0 : 1);
