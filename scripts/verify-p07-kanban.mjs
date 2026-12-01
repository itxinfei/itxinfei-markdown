/* P-07 真机链路：Markdown 表格 → 看板 → 改标题/拖状态/新建卡片 → 回写同一 .md。
 * 仅真实 Tauri 窗口 + CDP，临时目录结束后删除。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-p07-kanban.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-p07-kanban.png";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-p07-"));
const doc = path.join(root, "看板.md");
const original = [
  "# 迭代看板",
  "",
  "| 状态 | 任务 | 负责人 |",
  "| --- | --- | --- |",
  "| 待办 | 对齐需求 | 心飞 |",
  "| 进行中 | 写接口 | 小飞 |",
  "| 已完成 | 建仓库 | 阿飞 |",
  "",
  "结尾必须保留。",
].join("\n");
fs.writeFileSync(doc, original);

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
  width: localStorage.getItem('xinfeimd-sidebar-width'),
  theme: localStorage.getItem('xinfeimd-theme'),
}))()`);
await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(root)});
  localStorage.setItem('xinfeimd-sidebar-visible', '1');
  localStorage.setItem('xinfeimd-sidebar-view', 'files');
  localStorage.setItem('xinfeimd-sidebar-width', '400');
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
  const count = await ev(`document.querySelectorAll('.quick-open-item').length`);
  if (count > 0) {
    await ev(`document.querySelector('.quick-open-item')?.click()`);
    opened = true;
    break;
  }
  await sleep(200);
}
await sleep(600);
/* CR-108：看板已从侧栏标签移入「视图」菜单，改为独立弹窗。 */
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'view-kanban' })`);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`Boolean(document.querySelector('.panel-title')?.textContent?.includes('看板') && document.querySelector('.kanban-panel'))`)) break;
  await sleep(200);
}
await sleep(400);

const records = [];
function rec(name, pass, detail) {
  records.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}
function rowsOf(md) {
  return md.split("\n").filter((line) => line.trim().startsWith("|")).map((line) => line.trim().replace(/\|$/, "").replace(/^\|/, "").split("|").map((cell) => cell.trim()));
}
function hasRow(md, expected) {
  return rowsOf(md).some((row) => expected.every((value, index) => row[index] === value));
}

const initial = await ev(`(() => ({
  editor: document.querySelector('.ProseMirror')?.textContent?.includes('结尾必须保留') || false,
  panel: Boolean(document.querySelector('.kanban-panel')),
  columns: [...document.querySelectorAll('.kanban-column')].map(c => ({
    status: c.querySelector('.kanban-status')?.textContent?.trim(),
    count: Number(c.querySelector('.kanban-count')?.textContent || '0'),
  })),
  cards: document.querySelectorAll('.kanban-card').length,
}))()`);
rec("KANBAN-OPEN-FROM-TABLE", opened && initial.editor && initial.panel, JSON.stringify(initial));
rec("KANBAN-THREE-COLUMNS", initial.columns.length === 3 && initial.cards === 3, JSON.stringify(initial.columns));

/* 标题改单元格：改第一张卡片标题，保存后读磁盘。 */
await ev(`(() => {
  const input = document.querySelector('.kanban-card .kanban-card-title');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  setter.set.call(input, '对齐需求-改');
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
})()`);
await sleep(300);
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-save' })`);
await sleep(500);
const afterTitle = fs.readFileSync(doc, "utf8");
rec("KANBAN-TITLE-WRITEBACK", hasRow(afterTitle, ["待办", "对齐需求-改", "心飞"]) && afterTitle.includes("结尾必须保留。"), afterTitle.split("\n").slice(4, 7).join("\n"));

/* 拖第一张卡片到“已完成”列。 */
await ev(`(() => {
  const card = [...document.querySelectorAll('.kanban-card')][0];
  const column = [...document.querySelectorAll('.kanban-column')].find(c => c.querySelector('.kanban-status')?.textContent?.trim() === '已完成');
  const dt = new DataTransfer();
  card.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
  column.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  return true;
})()`);
await sleep(400);
const afterDrop = await ev(`[...document.querySelectorAll('.kanban-column')].map(c => ({
  status: c.querySelector('.kanban-status')?.textContent?.trim(),
  count: Number(c.querySelector('.kanban-count')?.textContent || '0'),
}))`);
rec("KANBAN-DRAG-STATUS", afterDrop.find((c) => c.status === "已完成")?.count === 2 && afterDrop.find((c) => c.status === "待办")?.count === 0, JSON.stringify(afterDrop));
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-save' })`);
await sleep(500);
const diskDrop = fs.readFileSync(doc, "utf8");
rec("KANBAN-DRAG-WRITEBACK", hasRow(diskDrop, ["已完成", "对齐需求-改", "心飞"]) && diskDrop.includes("结尾必须保留。"), diskDrop.split("\n").slice(4, 7).join("\n"));

/* 新建卡片追加到表格末尾。 */
await ev(`(() => {
  const column = [...document.querySelectorAll('.kanban-column')].find(c => c.querySelector('.kanban-status')?.textContent?.trim() === '待办');
  column.querySelector('.kanban-add')?.click();
  return true;
})()`);
await sleep(400);
await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-save' })`);
await sleep(500);
const diskAdd = fs.readFileSync(doc, "utf8");
rec("KANBAN-ADD-CARD", hasRow(diskAdd, ["待办", "新卡片", ""]) && diskAdd.includes("结尾必须保留。"), diskAdd.split("\n").slice(4, 8).join("\n"));

const final = await ev(`[...document.querySelectorAll('.kanban-column')].map(c => ({
  status: c.querySelector('.kanban-status')?.textContent?.trim(),
  count: Number(c.querySelector('.kanban-count')?.textContent || '0'),
}))`);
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
  if (${JSON.stringify(saved.width)} === null) localStorage.removeItem('xinfeimd-sidebar-width');
  else localStorage.setItem('xinfeimd-sidebar-width', ${JSON.stringify(saved.width)});
  return true;
})()`);

const pass = records.filter((item) => item.pass).length;
const report = {
  meta: { source: "Tauri 2 桌面窗口 Windows WebView2，CDP :9333，dev", command: "node scripts/verify-p07-kanban.mjs", at: new Date().toISOString(), root },
  pass,
  total: records.length,
  records,
  final,
  disk: fs.readFileSync(doc, "utf8"),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
fs.rmSync(root, { recursive: true, force: true });
console.log(JSON.stringify({ pass, total: records.length, report: OUT, shot: SHOT }));
process.exit(pass === records.length ? 0 : 1);
