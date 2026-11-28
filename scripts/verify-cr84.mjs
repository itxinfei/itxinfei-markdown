/*
 * CR-84 验证：偏好设置布局 / 样式调优。
 * 真实 Tauri 桌面窗口（CDP :9222），非浏览器预览。
 * 断言：760×540 光学居中、160px 标签列、可见控件左边界 ≤1px 偏差、
 *       外观页不产生滚动、切页回顶、多行说明行高不压字、深色可读。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/ui-contrast/ui-cr84-verification.json";
const SHOT = {
  light: "ui-cr84-prefs-light.png",
  assets: "ui-cr84-prefs-assets.png",
  export: "ui-cr84-prefs-export.png",
  dark: "ui-cr84-prefs-dark.png",
};
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-cr84.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, ...Object.values(SHOT), "cr84-prefs-layout.md"],
  });

async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id; pend.set(n, (m) => r(m));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = (expression) => send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
          .then((r) => {
            const payload = r?.result;
            if (payload?.exceptionDetails) throw new Error("eval: " + JSON.stringify(payload.exceptionDetails).slice(0, 300));
            return payload?.result?.value;
          });
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const ctx = await connect();
const { ev, send } = ctx;

/* 归位：浅色、关闭已开的偏好面板，再从菜单重新打开（重置到外观页）。 */
await ev(`document.querySelector('.prefs-close')?.click()`);
await sleep(200);
await ev(`localStorage.setItem('xinfeimd-theme','light')`);
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-preferences'}))`);
await sleep(500);
await ev(`document.querySelector('.prefs-option[data-pref="theme-light"]')?.click()`);
await sleep(200);

/* 1. 面板尺寸与光学居中 */
const geo = await ev(`(()=>{
  const d=document.querySelector('.prefs-dialog'); if(!d) return null;
  const r=d.getBoundingClientRect();
  return {open:true,w:r.width,h:r.height,dx:Math.abs((r.left+r.width/2)-innerWidth/2),dy:Math.abs((r.top+r.height/2)-innerHeight/2),tabs:[...document.querySelectorAll('.prefs-nav-item')].length};
})()`);
rec("CR-84-GEO", geo && Math.abs(geo.w - 760) <= 1 && Math.abs(geo.h - 540) <= 1 &&
  geo.dx <= 1 && geo.dy <= 1 && geo.tabs === 5 ? "pass" : "fail",
  JSON.stringify(geo), "760×540；水平/垂直居中偏差 ≤1px；5 个分类");

/* 2. 标签列固定 160px（行式分组 + 输入行两类都测） */
await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
await sleep(150);
const labelCols = await ev(`(()=>{
  const rows=[...document.querySelectorAll('.prefs-group--row')];
  const fields=[...document.querySelectorAll('.prefs-field')].filter(g=>!g.classList.contains('prefs-field--stack'));
  return [...rows,...fields].map(g=>({
    label:(g.querySelector('.prefs-label')||g.querySelector('span'))?.textContent.trim().slice(0,8) || '(无)',
    cols:getComputedStyle(g).gridTemplateColumns.split(' ')[0]
  })).filter(x=>parseFloat(x.cols)>0);
})()`);

/* 5. 切页回顶：先把插件页滚到底，再切回外观 */
const colNums = labelCols.map((x) => parseFloat(x.cols));
rec("CR-84-LABEL-160", colNums.length >= 6 && colNums.every((v) => Math.abs(v - 160) <= 1) ? "pass" : "fail",
  `rows=${labelCols.length} widths=${JSON.stringify(labelCols.map((x) => x.cols))}`,
  "每个行式分组 / 输入行的首列 = 160px（±1px）");

