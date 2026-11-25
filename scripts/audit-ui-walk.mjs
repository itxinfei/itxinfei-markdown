/*
 * UI/功能全面走查（真实 Tauri 桌面窗口 CDP 9222）。
 *
 * 用途：审查性巡检，不是验收门禁——记录观测事实（截图 + 断言 + console 报错），
 * 不写 verdict、不改门禁。发现的 BUG 汇总到 docs/benchmarks/audit/audit-findings.json。
 *
 * 运行前提：`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 pnpm tauri dev` 在跑。
 * 用法：node scripts/audit-ui-walk.mjs
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 9222;
const OUT = path.join(process.cwd(), "docs", "benchmarks", "audit");
fs.mkdirSync(OUT, { recursive: true });
const DIR = path.join(os.tmpdir(), "xinfeimd-audit");
const findings = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function bug(area, desc, evidence) {
  findings.push({ area, desc, evidence });
  console.log(`  [BUG?] ${area}: ${desc}`);
}
function ok(desc) { console.log(`  ok: ${desc}`); }

const sleep2 = sleep;

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        const consoleErrors = []; const exceptions = [];
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
          if (m.method === "Runtime.exceptionThrown") exceptions.push(m.params?.exceptionDetails?.text || "?");
          if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error")
            consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200));
        };
        const send = (method, params = {}) => new Promise((r) => { const n = ++id; pend.set(n, (m) => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: n, method, params })); });
        const ev = (expression) => send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
          .then((r) => { if (r?.result?.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.result.exceptionDetails).slice(0, 200)); return r?.result?.value; });
        return { ws, send, ev, consoleErrors, exceptions };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 连接失败");
}

const ctx = await connect();
let shotN = 0;

async function shot(label) {
  shotN += 1;
  const name = `${String(shotN).padStart(2, "0")}-${label}.png`;
  const vp = await ctx.ev("({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})");
  await ctx.send("Emulation.setDeviceMetricsOverride", { width: Math.round(vp.w), height: Math.round(vp.h), deviceScaleFactor: 2, mobile: false });
  await sleep(250);
  const r = await ctx.send("Page.captureScreenshot", { format: "png" });
  await ctx.send("Emulation.clearDeviceMetricsOverride");
  if (!r?.data) throw new Error(`截图失败 ${name}: ${JSON.stringify(r).slice(0, 200)}`);
  fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, "base64"));
  console.log(`  shot: ${name}`);
  return name;
}

async function cmd(detail) { await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:${JSON.stringify(detail)}}))`); await sleep(400); }

/* ========== 0. 空状态 ========== */
console.log("== 0 空状态 / 初始");
await shot("empty-start");

