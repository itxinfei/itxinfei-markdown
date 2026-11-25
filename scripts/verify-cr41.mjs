/*
 * CR-41 GitHub Alert 验证（真实 Tauri 桌面窗口 CDP + 源码静态断言）
 * 口径（T-037）：
 *  - 渲染：blockquote 首段 [!NOTE]/[!TIP]/[!IMPORTANT]/[!WARNING]/[!CAUTION]
 *    经 decoration 插件获得 md-alert + alert-<type> 类（GitHub 官方配色 token）；
 *  - 转换：段落菜单「Alert：五型」把当前段落包进 blockquote 并插 [!TYPE] 标记；
 *  - Round-Trip：源码模式 textarea 内容保留 `> [!TYPE]` 原样（纯文本语义）。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import path from "path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
const ROOT = "e:\\MyCode\\xinfeimd\\docs\\benchmarks\\tree-fixture";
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

try {
  ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));

  // 1. 加载 fixture 文件树并打开 alert-doc.md
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(ROOT)}}))`);
  await new Promise(r => setTimeout(r, 800));
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('alert-doc.md'));if(e)e.click();return !!e})()`);
  await new Promise(r => setTimeout(r, 900));

  // 2. 五型类名渲染齐全
  const classes = await ctx.ev(`(()=>{const bq=[...document.querySelectorAll('.ProseMirror blockquote')];return {total:bq.length,note:bq.filter(b=>b.classList.contains('md-alert')&&b.classList.contains('alert-note')).length,tip:bq.filter(b=>b.classList.contains('alert-tip')).length,important:bq.filter(b=>b.classList.contains('alert-important')).length,warning:bq.filter(b=>b.classList.contains('alert-warning')).length,caution:bq.filter(b=>b.classList.contains('alert-caution')).length,plain:bq.filter(b=>!b.classList.contains('md-alert')).length}})()`);
  ck("五型 Alert 类名渲染齐全（含普通引用不加类）", classes?.note === 1 && classes?.tip === 1
    && classes?.important === 1 && classes?.warning === 1 && classes?.caution === 1
    && classes?.plain === 1, JSON.stringify(classes));

  // 3. 转换：光标置于普通段落，段落菜单 Alert:Tip 包进 blockquote 并插标记
  // 先在文末插入一个普通段落
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');ed.focus();const view=window.__pmView;return true})()`);
  await ctx.ev(`(()=>{const ta=document.querySelector('.source-editor');return !!ta})()`);
  // 用粘贴路径插入纯文本段落（fallback 纯文本语义）
  await ctx.ev(`navigator.clipboard.writeText('\\n普通待转换段落\\n')`);
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');if(ed){ed.focus();return true}return false})()`);
  // 光标移到文档末尾：Ctrl+End 走前端监听
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx.send("Input.insertText", { text: "普通待转换段落" });
  await new Promise(r => setTimeout(r, 200));
  await menu("para-alert-tip");
  await new Promise(r => setTimeout(r, 400));
  const converted = await ctx.ev(`(()=>{const bq=[...document.querySelectorAll('.ProseMirror blockquote')];const tip=bq.find(b=>b.classList.contains('alert-tip'));return {found:!!tip,text:tip?.textContent.slice(0,40)}})()`);
  ck("段落菜单转换 Alert:Tip 生效", converted?.found === true && String(converted?.text || "").includes("[!TIP]"), JSON.stringify(converted));

  // 4. Round-Trip：切源码模式，textarea 内容保留 [!NOTE] 等标记
  await ctx.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await new Promise(r => setTimeout(r, 500));
  const src = await ctx.ev(`document.querySelector('.source-editor')?.value ?? ''`);
  ck("源码模式保留 > [!NOTE]（Round-Trip）", src.includes("> [!NOTE]") && src.includes("> [!TIP]") && src.includes("> [!CAUTION]"),
    `len=${src.length} sample=${src.slice(0, 60)}`);
  // 切回富文本
  await ctx.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await new Promise(r => setTimeout(r, 400));

  // 5. 源码静态断言：插件接线 + 菜单五项 + 分发
  const innerVue = fs.readFileSync("src/components/MilkdownInner.vue", "utf8");
  const libRs = fs.readFileSync("src-tauri/src/lib.rs", "utf8");
  const appVue = fs.readFileSync("src/App.vue", "utf8");
  const pluginTs = fs.readFileSync("src/plugins/githubAlert.ts", "utf8");
  ck("插件注册与五型正则", innerVue.includes("githubAlertPlugin") && /NOTE\|TIP\|IMPORTANT\|WARNING\|CAUTION/.test(pluginTs));
  ck("段落菜单含五型 Alert 项", libRs.includes("para-alert-note") && libRs.includes("para-alert-caution"));
  ck("App.vue 分发 para-alert-*", appVue.includes('id.replace("para-alert-", "")'));

  // 6. token 门禁友好：editor.css 的 Alert 样式无裸色值（走 var/color-mix）
  const editorCss = fs.readFileSync("src/styles/editor.css", "utf8");
  const alertBlock = editorCss.split("md-alert").slice(1).join("md-alert");
  ck("Alert 样式无裸色值（token+color-mix）", alertBlock.length === 0 || !/#[0-9a-fA-F]{3,8}\b/.test(alertBlock));

  // 截图
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr41.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-41", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr41-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-41 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
