/*
 * CR-36 偏好设置中心验证（真实 Tauri 桌面窗口 CDP）
 * 口径：文件菜单/底栏入口打开模态；主题/自动保存/Ctrl+滚轮/默认视图四组
 *       偏好真实落 localStorage 并生效；Escape 关闭。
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
  for (let i = 0; i < 120; i++) {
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
  await ctx.ev(`localStorage.removeItem('xinfeimd-autosave');localStorage.removeItem('xinfeimd-ctrl-wheel-zoom');localStorage.setItem('xinfeimd-theme','light');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));

  // 1. 底栏「设置」入口打开模态
  await ctx.ev(`[...document.querySelectorAll('.footer-entry')].find(b=>b.title.includes('偏好设置'))?.click()`);
  await new Promise(r => setTimeout(r, 400));
  const dlg = await ctx.ev(`(()=>{const d=document.querySelector('.prefs-dialog');if(!d)return null;const r=d.getBoundingClientRect();return {visible:r.width>0&&r.height>0,centered:Math.abs((r.left+r.width/2)-innerWidth/2)<10&&Math.abs((r.top+r.height/2)-innerHeight/2)<10,groups:document.querySelectorAll('.prefs-group').length,labels:[...document.querySelectorAll('.prefs-group .prefs-label')].map(e=>e.textContent.trim())}})()`);
  ck("偏好模态打开且光学居中", dlg !== null && dlg.visible && dlg.centered, JSON.stringify(dlg));
  /* 原断言写死 groups===5，CR-50/51/52/53 逐次增组后已失效（HEAD 记录 groups=9 FAIL）。
     改为：CR-36 基线五组必须存在 + 分组标题无重复；组数随 CR 增长属合法增量。 */
  const baseGroups = ["主题", "自动保存", "编辑区", "侧栏默认视图", "默认导出目录"];
  ck("五组基线偏好齐全且分组无重复",
    dlg !== null && baseGroups.every((l) => dlg.labels.includes(l)) &&
      new Set(dlg.labels).size === dlg.labels.length,
    `groups=${dlg?.groups} 缺=${JSON.stringify(baseGroups.filter((l) => !dlg?.labels?.includes(l)))}`);

  // 2. 主题切换真实生效
  await ctx.ev(`[...document.querySelectorAll('.prefs-option')].find(b=>b.textContent.trim()==='深色')?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const dark = await ctx.ev(`document.documentElement.getAttribute('data-theme')`);
  await ctx.ev(`[...document.querySelectorAll('.prefs-option')].find(b=>b.textContent.trim()==='浅色')?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const light = await ctx.ev(`document.documentElement.getAttribute('data-theme')`);
  ck("主题切换生效（深→浅）", dark === "dark" && light === "light", `dark=${dark} light=${light}`);

  // 3. 自动保存开关落盘
  await ctx.ev(`document.querySelector('.prefs-switch[data-pref="autosave"]')?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const autosaveOff = await ctx.ev(`localStorage.getItem('xinfeimd-autosave')`);
  /* CR-56：开关文案去掉「已开启/已关闭」动态后缀（状态由旋钮表达），
     改按稳定属性 data-pref 定位，不再靠文案匹配。 */
  await ctx.ev(`document.querySelector('.prefs-switch[data-pref="autosave"]')?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const autosaveOn = await ctx.ev(`localStorage.getItem('xinfeimd-autosave')`);
  ck("自动保存开关联动 localStorage", autosaveOff === "0" && autosaveOn === null,
    `off=${autosaveOff} on=${autosaveOn}`);

  // 4. Ctrl+滚轮开关落盘
  await ctx.ev(`[...document.querySelectorAll('.prefs-switch')].find(b=>b.textContent.includes('滚轮'))?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const wheelOff = await ctx.ev(`localStorage.getItem('xinfeimd-ctrl-wheel-zoom')`);
  await ctx.ev(`[...document.querySelectorAll('.prefs-switch')].find(b=>b.textContent.includes('滚轮'))?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const wheelOn = await ctx.ev(`localStorage.getItem('xinfeimd-ctrl-wheel-zoom')`);
  ck("Ctrl+滚轮开关联动 localStorage", wheelOff === "0" && wheelOn === null,
    `off=${wheelOff} on=${wheelOn}`);

  // 5. 默认视图写入（不改变当前会话可见状态）
  const visibleBefore = await ctx.ev(`localStorage.getItem('xinfeimd-sidebar-visible')`);
  await ctx.ev(`[...document.querySelectorAll('.prefs-option')].find(b=>b.textContent.trim()==='文件')?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const view = await ctx.ev(`localStorage.getItem('xinfeimd-sidebar-view')`);
  const visibleAfter = await ctx.ev(`localStorage.getItem('xinfeimd-sidebar-visible')`);
  ck("默认视图写入且不弹侧栏", view === "files" && visibleBefore === visibleAfter,
    `view=${view} visibleBefore=${visibleBefore} visibleAfter=${visibleAfter}`);

  // 6. Escape 关闭
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", windowsVirtualKeyCode: 27 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", windowsVirtualKeyCode: 27 });
  await new Promise(r => setTimeout(r, 300));
  const closed = await ctx.ev(`!!document.querySelector('.prefs-dialog')`);
  ck("Escape 关闭模态", closed === false, `stillOpen=${closed}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  // 补一张打开状态截图
  await ctx.ev(`[...document.querySelectorAll('.footer-entry')].find(b=>b.title.includes('偏好设置'))?.click()`);
  await new Promise(r => setTimeout(r, 400));
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr36.png"), Buffer.from(shot.data, "base64"));
  await ctx.ev(`[...document.querySelectorAll('.prefs-close')][0]?.click()`);
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-36", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr36-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-36 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
