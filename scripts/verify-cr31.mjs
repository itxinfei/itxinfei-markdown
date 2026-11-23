/*
 * CR-31 侧栏文件/大纲面板减法验证（真实 Tauri 桌面窗口 CDP）
 * 口径：文件视图只保留树——列表/树切换按钮=0、FileListPanel DOM=0、
 *       面板内大按钮=0；头部图标=2（打开文件夹/关闭）；
 *       紧凑行圆角=6px（--radius-control）；空状态存在。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import path from "path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
const results = [];
let ctx = null;
let pass = 0;
let fail = 0;
let skip = 0;

function ck(name, cond, detail = "") {
  if (cond === null) { skip += 1; results.push({ name, status: "SKIP", detail }); return; }
  if (cond) pass += 1; else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
}

async function connect() {
  for (let i = 0; i < 90; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find(t => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
        const send = (method, params = {}) => new Promise(r => { const i2 = ++id; pend.set(i2, m => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: i2, method, params })); });
        const ev = async (exp) => (await send("Runtime.evaluate", { expression: exp, returnByValue: true }))?.result?.value;
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`无法连接 CDP :${PORT}`);
}

try {
  ctx = await connect();
  // 确保侧栏展开且处于文件视图（reload 应用 localStorage）
  await ctx.ev(`localStorage.setItem('xinfeimd-sidebar-visible','1');localStorage.setItem('xinfeimd-sidebar-view','files');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));

  // 1. 列表/树切换按钮已删除
  const styleSwitches = await ctx.ev(`document.querySelectorAll('.style-switch').length`);
  ck("列表/树切换按钮=0", styleSwitches === 0, `count=${styleSwitches}`);

  // 2. FileListPanel DOM 已不存在
  const hasListDom = await ctx.ev(`!!document.querySelector('.file-list-item, .filelist-empty')`);
  ck("FileListPanel DOM 不存在", hasListDom === false, `found=${hasListDom}`);

  // 3. 面板内大按钮已移除
  const openBtn = await ctx.ev(`!!document.querySelector('.open-btn')`);
  ck("面板内「打开文件夹」大按钮=0", openBtn === false, `found=${openBtn}`);

  // 4. 头部图标区已删除（CR-33 修订：头部零图标；CR-44 起为文件/大纲/Git 三枚文字 tab）
  const headerState = await ctx.ev(`(()=>({actions:document.querySelectorAll('.sidebar-actions').length,close:document.querySelectorAll('.sidebar-close').length,tabs:[...document.querySelectorAll('.sidebar-header .seg-tab .seg-label')].map(b=>b.textContent.trim())}))()`);
  ck("头部零图标且为文件/大纲/Git 三 tab", headerState.actions === 0 && headerState.close === 0
    && headerState.tabs.length === 3 && headerState.tabs.includes("文件") && headerState.tabs.includes("大纲") && headerState.tabs.includes("Git"),
    JSON.stringify(headerState));

  // 5. 紧凑行圆角=6px（以大纲行为准；文件视图未开文件夹时 SKIP 树行）
  const rowRadius = await ctx.ev(`(()=>{const e=document.querySelector('.outline-item');return e?getComputedStyle(e).borderRadius:null})()`);
  ck("大纲紧凑行圆角=6px", rowRadius === "6px", `radius=${rowRadius}`);

  // 6. 空状态存在且垂直居中（文件视图；CR-32 起类名为 .panel-empty，兼容旧 .file-empty）
  const empty = await ctx.ev(`(()=>{const e=document.querySelector('.panel-empty, .file-empty');if(!e)return null;const s=getComputedStyle(e);const r=e.getBoundingClientRect();const panel=e.parentElement.getBoundingClientRect();return {text:e.textContent.trim(),display:s.display,centered:Math.abs((r.top+r.height/2)-(panel.top+panel.height/2))<40}})()`);
  ck("文件空状态垂直居中", empty !== null && empty.centered === true,
    JSON.stringify(empty));

  // 截图（文件视图 + 大纲视图）
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot1 = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr31-files.png"), Buffer.from(shot1.data, "base64"));
  await ctx.ev(`[...document.querySelectorAll('.seg-tab')].find(b=>b.textContent.includes('大纲'))?.click()`);
  await new Promise(r => setTimeout(r, 600));
  const shot2 = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr31-outline.png"), Buffer.from(shot2.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-31", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr31-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-31 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
