/* CR-108 真机链路：链接与看板移出侧栏标签，改由「视图」菜单打开独立弹窗；
   弹窗内功能不缩水，Esc 可关，链接点击可打开目标文档。 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-cr108-aux-dialogs.json";
const SHOT_LINKS = "docs/benchmarks/ui-contrast/ui-cr108-links.png";
const SHOT_KANBAN = "docs/benchmarks/ui-contrast/ui-cr108-kanban.png";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-cr108-"));
const alpha = path.join(root, "alpha.md");
const beta = path.join(root, "beta.md");
fs.writeFileSync(
  alpha,
  ["# Alpha", "", "引用一篇笔记 [[beta]]。", "", "| 任务 | 状态 |", "|---|---|", "| 写周报 | 待办 |", "| 发布 | 已完成 |"].join("\n"),
);
fs.writeFileSync(beta, ["# Beta", "", "回到 [[alpha]]。", "", "结尾保留。"].join("\n"));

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
  localStorage.setItem('xinfeimd-sidebar-visible', '1');
  localStorage.setItem('xinfeimd-sidebar-view', 'files');
  localStorage.setItem('xinfeimd-theme', 'light');
  return true;
})()`);
await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load', { detail: ${JSON.stringify(root)} }))`);
let rowReady = false;
for (let i = 0; i < 60; i += 1) {
  if (await ev(`[...document.querySelectorAll('.tree-row')].some(n => n.getAttribute('data-tree-row') === ${JSON.stringify(alpha)})`)) {
    rowReady = true;
    break;
  }
  await sleep(300);
}
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await ev(`[...document.querySelectorAll('.seg-tab')].find(n => n.textContent.trim() === '文件')?.click()`);
await sleep(500);

const clicked = await ev(`(() => {
  const row = [...document.querySelectorAll('.tree-row')].find(n => n.getAttribute('data-tree-row') === ${JSON.stringify(alpha)});
  row?.click();
  return Boolean(row);
})()`);
let openedDoc = { body: false, status: "" };
for (let i = 0; i < 40; i += 1) {
  openedDoc = await ev(`(() => ({
    body: document.querySelector('.ProseMirror')?.textContent?.includes('Alpha') || false,
    status: document.querySelector('.status-note')?.textContent || '',
  }))()`);
  if (openedDoc.body) break;
  await sleep(300);
}

const records = [];
function rec(name, pass, detail) {
  records.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}

const tabs = await ev(`[...document.querySelectorAll('.sidebar-tabs .seg-label')].map(n => n.textContent.trim())`);
rec("CR108-DOC-OPEN", rowReady && clicked && openedDoc.body, JSON.stringify({ rowReady, clicked, ...openedDoc }));
rec("CR108-SIDEBAR-TABS", JSON.stringify(tabs) === JSON.stringify(["文件", "大纲"]), JSON.stringify(tabs));

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'view-links' })`);
let linksOpen = false;
for (let i = 0; i < 30; i += 1) {
  if (await ev(`Boolean(document.querySelector('.panel-title')?.textContent?.includes('链接关系'))`)) {
    linksOpen = true;
    break;
  }
  await sleep(200);
}
await sleep(700);
const links = await ev(`(() => ({
  title: document.querySelector('.panel-title')?.textContent || '',
  panel: Boolean(document.querySelector('[data-link-panel]')),
  backlinks: document.querySelectorAll('[data-link-backlinks] .link-open').length,
  outgoing: document.querySelectorAll('[data-link-outgoing] .link-open').length,
  dialog: Boolean(document.querySelector('.panel-dialog')),
}))()`);
rec("CR108-LINKS-DIALOG", linksOpen && links.dialog && links.panel && links.backlinks >= 1 && links.outgoing >= 1, JSON.stringify(links));
const shot1 = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_LINKS, Buffer.from(shot1.result.data, "base64"));

await ev(`document.querySelector('[data-link-backlinks] .link-open')?.click()`);
await sleep(900);
const afterOpen = await ev(`(() => ({
  dialog: Boolean(document.querySelector('.panel-dialog')),
  status: document.querySelector('.status-file')?.textContent || document.querySelector('.status-note')?.textContent || '',
  body: document.querySelector('.ProseMirror')?.textContent?.includes('结尾保留') || false,
}))()`);
rec("CR108-LINK-NAVIGATES", !afterOpen.dialog && afterOpen.status.includes("beta.md") && afterOpen.body, JSON.stringify(afterOpen));

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'view-links' })`);
await sleep(400);
await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
await sleep(400);
const linksClosed = await ev(`!document.querySelector('.panel-dialog')`);
rec("CR108-LINKS-ESC", linksClosed, String(linksClosed));

await ev(`(() => {
  const row = [...document.querySelectorAll('.tree-row')].find(n => n.getAttribute('data-tree-row') === ${JSON.stringify(alpha)});
  row?.click();
  return Boolean(row);
})()`);
await sleep(900);

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'view-kanban' })`);
let kanbanOpen = false;
for (let i = 0; i < 30; i += 1) {
  if (await ev(`Boolean(document.querySelector('.panel-title')?.textContent?.includes('看板'))`)) {
    kanbanOpen = true;
    break;
  }
  await sleep(200);
}
await sleep(600);
const kanban = await ev(`(() => ({
  title: document.querySelector('.panel-title')?.textContent || '',
  columns: document.querySelectorAll('.kanban-column').length,
  cards: document.querySelectorAll('.kanban-card').length,
  statuses: [...document.querySelectorAll('.kanban-status')].map(n => n.textContent.trim()),
  hasBody: document.querySelector('.ProseMirror')?.textContent?.includes('Alpha') || false,
}))()`);
rec("CR108-KANBAN-DIALOG", kanbanOpen && kanban.columns === 3 && kanban.cards === 2, JSON.stringify(kanban));
const shot2 = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT_KANBAN, Buffer.from(shot2.result.data, "base64"));

await ev(`(() => {
  const input = document.querySelector('.kanban-card-title');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, '写周报（已改）');
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`);
await sleep(500);
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-save' })`);
await sleep(600);
const disk = fs.readFileSync(alpha, "utf8");
rec("CR108-KANBAN-EDIT", disk.includes("写周报（已改）"), disk.includes("写周报（已改）") ? "ok" : disk.slice(0, 80));

await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
await sleep(400);
const kanbanClosed = await ev(`!document.querySelector('.panel-dialog')`);
rec("CR108-KANBAN-ESC", kanbanClosed, String(kanbanClosed));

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
  meta: { source: "Tauri 2 桌面窗口 Windows WebView2，CDP :9333，dev", command: "node scripts/verify-cr108.mjs", at: new Date().toISOString(), root },
  pass,
  total: records.length,
  records,
  links,
  kanban,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
fs.rmSync(root, { recursive: true, force: true });
console.log(JSON.stringify({ pass, total: records.length, report: OUT, shots: [SHOT_LINKS, SHOT_KANBAN] }));
process.exit(pass === records.length ? 0 : 1);
