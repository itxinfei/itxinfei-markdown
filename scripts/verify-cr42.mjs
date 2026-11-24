/*
 * CR-42 只读+快捷键批验证（真实 Tauri 桌面窗口 CDP + 源码静态断言）
 * 口径：
 *  - T-056 只读模式：偏好「编辑区」组只读开关 → ProseMirror contenteditable=false、
 *    输入不生效；开关切换即时生效（emit readonly-change）；重启保持（localStorage）；
 *    只读下单击链接经 open_external 打开（仅 http/https）。
 *  - T-046 快捷键：视图菜单 大纲 Ctrl+Shift+1 / 文件树 Ctrl+Shift+3（Typora 同位；
 *    Ctrl+Shift+2 Articles 面板不存在，CR-31 减法后标注不适用）；侧栏 Ctrl+Shift+L 既有。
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

async function menu(id) {
  await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:${JSON.stringify(id)}}))`);
  await new Promise(r => setTimeout(r, 250));
}
const editableState = () => ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');return ed?{ce:ed.getAttribute('contenteditable')}:null})()`);

try {
  ctx = await connect();
  // 初始：关闭只读 + 侧栏展开
  await ctx.ev(`localStorage.removeItem('xinfeimd-readonly');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2500));

  // 1. 编辑态基线
  const base = await editableState();
  ck("初始编辑态 contenteditable=true", base?.ce === "true", JSON.stringify(base));

  // 2. 打开偏好面板，「编辑区」组含只读开关
  await menu("file-preferences");
  await new Promise(r => setTimeout(r, 400));
  const dlg = await ctx.ev(`(()=>{const groups=[...document.querySelectorAll('.prefs-dialog .prefs-group')];const edit=groups.find(g=>g.querySelector('.prefs-label')?.textContent==='编辑区');const ro=edit?.querySelector('.prefs-switch[data-pref="readonly"]');return {groups:groups.length,switches:edit?edit.querySelectorAll('.prefs-switch').length:0,readOnlyOn:ro?ro.getAttribute('aria-checked')==='true':null}})()`);
  /* CR-50 增加标题编号开关，编辑区组由 2 开关变 3（合法增量，非阈值放宽）。 */
  ck("偏好「编辑区」组含只读开关（CR-50 后 3 开关）", dlg?.switches === 3, JSON.stringify(dlg));

  // 3. 点开只读开关 → 即时生效
  await ctx.ev(`(()=>{const groups=[...document.querySelectorAll('.prefs-dialog .prefs-group')];const edit=groups.find(g=>g.querySelector('.prefs-label')?.textContent==='编辑区');const sw=[...edit.querySelectorAll('.prefs-switch')].find(s=>s.textContent.includes('只读')||s.textContent.includes('已开启')||s.textContent.includes('已关闭'));const btn=sw?.querySelector('.prefs-switch-text');btn.parentElement.click();return true})()`);
  await new Promise(r => setTimeout(r, 400));
  const ro = await ctx.ev(`localStorage.getItem('xinfeimd-readonly')`);
  const roState = await editableState();
  ck("只读开关落盘并即时生效（contenteditable=false）", ro === "1" && roState?.ce === "false", `ls=${ro} state=${JSON.stringify(roState)}`);

  // 4. 关闭偏好面板，只读下输入不生效
  await ctx.ev(`document.activeElement instanceof HTMLElement && document.activeElement.blur();window.dispatchEvent(new CustomEvent('menu-command',{detail:'__none__'}))`);
  await ctx.ev(`document.querySelector('.prefs-mask')?.dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  await new Promise(r => setTimeout(r, 300));
  const before = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent`);
  await ctx.send("Input.insertText", { text: "不应被输入" });
  await new Promise(r => setTimeout(r, 300));
  const after = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent`);
  ck("只读下输入不生效", before === after, `before=${String(before).slice(0,30)} after=${String(after).slice(0,30)}`);

  // 5. 重启保持：reload 后仍只读
  await ctx.ev(`location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2500));
  const persist = await editableState();
  ck("重启保持只读", persist?.ce === "false", JSON.stringify(persist));

  // 6. 恢复编辑态
  await menu("file-preferences");
  await new Promise(r => setTimeout(r, 400));
  await ctx.ev(`(()=>{const groups=[...document.querySelectorAll('.prefs-dialog .prefs-group')];const edit=groups.find(g=>g.querySelector('.prefs-label')?.textContent==='编辑区');const sw=[...edit.querySelectorAll('.prefs-switch')].find(s=>s.textContent.includes('只读')||s.textContent.includes('已开启')||s.textContent.includes('已关闭'));sw.querySelector('.prefs-switch-text').parentElement.click();return true})()`);
  await new Promise(r => setTimeout(r, 400));
  const restored = await editableState();
  const lsCleared = await ctx.ev(`localStorage.getItem('xinfeimd-readonly')`);
  ck("关闭只读恢复编辑态", lsCleared === null && restored?.ce === "true", `ls=${lsCleared} state=${JSON.stringify(restored)}`);
  await ctx.ev(`document.querySelector('.prefs-mask')?.dispatchEvent(new MouseEvent('click',{bubbles:true}))`);

  // 7. 源码静态断言：open_external 命令 + 链接委托 + 快捷键/菜单
  const libRs = fs.readFileSync("src-tauri/src/lib.rs", "utf8");
  const innerVue = fs.readFileSync("src/components/MilkdownInner.vue", "utf8");
  const appVue = fs.readFileSync("src/App.vue", "utf8");
  const modalVue = fs.readFileSync("src/components/PreferencesModal.vue", "utf8");
  ck("open_external 命令注册且仅 http/https", libRs.includes("fn open_external") && libRs.includes("open_external,") && libRs.includes('starts_with("http://")'));
  ck("只读下链接委托 open_external", innerVue.includes('invoke("open_external"') && innerVue.includes("view.editable"));
  ck("editable prop 链贯通（App→Editor→Inner）", appVue.includes(':editable="editable"') && innerVue.includes("props.editable === false") && modalVue.includes("readonly-change"));
  ck("视图菜单大纲 Ctrl+Shift+1 / 文件树 Ctrl+Shift+3", libRs.includes('view-outline", "大纲(&O)", true, Some("CmdOrCtrl+Shift+1")') && libRs.includes('view-files", "文件树(&T)", true, Some("CmdOrCtrl+Shift+3")'));

  // 截图
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr42.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-42", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr42-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-42 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