/* ========== 1. 文件树 + 打开文档 ========== */
console.log("== 1 文件树与文档");
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(path.join(DIR, "sub"), { recursive: true });
fs.writeFileSync(path.join(DIR, "welcome.md"), "# 欢迎\n\n这是一段**加粗**与*斜体*混排的正文。\n\n- 列表项一\n- 列表项二\n\n> 引用一行\n\n```js\nconst a = 1;\n```\n\n| 表头A | 表头B |\n| --- | --- |\n| 1 | 2 |\n", "utf8");
fs.writeFileSync(path.join(DIR, "sub", "nested.md"), "# 嵌套文档\n\n第二层目录的文档。\n", "utf8");
fs.writeFileSync(path.join(DIR, "中文文档.md"), "# 中文文件名\n\n测试中文路径。\n", "utf8");
await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(DIR.replace(/\\/g, "/"))}}))`);
await sleep(800);
const treeRows = await ctx.ev("[...document.querySelectorAll('[data-tree-row]')].map(x=>x.textContent.trim())");
console.log("  tree rows:", JSON.stringify(treeRows));
if (treeRows.length === 0) bug("文件树", "tree-load 后侧栏无任何行", "rows=0");
await ctx.ev("[...document.querySelectorAll('.tree-row')].find(x=>x.textContent.trim().startsWith('welcome'))?.click()");
await sleep(1200);
const editorLen = await ctx.ev("document.querySelector('.ProseMirror')?.textContent?.length ?? 0");
console.log("  editor text len:", editorLen);
if (!editorLen) bug("编辑器", "点击 welcome.md 后编辑区为空", "len=0");
await shot("doc-opened");

/* ========== 2. 状态栏计数 ========== */
console.log("== 2 状态栏");
const sb = await ctx.ev(`(()=>{const el=document.querySelector('.status-bar')||document.querySelector('footer')||document.body.lastElementChild;return {text:el?.textContent?.slice(0,160)}})()`);
console.log("  statusbar:", JSON.stringify(sb));
const charCount = await ctx.ev("[...document.querySelectorAll('.status-bar [class*=count],footer [class*=count]')].map(x=>x.textContent)");
console.log("  counts:", JSON.stringify(charCount));

/* ========== 3. 编辑操作：格式化 / 撤销重做 ========== */
console.log("== 3 编辑与格式化");
await ctx.ev("document.querySelector('.ProseMirror')?.focus()");
await ctx.send("Input.insertText", { text: "X" });
await sleep(200);
await cmd("fmt-bold");
await sleep(300);
const boldApplied = await ctx.ev("document.querySelector('.ProseMirror')?.innerHTML?.includes('strong')");
boldApplied ? ok("fmt-bold 生效（出现 strong 节点）") : bug("格式化", "fmt-bold 未生效", "no strong");
await cmd("edit-undo"); await sleep(250);
const undoOk = await ctx.ev("!document.querySelector('.ProseMirror')?.textContent?.includes('**X**')");
undoOk ? ok("undo 可用") : bug("编辑", "undo 后仍有格式残留（需人工复核）", "");
await cmd("edit-redo"); await sleep(250);

/* ========== 4. 查找替换 ========== */
console.log("== 4 查找替换");
await cmd("edit-find"); await sleep(500);
const findBar = await ctx.ev("!!document.querySelector('.find-bar')");
findBar ? ok("查找栏出现") : bug("查找替换", "edit-find 后 .find-bar 未出现", "");
if (findBar) {
  await shot("find-bar");
  const count = await ctx.ev("document.querySelector('.find-count')?.textContent");
  console.log("  find-count:", JSON.stringify(count));
  await ctx.ev("document.querySelector('.find-input') && (()=>{const i=document.querySelector('.find-input');i.value='列表';i.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await sleep(500);
  const hits = await ctx.ev("document.querySelector('.find-count')?.textContent");
  console.log("  hits for 列表:", JSON.stringify(hits));
  if (hits && /0\s*\/\s*0|^0$/.test(hits.trim())) bug("查找替换", "查找「列表」命中 0（应≥2）", hits);
  await cmd("edit-find"); await sleep(300); // 再按一次切关闭
  await cmd("edit-find"); await sleep(200);
}

/* ========== 5. 视图模式 ========== */
console.log("== 5 视图模式");
for (const v of ["view-outline", "view-source", "view-typewriter", "view-focus"]) {
  await cmd(v); await sleep(500);
  await shot(v.replace("view-", ""));
  await cmd(v); await sleep(400); // 切回
}
const stillEditable = await ctx.ev("(()=>{const pm=document.querySelector('.ProseMirror');return pm&&pm.getAttribute('contenteditable')!=='false'})()");
stillEditable ? ok("各视图往返后编辑区仍可编辑") : bug("视图", "视图往返后编辑区失去可编辑态", "");

/* ========== 6. 缩放 ========== */
console.log("== 6 缩放");
await cmd("view-zoom-in"); await cmd("view-zoom-in"); await sleep(300);
const zoomIndicator = await ctx.ev("[...document.querySelectorAll('footer .footer-entry,footer span,footer button')].map(x=>x.textContent.trim()).find(t=>/%$/.test(t))");
console.log("  zoom indicator:", JSON.stringify(zoomIndicator));
if (!zoomIndicator) bug("缩放", "状态栏无百分比指示", "");
await cmd("view-zoom-reset"); await sleep(300);
await shot("zoom");

/* ========== 7. 快速打开 ========== */
console.log("== 7 快速打开");
await cmd("file-quick-open"); await sleep(500);
const qo = await ctx.ev("!!document.querySelector('.quick-open')");
qo ? ok("QuickOpen 出现") : bug("快速打开", "file-quick-open 后 .quick-open 未出现", "");
if (qo) {
  await shot("quick-open");
  await ctx.ev("(()=>{const i=document.querySelector('.quick-open-input');if(i){i.value='nested';i.dispatchEvent(new Event('input',{bubbles:true}));}})()");
  await sleep(500);
  const items = await ctx.ev("[...document.querySelectorAll('.quick-open-item')].map(x=>x.textContent.trim())");
  console.log("  quick-open items:", JSON.stringify(items));
  if (!items.some((t) => t.includes("nested"))) bug("快速打开", "输入 nested 后无匹配项", JSON.stringify(items));
  await ctx.ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
  await sleep(300);
  const qoClosed = await ctx.ev("!document.querySelector('.quick-open')");
  qoClosed ? ok("Esc 关闭 QuickOpen") : bug("快速打开", "Esc 未关闭 QuickOpen", "");
}

/* ========== 8. 偏好设置各页 ========== */
console.log("== 8 偏好设置");
await cmd("file-preferences"); await sleep(600);
const prefsOpen = await ctx.ev("(()=>{const el=document.querySelector('.prefs-dialog');return !!el})()");
prefsOpen ? ok("偏好设置打开") : bug("偏好设置", "file-preferences 未打开 .prefs-dialog", "");
if (prefsOpen) {
  const tabs = await ctx.ev("[...document.querySelectorAll('.prefs-nav-item')].map(x=>x.textContent.trim())");
  console.log("  tabs:", JSON.stringify(tabs));
  for (let i = 0; i < tabs.length; i++) {
    await ctx.ev(`[...document.querySelectorAll('.prefs-nav-item')][${i}].click()`);
    await sleep(400);
    await shot(`prefs-${i}`);
  }
  // 插件页内容抽查
  const pluginText = await ctx.ev("[...document.querySelectorAll('.prefs-nav-item')].map(x=>x.textContent.trim()).includes('插件')");
  if (!pluginText) bug("偏好设置", "导航中缺「插件」页", JSON.stringify(tabs));
  await ctx.ev("document.querySelector('.prefs-close')?.click()"); await sleep(300);
}

/* ========== 9. 深色主题 ========== */
console.log("== 9 深色主题");
const themeToggled = await ctx.ev(`(()=>{
  const html=document.documentElement;
  const before=html.dataset.theme||'light';
  const next=before==='dark'?'light':'dark';
  html.dataset.theme=next;
  return {before,next};
})()`);
await sleep(400);
await shot("dark-editor");
await cmd("file-preferences"); await sleep(500);
await shot("dark-prefs");
await ctx.ev("document.querySelector('.prefs-close')?.click()"); await sleep(200);
await ctx.ev(`document.documentElement.dataset.theme=${JSON.stringify(themeToggled.before)}`);
await sleep(300);

/* ========== 10. 新建文档 ========== */
console.log("== 10 新建");
await cmd("file-new"); await sleep(600);
const newLen = await ctx.ev("document.querySelector('.ProseMirror')?.textContent?.trim()?.length ?? -1");
if (newLen !== 0) bug("新建", "file-new 后编辑区非空", `len=${newLen}`);
else ok("file-new 后为空白文档");
const untitled = await ctx.ev("[...document.querySelectorAll('footer *')].map(x=>x.textContent.trim()).some(t=>t.includes('未命名')||t.toLowerCase().includes('untitled')||t.includes('无标题'))");
untitled ? ok("新建后状态栏显示未命名标题") : bug("新建", "状态栏未见未命名标题（需人工确认标题展示）", "");

/* ========== 11. 汇总 ========== */
console.log("\n== 汇总");
console.log(`截图 ${shotN} 张 → docs/benchmarks/audit/`);
console.log(`console errors: ${ctx.consoleErrors.length}`, ctx.consoleErrors.slice(0, 5));
console.log(`uncaught exceptions: ${ctx.exceptions.length}`, ctx.exceptions.slice(0, 5));
ctx.exceptions.forEach((t) => bug("运行时", "未捕获异常", t));
fs.writeFileSync(path.join(OUT, "audit-findings.json"), JSON.stringify({
  generatedAt: new Date().toISOString(),
  screenshots: shotN,
  consoleErrors: ctx.consoleErrors,
  exceptions: ctx.exceptions,
  findings,
}, null, 2));
console.log("findings:", findings.length);
ctx.ws.close();
process.exit(0);
