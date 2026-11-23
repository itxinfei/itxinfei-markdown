/*
 * CR-38 侧栏头部加高 + 标签去药丸样式验证（真实 Tauri 桌面窗口 CDP）
 * 口径（用户 2026-11-23 反馈「高度有点低了……样式不要搞边框样式，直接一半」）：
 *  1) 头部高度 44px（原 36px）；
 *  2) 标签轨道无药丸底色/投影，两枚 tab 各占一半宽度（|w0-w1|≤1px）；
 *  3) 选中态无 box-shadow（去「边框感」），仅柔和底色 + 加粗；
 *  4) tab 文字光学居中（垂直 |Δ|≤0.5px）。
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
  // 确保侧栏展开且处于文件视图（reload 应用 HMR 后样式与 localStorage）
  await ctx.ev(`localStorage.setItem('xinfeimd-sidebar-visible','1');localStorage.setItem('xinfeimd-sidebar-view','files');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));

  // 1. 头部加高到 44px
  const h = await ctx.ev(`(()=>{const e=document.querySelector('.sidebar-header');if(!e)return null;return {h:+e.getBoundingClientRect().height.toFixed(1),css:getComputedStyle(e).height}})()`);
  ck("头部高度=44px", h !== null && Math.abs(h.h - 44) <= 0.5, JSON.stringify(h));

  // 2. 标签轨道去药丸：容器无底色、无圆角残留
  const track = await ctx.ev(`(()=>{const e=document.querySelector('.sidebar-tabs');if(!e)return null;const s=getComputedStyle(e);return {bg:s.backgroundColor,radius:s.borderRadius,shadow:s.boxShadow}})()`);
  ck("标签容器无药丸底色", track !== null && (track.bg === "rgba(0, 0, 0, 0)" || track.bg === "transparent"), JSON.stringify(track));

  // 3. tab 等宽平铺（CR-44 起三枚各占三分之一；宽度相等，且合计铺满轨道，含 4px 间距）
  const halves = await ctx.ev(`(()=>{const t=document.querySelector('.sidebar-tabs');if(!t)return null;const tabs=[...t.querySelectorAll('.seg-tab')];const tr=t.getBoundingClientRect();const w=tabs.map(b=>+b.getBoundingClientRect().width.toFixed(1));const gap=parseFloat(getComputedStyle(t).columnGap)||0;const equal=w.every(x=>Math.abs(x-w[0])<=1);const full=Math.abs(w.reduce((a,b)=>a+b,0)+gap*(w.length-1)-tr.width)<=2;return {n:tabs.length,w,trackW:+tr.width.toFixed(1),gap,equal,full}})()`);
  ck("三枚 tab 各占三分之一且铺满轨道", halves !== null && halves.n === 3 && halves.equal && halves.full, JSON.stringify(halves));

  // 4. 选中态无投影（去边框感），仅底色+加粗
  const active = await ctx.ev(`(()=>{const e=document.querySelector('.seg-tab.active');if(!e)return null;const s=getComputedStyle(e);return {shadow:s.boxShadow,bg:s.backgroundColor,fw:s.fontWeight}})()`);
  ck("选中态无 box-shadow", active !== null && (active.shadow === "none" || active.shadow === ""), JSON.stringify(active));

  // 5. tab 文字垂直光学居中（|Δ|≤0.5px）
  const vCenter = await ctx.ev(`(()=>{const b=document.querySelector('.seg-tab');const l=b?.querySelector('.seg-label');if(!b||!l)return null;const br=b.getBoundingClientRect();const lr=l.getBoundingClientRect();return {off:+((lr.top+lr.height/2)-(br.top+br.height/2)).toFixed(2)}})()`);
  ck("tab 文字垂直光学居中（|Δ|≤0.5px）", vCenter !== null && Math.abs(vCenter.off) <= 0.5, JSON.stringify(vCenter));

  // 6. tab 自身保留柔和圆角（6px），非直角
  const radius = await ctx.ev(`getComputedStyle(document.querySelector('.seg-tab')).borderRadius`);
  ck("tab 圆角=6px（柔和）", radius === "6px", `radius=${radius}`);

  // 截图：整窗 + 头部 3 倍放大（光学目测证据）
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr38.png"), Buffer.from(shot.data, "base64"));
  const hr = await ctx.ev(`(()=>{const e=document.querySelector('.sidebar-header');const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
  const zoomShot = await ctx.send("Page.captureScreenshot", {
    format: "png",
    clip: { x: Math.max(0, hr.x - 4), y: Math.max(0, hr.y - 4), width: hr.w + 8, height: hr.h + 8, scale: 3 },
  });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr38-header-zoom.png"), Buffer.from(zoomShot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-38", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr38-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-38 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
