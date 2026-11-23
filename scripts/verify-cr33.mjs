/*
 * CR-33 侧栏头部去冗余验证（真实 Tauri 桌面窗口 CDP + 源码静态断言）
 * 口径：头部图标区=0（无 .sidebar-actions/.sidebar-close）、头部只剩
 *       文件/大纲两枚文字 tab；文件空状态文字 CTA 存在；
 *       「文件→打开文件夹」菜单项与事件链路在源码中就位；
 *       后端死代码 open_folder_list 已删除。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 * 注意：不实际派发 xinfeimd:folder-open（会弹出原生目录对话框阻塞验证），
 *       菜单项与事件链路以源码静态断言覆盖。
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

  // 1. 头部图标区整体删除
  const actions = await ctx.ev(`document.querySelectorAll('.sidebar-actions').length`);
  ck("头部 .sidebar-actions 区=0", actions === 0, `count=${actions}`);

  // 2. 关闭叉按钮已删除
  const closeBtns = await ctx.ev(`document.querySelectorAll('.sidebar-close').length`);
  ck("头部关闭叉按钮=0", closeBtns === 0, `count=${closeBtns}`);

  // 3. 头部只剩文字 tab（CR-44 起为「文件/大纲/Git」三枚），且无 svg 图标按钮
  const header = await ctx.ev(`(()=>{const tabs=[...document.querySelectorAll('.sidebar-header .seg-tab .seg-label')].map(b=>b.textContent.trim());const iconBtns=[...document.querySelectorAll('.sidebar-header button')].filter(b=>b.querySelector('svg')).length;return {tabs,iconBtns}})()`);
  ck("头部为文件/大纲/Git 三 tab 且无图标按钮", header.tabs.length === 3
    && header.tabs.includes("文件") && header.tabs.includes("大纲") && header.tabs.includes("Git") && header.iconBtns === 0,
    JSON.stringify(header));

  // 3.5 标签轨道在头部水平光学居中（DOM 几何差值 |Δ|≤1px，用户 2026-11-23 硬性要求）
  const centering = await ctx.ev(`(()=>{const h=document.querySelector('.sidebar-header');const t=document.querySelector('.sidebar-tabs');if(!h||!t)return null;const hr=h.getBoundingClientRect();const tr=t.getBoundingClientRect();return {off:+((tr.left+tr.width/2)-(hr.left+hr.width/2)).toFixed(2)}})()`);
  ck("文件/大纲标签头部水平居中（|Δ|≤1px）", centering !== null && Math.abs(centering.off) <= 1,
    JSON.stringify(centering));

  // 4. 文件视图空状态文字 CTA 保留（打开文件夹唯一面板内入口）
  const cta = await ctx.ev(`(()=>{const e=document.querySelector('.panel-empty-action');return e?{text:e.textContent.trim(),visible:!!(e.offsetWidth||e.offsetHeight)}:null})()`);
  ck("文件空状态文字 CTA 存在", cta !== null && cta.text.includes("打开文件夹") && cta.visible === true,
    JSON.stringify(cta));

  // 5. 源码静态断言：菜单项与事件链路就位（不派发事件以免弹原生对话框）
  const libRs = fs.readFileSync("src-tauri/src/lib.rs", "utf8");
  const appVue = fs.readFileSync("src/App.vue", "utf8");
  const panelVue = fs.readFileSync("src/components/FileTreePanel.vue", "utf8");
  const sideVue = fs.readFileSync("src/components/Sidebar.vue", "utf8");
  ck("lib.rs 含 file-open-folder 菜单项（Ctrl+Shift+O）",
    libRs.includes('"file-open-folder"') && libRs.includes("打开文件夹") && libRs.includes("CmdOrCtrl+Shift+O"));
  ck("App.vue 转发 xinfeimd:folder-open 事件",
    appVue.includes('case "file-open-folder"') && appVue.includes("xinfeimd:folder-open"));
  ck("FileTreePanel 监听 folder-open 且已移除 defineExpose",
    panelVue.includes('addEventListener("xinfeimd:folder-open"') && !panelVue.includes("defineExpose"));
  ck("Sidebar 无 treePanel/openFolder 残留", !sideVue.includes("treePanel") && !sideVue.includes("openFolder"));

  // 6. 源码静态断言：后端死代码 open_folder_list 已删除
  ck("lib.rs 不再含 open_folder_list", !libRs.includes("open_folder_list"));

  // 截图（文件视图空状态）
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr33.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-33", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr33-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-33 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
