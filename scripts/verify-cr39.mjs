/*
 * CR-39 删除阴影晕染特效验证（真实 Tauri 桌面窗口 CDP + 源码静态断言）
 * 口径（用户 2026-11-23 反馈「模糊特效删除掉」，选定「阴影晕染→细分界线」）：
 *  - 标题栏下 / 状态栏上 / 侧栏右缘 / 侧栏底栏上：box-shadow 全部为 none，
 *    改为 1px solid var(--divider-soft) 细分界线；
 *  - tokens.css 浅色/深色两组 --shadow-divider-* token 删除，无残留引用；
 *  - 深色主题下细线颜色自适应（#3a4046）。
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
  // 浅色主题 + 侧栏展开（reload 应用 HMR 后样式）
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));

  const noShadow = (s) => s === "none" || s === "" || s === undefined;
  const probe = `(()=>{const p=(sel)=>{const e=document.querySelector(sel);if(!e)return null;const s=getComputedStyle(e);return {bw:s.borderBottomWidth,bt:s.borderTopWidth,br:s.borderRightWidth,bc:s.borderBottomColor,tc:s.borderTopColor,rc:s.borderRightColor,sh:s.boxShadow}};return {title:p('.title-bar'),status:p('.status-bar'),sidebar:p('.sidebar'),footer:p('.sidebar-footer')}})()`;
  const g = await ctx.ev(probe);

  // 1. 标题栏下边界：1px 细线 + 无阴影
  ck("标题栏下边界 1px 细线且无阴影", g?.title && g.title.bw === "1px" && noShadow(g.title.sh), JSON.stringify(g?.title));

  // 2. 状态栏上边界
  ck("状态栏上边界 1px 细线且无阴影", g?.status && g.status.bt === "1px" && noShadow(g.status.sh), JSON.stringify(g?.status));

  // 3. 侧栏右缘
  ck("侧栏右缘 1px 细线且无阴影", g?.sidebar && g.sidebar.br === "1px" && noShadow(g.sidebar.sh), JSON.stringify(g?.sidebar));

  // 4. 侧栏底栏上边界
  ck("侧栏底栏上边界 1px 细线且无阴影", g?.footer && g.footer.bt === "1px" && noShadow(g.footer.sh), JSON.stringify(g?.footer));

  // 5. 细线颜色=divider-soft 浅色值 #f0f0f0
  const softLight = await ctx.ev(`getComputedStyle(document.documentElement).getPropertyValue('--divider-soft').trim()`);
  ck("divider-soft 浅色=#f0f0f0", softLight === "#f0f0f0", `value=${softLight}`);

  // 6. 深色主题抽查：切 dark 后细线自适应且无阴影
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','dark');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));
  const dark = await ctx.ev(probe);
  const softDark = await ctx.ev(`getComputedStyle(document.documentElement).getPropertyValue('--divider-soft').trim()`);
  ck("深色主题细线仍 1px 且无阴影", dark?.title && dark.title.bw === "1px" && noShadow(dark.title.sh)
    && dark?.sidebar && dark.sidebar.br === "1px" && noShadow(dark.sidebar.sh)
    && softDark === "#3a4046", `soft=${softDark}`);

  // 回浅色
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 1500));

  // 7. 源码静态断言：shadow-divider token 与引用全部清除
  const tokens = fs.readFileSync("src/styles/tokens.css", "utf8");
  const files = ["src/components/TitleBar.vue", "src/components/StatusBar.vue", "src/components/Sidebar.vue"];
  const refs = files.map(f => [f, fs.readFileSync(f, "utf8").includes("shadow-divider")]);
  ck("tokens.css 无 shadow-divider 残留", !tokens.includes("shadow-divider"));
  ck("组件无 shadow-divider 引用", refs.every(([, has]) => !has), JSON.stringify(Object.fromEntries(refs)));

  // 截图（浅色、整窗）
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr39.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-39", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr39-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-39 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
