/*
 * CR-64 模态统一布局验证（真实 Tauri 桌面窗口 CDP 9222）。
 *
 * 只记录观测事实，不改门禁、不写 verdict：
 *   1) 卡片在遮罩内的几何居中偏差（DOM 度量，|Δ|≤0.5px 为光学居中过线）；
 *   2) 四级按钮层级计算样式（底色 / 文字色 / 边框色 / 高度 / 圆角）；
 *   3) 标题与描述字号、卡片内边距；
 *   4) 2 倍 deviceScaleFactor 放大截图（≥2 倍目测裁决用）。
 *
 * 运行前提：`pnpm tauri dev`（CDP 9222）在跑，且启动时有草稿使恢复面板打开。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = path.join(process.cwd(), "docs", "benchmarks", "ui-contrast");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  let page;
  for (let i = 0; i < 120; i += 1) {
    try {
      const ts = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      page = ts.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) break;
    } catch { /* 窗口尚未就绪 */ }
    await sleep(500);
  }
  if (!page) throw new Error(`未找到 CDP page（端口 ${PORT}）`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((r) => {
    const n = ++id;
    pend.set(n, (m) => r(m.result ?? m.error));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r?.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r?.result?.value ?? null;
  };
  return { ws, send, ev };
}

const ctx = await connect();
const present = await ctx.ev(`!!document.querySelector("[data-recovery-panel]")`);
if (!present) {
  ctx.ws.close();
  throw new Error("恢复面板未打开——无法验证布局");
}

const geometry = await ctx.ev(`(()=>{
  const mask = document.querySelector('[data-recovery-mask]');
  const card = document.querySelector('[data-recovery-panel]');
  const m = mask.getBoundingClientRect();
  const c = card.getBoundingClientRect();
  const cs = getComputedStyle(card);
  const padL = parseFloat(cs.paddingLeft), padR = parseFloat(cs.paddingRight);
  const padT = parseFloat(cs.paddingTop), padB = parseFloat(cs.paddingBottom);
  const center = (rect, l, t, r, b) => ({
    x: rect.left + l + (rect.width - l - r) / 2,
    y: rect.top + t + (rect.height - t - b) / 2
  });
  const mc = center(m, 0, 0, 0, 0);
  const cc = center(c, padL, padT, padR, padB);
  return {
    viewport: { w: m.width, h: m.height },
    card: { left: c.left, top: c.top, w: c.width, h: c.height, padding: cs.padding },
    maskCenter: mc, cardContentCenter: cc,
    deltaX: Math.abs(cc.x - mc.x), deltaY: Math.abs(cc.y - mc.y),
    radius: cs.borderRadius, shadow: cs.boxShadow,
    titleFont: getComputedStyle(card.querySelector('.recovery-title')).fontSize,
    descFont: getComputedStyle(card.querySelector('.recovery-desc')).fontSize
  };
})()`);

const buttons = await ctx.ev(`(()=>{
  const pick = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    return { text: (e.innerText||'').trim().slice(0,20), bg: cs.backgroundColor,
      color: cs.color, border: cs.borderColor, height: Math.round(r.height), radius: cs.borderRadius };
  };
  return {
    primary: pick('[data-recovery="restore"]'),
    secondary: pick('[data-recovery="disk"]'),
    danger: pick('[data-recovery="discard"]'),
    quiet: pick('[data-recovery="later"]')
  };
})()`);

// 2 倍放大截图：光学居中目测与本机默认截图分开存，互不覆盖。
await ctx.send("Emulation.setDeviceMetricsOverride", {
  width: Math.round(geometry.viewport.w), height: Math.round(geometry.viewport.h),
  deviceScaleFactor: 2, mobile: false,
});
await sleep(300);
const shot = await ctx.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
await ctx.send("Emulation.clearDeviceMetricsOverride");
fs.mkdirSync(OUT, { recursive: true });
const png = path.join(OUT, "ui-cr64-recovery-2x.png");
if (shot?.data) fs.writeFileSync(png, Buffer.from(shot.data, "base64"));

const raw = {
  schema: "cr64-modal-layout-v1",
  generated_at: new Date().toISOString(),
  mode: "Tauri dev 真实桌面窗口（CDP 9222）",
  geometry, buttons,
  screenshot_2x: path.relative(process.cwd(), png),
  note: "本脚本只落原始观测；是否判光学居中过线按 UI设计规范 8.2 规则 7 以放大目测 + 几何差值双确认。",
};
ctx.ws.close();
fs.writeFileSync(path.join(OUT, "ui-cr64-modal-layout.json"), JSON.stringify(raw, null, 2));
console.log(JSON.stringify({
  deltaX: geometry.deltaX, deltaY: geometry.deltaY,
  titleFont: geometry.titleFont, padding: geometry.card.padding,
  buttons, screenshot: raw.screenshot_2x,
}, null, 2));
