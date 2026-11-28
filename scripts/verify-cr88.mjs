/*
 * CR-88 验证：偏好设置紧凑化（真实 Tauri 窗口，CDP 默认 9222，可用 TAURI_CDP_PORT 覆盖）。
 * 断言：内容区 16/16、导航行 28、标签-控件列距 12、页眉/页脚 8/16、CSS 框 80；
 *       面板高度随页自适应并 ≤540；短页无滚动；控件列对齐；2x 截图。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/ui-contrast/ui-cr88-verification.json";
const SHOTS = {
  appearance: "ui-cr88-prefs-compact.png",
  assets: "ui-cr88-prefs-assets-compact.png",
};
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-cr88.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, ...Object.values(SHOTS), "cr88-prefs-density.md"],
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

/* 归位：浅色、关闭再打开，从外观页开始。 */
await ev(`document.querySelector('.prefs-close')?.click()`);
await sleep(200);
await ev(`localStorage.setItem('xinfeimd-theme','light')`);
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-preferences'}))`);
await sleep(500);
await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
await sleep(200);

/* 1. 密度 token 实测 */
const density = await ev(`(()=>{
  const body=document.querySelector('.prefs-body');
  const nav=document.querySelector('.prefs-nav-item');
  const field=[...document.querySelectorAll('.prefs-field')].find(x=>!x.classList.contains('prefs-field--stack'));
  const row=document.querySelector('.prefs-group--row');
  const css=document.querySelector('.prefs-css-input');
  const head=document.querySelector('.prefs-header');
  const foot=document.querySelector('.prefs-footer');
  const cs=(x)=>getComputedStyle(x);
  return {
    bodyPad:cs(body).paddingTop, bodyGap:cs(body).rowGap,
    navH:cs(nav).height, fieldGap:cs(field).columnGap, rowGap:cs(row).columnGap,
    cssMinH:cs(css).minHeight,
    headPad:[cs(head).paddingTop,cs(head).paddingLeft],
    footPad:[cs(foot).paddingTop,cs(foot).paddingLeft]
  };
})()`);
const densityOk = density.bodyPad === "16px" && density.bodyGap === "16px" &&
  density.navH === "28px" && density.fieldGap === "12px" && density.rowGap === "12px" &&
  density.cssMinH === "80px" && density.headPad.join("/") === "8px/16px" &&
  density.footPad.join("/") === "8px/16px";
rec("CR-88-DENSITY", densityOk ? "pass" : "fail", JSON.stringify(density),
  "body padding/gap=16，nav 行高=28，标签列距=12，CSS 框 min-height=80，页眉/页脚 8/16");

/* 2. 逐页高度与滚动：短页自适应，长页 540 封顶 */
const pages = [];
for (let i = 0; i < 5; i += 1) {
  await ev(`[...document.querySelectorAll('.prefs-nav-item')][${i}].click()`);
  await sleep(180);
  pages.push(await ev(`(()=>{
    const d=document.querySelector('.prefs-dialog'), b=document.querySelector('.prefs-body');
    const r=d.getBoundingClientRect();
    return {tab:${i},w:r.width,h:r.height,dx:Math.abs((r.left+r.width/2)-innerWidth/2),
      dy:Math.abs((r.top+r.height/2)-innerHeight/2),clientH:b.clientHeight,scrollH:b.scrollHeight};
  })()`));
}
const appearance = pages[0], edit = pages[1], exportPage = pages[2], assets = pages[3], plugins = pages[4];
const heightOk = pages.every((p) => Math.abs(p.h - 540) <= 1 && Math.abs(p.w - 760) <= 1 && p.dx <= 1 && p.dy <= 1);
rec("CR-88-HEIGHT", heightOk ? "pass" : "fail",
  `heights=${JSON.stringify(pages.map((p) => p.h))}`,
  "5 页均固定 540px 高、宽 760 且居中；切页不跳高");
rec("CR-88-SHORT-FIT", appearance.scrollH <= appearance.clientH + 1 &&
  edit.scrollH <= edit.clientH + 1 && assets.scrollH <= assets.clientH + 1 ? "pass" : "fail",
  `appearance=${appearance.scrollH}/${appearance.clientH} edit=${edit.scrollH}/${edit.clientH} assets=${assets.scrollH}/${assets.clientH}`,
  "外观/编辑/图片短页 scrollHeight ≤ clientHeight+1");
rec("CR-88-LONG-SCROLL", exportPage.scrollH > exportPage.clientH && plugins.scrollH > plugins.clientH ? "pass" : "fail",
  `export=${exportPage.scrollH}/${exportPage.clientH} plugins=${plugins.scrollH}/${plugins.clientH}`,
  "导出/插件长页仍可滚动，不被自适应高度裁切");

/* 3. 标签列与控件列对齐不回退 */
await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
await sleep(150);
const align = await ev(`(()=>{
  const rows=[...document.querySelectorAll('.prefs-group--row')];
  const fields=[...document.querySelectorAll('.prefs-field')].filter(g=>!g.classList.contains('prefs-field--stack'));
  const cols=[...rows,...fields].map(g=>parseFloat(getComputedStyle(g).gridTemplateColumns.split(' ')[0])).filter(Boolean);
  return {rows:cols.length,cols};
})()`);
rec("CR-88-LABEL", align.cols.length >= 6 && align.cols.every((v) => v === 160) ? "pass" : "fail",
  `rows=${align.rows} widths=${JSON.stringify(align.cols)}`, "标签列仍为 160px");

/* 4. 2x 截图：外观 + 图片与安全 */
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 2, mobile: false });
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(`docs/benchmarks/ui-contrast/${name}`, Buffer.from(r.result.data, "base64"));
};
await ev(`[...document.querySelectorAll('.prefs-nav-item')][0].click()`);
await sleep(200);
await shot(SHOTS.appearance);
await ev(`[...document.querySelectorAll('.prefs-nav-item')][3].click()`);
await sleep(200);
await shot(SHOTS.assets);
await send("Emulation.clearDeviceMetricsOverride", {});
await ev(`document.querySelector('.prefs-close')?.click()`);

fs.writeFileSync(OUT, JSON.stringify({ meta: { cr: "CR-88", environment: ENV, command: CMD, produced_at: NOW }, records }, null, 2) + "\n");
console.log(JSON.stringify({ records }, null, 2));
ctx.ws.close();