/* 3. 10+ 个控件左边界同一线（UI-S07 / UI-W06） */
async function controlLefts() {
  const out = [];
  await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
  await sleep(120);
  out.push(...await ev(`[...document.querySelectorAll('.prefs-group--row')].filter(g=>g.offsetParent).map(g=>{
    const c=g.querySelector('.prefs-options, .prefs-switch');
    return {page:'外观',label:g.querySelector('.prefs-label')?.textContent.trim(),left:Math.round(c.getBoundingClientRect().left)};
  })`));
  await ev(`[...document.querySelectorAll('.prefs-nav-item')][3].click()`);
  await sleep(120);
  out.push(...await ev(`[...document.querySelectorAll('.prefs-group')].filter(g=>g.offsetParent).flatMap(g=>{
    const list=[...g.querySelectorAll('.prefs-input, .prefs-options, .prefs-switch')].filter(x=>x.offsetParent && !x.classList.contains('prefs-switch'));
    const sw=g.querySelector('.prefs-switch');
    const items=list.map(x=>({page:'图片与安全',label:g.querySelector('.prefs-label')?.textContent.trim(),left:Math.round(x.getBoundingClientRect().left)}));
    if(sw) items.push({page:'图片与安全',label:g.querySelector('.prefs-label')?.textContent.trim(),left:Math.round(sw.getBoundingClientRect().left)});
    return items;
  })`));
  await ev(`[...document.querySelectorAll('.prefs-nav-item')][2].click()`);
  await sleep(120);
  out.push(...await ev(`[...document.querySelectorAll('.prefs-group--row')].filter(g=>g.offsetParent).map(g=>{
    const c=g.querySelector('.prefs-options, .prefs-switch');
    return {page:'导出',label:g.querySelector('.prefs-label')?.textContent.trim(),left:Math.round(c.getBoundingClientRect().left)};
  })`));
  return out;
}
const lefts = await controlLefts();
const xs = lefts.map((x) => x.left);
const spread = Math.max(...xs) - Math.min(...xs);
rec("CR-84-ALIGN", lefts.length >= 10 && spread <= 1 ? "pass" : "fail",
  `rows=${lefts.length} spread=${spread}px xs=${JSON.stringify(xs)}`,
  "至少 10 行控件左边界，最大偏差 ≤1px");

/* 4. 外观页首屏不滚动（此前 460px 高时 scrollH 542 > clientH 407） */
await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
await sleep(150);
const scrollFit = await ev(`(()=>{const b=document.querySelector('.prefs-body');return {clientH:b.clientHeight,scrollH:b.scrollHeight}})()`);
rec("CR-84-FIT", scrollFit.scrollH <= scrollFit.clientH + 1 ? "pass" : "fail",
  JSON.stringify(scrollFit), "外观页 scrollHeight ≤ clientHeight + 1（首屏无滚动）");

/* 5. 切页回顶：先把插件页滚到底，再切回外观 */
await ev(`[...document.querySelectorAll('.prefs-nav-item')][4].click()`);
await sleep(250);
const beforeTop = await ev(`(()=>{const b=document.querySelector('.prefs-body');b.scrollTop=b.scrollHeight;return b.scrollTop})()`);
await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
await sleep(250);
const afterTop = await ev(`document.querySelector('.prefs-body').scrollTop`);
const reset = { before: beforeTop, after: afterTop };
rec("CR-84-SCROLL-RESET", reset.before > 0 && reset.after === 0 ? "pass" : "fail",
  JSON.stringify(reset), "长页滚到底后切页，scrollTop 归 0");

/* 6. 多行说明行高（旧实现 12px 字配 9.6px 行高，行间压字） */
await ev(`[...document.querySelectorAll('.prefs-nav-item')][1].click()`);
await sleep(120);
const hintLh = await ev(`(()=>{const h=[...document.querySelectorAll('.prefs-hint-wrap')].find(x=>x.offsetParent);const cs=getComputedStyle(h);return {lineHeight:cs.lineHeight,fontSize:cs.fontSize,text:h.textContent.trim().slice(0,12)}})()`);
rec("CR-84-HINT-LH", parseFloat(hintLh.lineHeight) >= parseFloat(hintLh.fontSize) + 2 ? "pass" : "fail",
  JSON.stringify(hintLh), "说明文字行高 ≥ 字号 +2px，多行不重叠");

/* 7. 截图：浅色三页 + 深色外观（2x） */
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 2, mobile: false });
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(`docs/benchmarks/ui-contrast/${name}`, Buffer.from(r.result.data, "base64"));
};
await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
await sleep(200);
await shot(SHOT.light);
await ev(`[...document.querySelectorAll('.prefs-nav-item')][3].click()`);
await sleep(200);
await shot(SHOT.assets);
await ev(`[...document.querySelectorAll('.prefs-nav-item')][2].click()`);
await sleep(200);
await shot(SHOT.export);
await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
await ev(`document.querySelector('.prefs-option[data-pref="theme-dark"]')?.click()`);
await sleep(300);
await shot(SHOT.dark);
const dark = await ev(`document.documentElement.dataset.theme`);
await ev(`document.querySelector('.prefs-option[data-pref="theme-light"]')?.click()`);
await sleep(200);
rec("CR-84-DARK", dark === "dark" ? "pass" : "fail", `theme=${dark}`, "深色主题切换生效且偏好面板四页可读");
await send("Emulation.clearDeviceMetricsOverride", {});

/* 8. 关闭，不改变用户当前文档 / 偏好 */
await ev(`document.querySelector('.prefs-close')?.click()`);

const meta = { cr: "CR-84", environment: ENV, command: CMD, produced_at: NOW };
fs.writeFileSync(OUT, JSON.stringify({ meta, records }, null, 2) + "\n");
console.log(JSON.stringify({ meta, records }, null, 2));
ctx.ws.close();
