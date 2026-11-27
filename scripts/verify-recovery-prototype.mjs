/*
 * 恢复面板「方案 B 原型」布局验证（真实 Tauri 桌面窗口，CDP 9222）。
 *
 * 口径来源：docs/design/modal-restyle-proposal.html 方案 B「现代卡片」。
 * 覆盖：单草稿（原型布局逐项度量 + 浅/深截图）、多草稿（逐卡「用磁盘版本」生效）、
 *      静态层（data-* 钩子 / emit / 无裸值 / token 引用）。
 *
 * 前提：`pnpm tauri dev` 已在跑（窗口 url 含 1420，CDP 9222 可连）。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = path.join(process.cwd(), "docs", "benchmarks", "ui-contrast");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
let pass = 0;
let fail = 0;
function ck(name, cond, detail = "") {
  if (cond) pass += 1;
  else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
  console.log(`[${cond ? "PASS" : "FAIL"}] ${name}${detail ? `（${detail}）` : ""}`);
}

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
    if (r?.exceptionDetails) throw new Error(`CDP eval 失败: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    return r?.result?.value ?? null;
  };
  return { ws, send, ev };
}

const ctx = await connect();
const ev = ctx.ev;
/* 应用会把持久化主题重新挂到 <html>；先记下当前主题，度量「浅色」前强制置 light，收尾还原。 */
const initialTheme = (await ev(`document.documentElement.getAttribute('data-theme') || 'light'`)) || "light";
const shot = async (name) => {
  const vp = await ev(`({w: innerWidth, h: innerHeight})`);
  await ctx.send("Emulation.setDeviceMetricsOverride", {
    width: Math.round(vp.w), height: Math.round(vp.h), deviceScaleFactor: 2, mobile: false,
  });
  await sleep(300);
  const png = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.mkdirSync(OUT, { recursive: true });
  if (png?.data) fs.writeFileSync(path.join(OUT, name), Buffer.from(png.data, "base64"));
  await ctx.send("Emulation.clearDeviceMetricsOverride");
  await sleep(200);
};

/* ---------- 0. 清场 ---------- */
const preClean = await ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  return (await inv('list_drafts')).length;
})()`);
ck("清场后草稿数为 0", preClean === 0, `残留 ${preClean}`);

/* ---------- 1. 单草稿：原型布局 ---------- */
const singlePath = "C:\\demo\\CR82原型验证.md";
await ev(`(async()=>{
  await window.__TAURI_INTERNALS__.invoke('save_draft', {
    path: ${JSON.stringify(singlePath)},
    content: '# 原型布局验证草稿\\n\\n这一条用来度量恢复面板的头部、信息卡与动作排布。'
  });
  return 'ok';
})()`);
await ev("location.reload()");
await sleep(1500);
let open = false;
for (let i = 0; i < 20; i += 1) {
  open = await ev(`!!document.querySelector('[data-recovery-panel]')`);
  if (open) break;
  await sleep(500);
}
ck("启动扫描后恢复面板自动打开（单草稿）", open === true);

await ev("document.documentElement.setAttribute('data-theme','light')");
await sleep(300);

const probeSingle = await ev(`(()=>{
  const mask = document.querySelector('[data-recovery-mask]');
  const card = document.querySelector('[data-recovery-panel]');
  const cs = getComputedStyle(card);
  const m = mask.getBoundingClientRect();
  const c = card.getBoundingClientRect();
  const center = (rect, l, t, r, b) => ({
    x: rect.left + l + (rect.width - l - r) / 2,
    y: rect.top + t + (rect.height - t - b) / 2,
  });
  const padL = parseFloat(cs.paddingLeft), padR = parseFloat(cs.paddingRight);
  const padT = parseFloat(cs.paddingTop), padB = parseFloat(cs.paddingBottom);
  const mc = center(m, 0, 0, 0, 0);
  const cc = center(c, padL, padT, padR, padB);
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return {
      w: Math.round(r.width), h: Math.round(r.height),
      bg: s.backgroundColor, color: s.color, border: s.borderTopColor, borderW: s.borderTopWidth,
      radius: s.borderTopLeftRadius, fontSize: s.fontSize, fontWeight: s.fontWeight,
      flexDir: s.flexDirection, gap: s.rowGap, display: s.display,
    };
  };
  const items = [...card.querySelectorAll('.recovery-item')];
  const side = card.querySelector('.recovery-side');
  const restore = card.querySelector('[data-recovery="restore"]');
  const discard = card.querySelector('[data-recovery="discard"]');
  const footerBtns = [...card.querySelectorAll('.recovery-footer [data-recovery]')];
  const meta0 = card.querySelector('.recovery-meta');
  return {
    maskColor: getComputedStyle(mask).backgroundColor,
    card: { w: Math.round(c.width), h: Math.round(c.height), radius: cs.borderRadius, shadow: cs.boxShadow, bg: cs.backgroundColor, padding: cs.padding },
    deltaX: Math.abs(cc.x - mc.x), deltaY: Math.abs(cc.y - mc.y),
    icon: box(card.querySelector('.recovery-icon')),
    iconSvg: box(card.querySelector('.recovery-icon svg')),
    title: box(card.querySelector('.recovery-title')),
    desc: box(card.querySelector('.recovery-desc')),
    itemsCount: items.length,
    item: box(items[0]),
    name: box(card.querySelector('.recovery-name')),
    meta: box(meta0),
    side: box(side),
    restore: box(restore), discard: box(discard),
    footerBtns: footerBtns.map((b) => ({ hook: b.dataset.recovery, ...box(b) })),
    footerJustify: getComputedStyle(card.querySelector('.recovery-footer')).justifyContent,
    cardGap: getComputedStyle(card.querySelector('.recovery-side')).rowGap,
    itemWidths: items.map((it) => Math.round(it.getBoundingClientRect().width)),
  };
})()`);

ck("光学居中 δX ≤ 0.5px", probeSingle.deltaX <= 0.5, `δX=${probeSingle.deltaX}`);
ck("光学居中 δY ≤ 0.5px", probeSingle.deltaY <= 0.5, `δY=${probeSingle.deltaY}`);
ck("浅色遮罩 = rgba(0,0,0,0.4)", probeSingle.maskColor === "rgba(0, 0, 0, 0.4)", probeSingle.maskColor);
ck("卡片宽度 = --ui-modal-w-default 560px", probeSingle.card.w === 560, String(probeSingle.card.w));
ck("卡片 14px 圆角 + --shadow-modal", probeSingle.card.radius === "14px" &&
  probeSingle.card.shadow === "rgba(15, 25, 38, 0.28) 0px 24px 48px 0px, rgba(15, 25, 38, 0.1) 0px 4px 10px 0px",
  `${probeSingle.card.radius} / ${probeSingle.card.shadow}`);
ck("卡片内边距 24px（--sp-modal-pad）", probeSingle.card.padding === "24px", probeSingle.card.padding);
ck("图标容器 40px / 10px 圆角 / --bg-selected 底", probeSingle.icon?.w === 40 && probeSingle.icon?.radius === "10px" &&
  probeSingle.icon?.bg === "rgb(232, 238, 245)", `${probeSingle.icon?.w}/${probeSingle.icon?.radius}/${probeSingle.icon?.bg}`);
ck("图标 20px 信息蓝", probeSingle.iconSvg?.w === 20 && probeSingle.iconSvg?.color === "rgb(43, 107, 168)",
  `${probeSingle.iconSvg?.w}/${probeSingle.iconSvg?.color}`);
ck("标题 16px / 字重 700", probeSingle.title?.fontSize === "16px" && probeSingle.title?.fontWeight === "700",
  `${probeSingle.title?.fontSize}/${probeSingle.title?.fontWeight}`);
ck("描述 12px / --fg-secondary", probeSingle.desc?.fontSize === "12px" && probeSingle.desc?.color === "rgb(95, 95, 95)",
  `${probeSingle.desc?.fontSize}/${probeSingle.desc?.color}`);
ck("条目卡 = --bg-chrome 底 + --divider-soft 描边 + 10px 圆角",
  probeSingle.item?.bg === "rgb(250, 250, 250)" && probeSingle.item?.border === "rgb(240, 240, 240)" &&
  probeSingle.item?.radius === "10px", `${probeSingle.item?.bg}/${probeSingle.item?.border}/${probeSingle.item?.radius}`);
ck("文件名 13px / 600；元信息 12px / --fg-muted",
  probeSingle.name?.fontSize === "13px" && probeSingle.name?.fontWeight === "600" &&
  probeSingle.meta?.fontSize === "12px" && probeSingle.meta?.color === "rgb(107, 107, 107)",
  `${probeSingle.name?.fontSize}/${probeSingle.name?.fontWeight} · ${probeSingle.meta?.fontSize}/${probeSingle.meta?.color}`);
ck("动作组竖排（flex-direction: column）+ 6px 间距",
  probeSingle.side?.flexDir === "column" && probeSingle.side?.gap === "6px",
  `${probeSingle.side?.flexDir}/${probeSingle.side?.gap}`);
ck("「恢复草稿」= accent 实心底 + 白字 + 32px/8px",
  probeSingle.restore?.bg === "rgb(58, 118, 179)" && probeSingle.restore?.color === "rgb(255, 255, 255)" &&
  probeSingle.restore?.h === 32 && probeSingle.restore?.radius === "8px" && probeSingle.restore?.fontWeight === "600",
  JSON.stringify({ bg: probeSingle.restore?.bg, h: probeSingle.restore?.h }));
ck("「丢弃」= 透明底 + 警示红描边与文字 + 32px/8px",
  probeSingle.discard?.bg === "rgba(0, 0, 0, 0)" && probeSingle.discard?.border === "rgb(207, 34, 46)" &&
  probeSingle.discard?.borderW === "1px" && probeSingle.discard?.color === "rgb(207, 34, 46)" &&
  probeSingle.discard?.h === 32 && probeSingle.discard?.radius === "8px",
  JSON.stringify({ bg: probeSingle.discard?.bg, border: probeSingle.discard?.border, h: probeSingle.discard?.h }));
ck("卡上两个动作等宽（flex-column stretch）",
  probeSingle.restore?.w === probeSingle.discard?.w, `${probeSingle.restore?.w}/${probeSingle.discard?.w}`);
ck("页脚右对齐 + 「用磁盘版本」「稍后决定」两个 quiet 按钮",
  (probeSingle.footerJustify === "flex-end" || probeSingle.footerJustify === "flow-end") &&
  JSON.stringify(probeSingle.footerBtns.map((b) => b.hook)) === JSON.stringify(["disk", "later"]) &&
  probeSingle.footerBtns.every((b) => b.h === 32 && b.bg === "rgba(0, 0, 0, 0)" && b.color === "rgb(95, 95, 95)"),
  JSON.stringify(probeSingle.footerBtns.map((b) => [b.hook, b.h, b.bg])));
ck("单草稿卡内不重复出现「用磁盘版本」",
  probeSingle.itemsCount === 1 && !(await ev(`!!document.querySelector('.recovery-info [data-recovery="disk"]')`)), "");

await shot("ui-recovery-prototype-2x.png");

/* 深色主题。 */
await ev(`document.documentElement.setAttribute('data-theme','dark')`);
await sleep(400);
const probeDark = await ev(`(()=>{
  const card = document.querySelector('[data-recovery-panel]');
  const item = card.querySelector('.recovery-item');
  const restore = card.querySelector('[data-recovery="restore"]');
  const discard = card.querySelector('[data-recovery="discard"]');
  const s = (el) => el ? { bg: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color, border: getComputedStyle(el).borderTopColor } : null;
  return {
    mask: getComputedStyle(document.querySelector('[data-recovery-mask]')).backgroundColor,
    card: s(card), item: s(item), restore: s(restore), discard: s(discard),
    shadow: getComputedStyle(card).boxShadow,
  };
})()`);
ck("深色遮罩 = rgba(0,0,0,0.55)", probeDark.mask === "rgba(0, 0, 0, 0.55)", probeDark.mask);
ck("深色卡片 = --bg-menu / 条目卡 = --bg-chrome",
  probeDark.card?.bg === "rgb(58, 63, 68)" && probeDark.item?.bg === "rgb(46, 48, 51)",
  `${probeDark.card?.bg}/${probeDark.item?.bg}`);
ck("深色主按钮 = 深色 accent + 深色 on-accent 字",
  probeDark.restore?.bg === "rgb(109, 193, 231)" && probeDark.restore?.color === "rgb(26, 31, 36)",
  `${probeDark.restore?.bg}/${probeDark.restore?.color}`);
ck("深色丢弃 = 深色警示红描边", probeDark.discard?.border === "rgb(248, 81, 73)" && probeDark.discard?.color === "rgb(248, 81, 73)",
  `${probeDark.discard?.border}/${probeDark.discard?.color}`);
ck("深色卡片阴影 = 深色 --shadow-modal", probeDark.shadow === "rgba(0, 0, 0, 0.55) 0px 24px 48px 0px, rgba(0, 0, 0, 0.4) 0px 4px 10px 0px",
  probeDark.shadow);
await shot("ui-recovery-prototype-dark-2x.png");
await ev(`document.documentElement.setAttribute('data-theme','light')`);
await sleep(200);

/* ---------- 2. 多草稿：逐卡「用磁盘版本」 ---------- */
const DIR = path.join(process.cwd(), ".tmp-recovery-proto");
fs.mkdirSync(DIR, { recursive: true });
const A = path.join(DIR, "alpha-cr82.md");
const B = path.join(DIR, "beta-cr82.md");
fs.writeFileSync(A, "# 磁盘甲\n\n甲内容。", "utf8");
fs.writeFileSync(B, "# 磁盘乙\n\n乙内容。", "utf8");
const p = (x) => x.replace(/\\/g, "/");

const seeded = await ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  await inv('save_draft', { path: ${JSON.stringify(p(A))}, content: '# 草稿甲未保存\\n\\n甲。' });
  await inv('save_draft', { path: ${JSON.stringify(p(B))}, content: '# 草稿乙未保存\\n\\n乙。' });
  return (await inv('list_drafts')).length;
})()`);
ck("播种 2 条真实路径草稿", seeded === 2, String(seeded));
await ev("location.reload()");
await sleep(1600);
let open2 = false;
for (let i = 0; i < 20; i += 1) {
  open2 = await ev(`!!document.querySelector('[data-recovery-panel]')`);
  if (open2) break;
  await sleep(500);
}
ck("多草稿时恢复面板打开", open2 === true);

await ev("document.documentElement.setAttribute('data-theme','light')");
await sleep(300);

const probeMulti = await ev(`(()=>{
  const card = document.querySelector('[data-recovery-panel]');
  const items = [...card.querySelectorAll('.recovery-item')];
  const foot = card.querySelector('.recovery-footer');
  return {
    items: items.length,
    names: items.map((it) => it.querySelector('.recovery-name')?.textContent.trim()),
    perCardDisk: items.map((it) => it.querySelectorAll('.recovery-info [data-recovery="disk"]').length),
    footDisk: foot.querySelectorAll('[data-recovery="disk"]').length,
    footLater: foot.querySelectorAll('[data-recovery="later"]').length,
    sideCounts: items.map((it) => it.querySelectorAll('.recovery-side [data-recovery]').length),
  };
})()`);
ck("两张条目卡渲染", probeMulti.items === 2, JSON.stringify(probeMulti.names));
ck("多草稿：每卡元信息下方各有一个「用磁盘版本」",
  JSON.stringify(probeMulti.perCardDisk) === JSON.stringify([1, 1]), JSON.stringify(probeMulti.perCardDisk));
ck("多草稿：页脚不再出现「用磁盘版本」，只留「稍后决定」",
  probeMulti.footDisk === 0 && probeMulti.footLater === 1, `${probeMulti.footDisk}/${probeMulti.footLater}`);
ck("每卡动作组仍是「恢复草稿 + 丢弃」两个按钮",
  JSON.stringify(probeMulti.sideCounts) === JSON.stringify([2, 2]), JSON.stringify(probeMulti.sideCounts));

await shot("ui-recovery-prototype-multi-2x.png");

/* 点第二张卡的「用磁盘版本」：应只作用于 beta，alpha 仍在列表。 */
await ev(`[...document.querySelectorAll('.recovery-item')].find((it) => it.textContent.includes('beta-cr82'))?.querySelector('[data-recovery="disk"]')?.click()`);
await sleep(900);
const afterDisk = await ev(`(()=>{
  const card = document.querySelector('[data-recovery-panel]');
  return {
    panelOpen: !!card,
    left: card ? [...card.querySelectorAll('.recovery-name')].map((n) => n.textContent.trim()) : [],
    title: document.title,
    drafts: null,
  };
})()`);
const leftDrafts = await ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  return list.map((d) => d.fileName);
})()`);
ck("点第二张卡「用磁盘版本」只丢弃该卡草稿（余 alpha）",
  JSON.stringify(leftDrafts) === JSON.stringify(["alpha-cr82.md"]), JSON.stringify(leftDrafts));
ck("面板仍在（还剩 1 条），未误关", afterDisk.panelOpen === true, JSON.stringify(afterDisk.left));

/* ---------- 3. 收尾 ---------- */
const cleaned = await ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  return (await inv('list_drafts')).length;
})()`);
ck("收尾：草稿清零", cleaned === 0, String(cleaned));
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(300);
ck("收尾：面板已关闭", (await ev(`!!document.querySelector('[data-recovery-panel]')`)) === false);
await ev(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(initialTheme)})`);
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch { /* 非阻塞 */ }

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "ui-recovery-prototype.json"), JSON.stringify({
  schema: "recovery-panel-prototype-b-v1",
  generated_at: new Date().toISOString(),
  mode: "Tauri dev 真实桌面窗口（CDP 9222）",
  reference: "docs/design/modal-restyle-proposal.html · 方案 B 现代卡片",
  single: probeSingle, dark: probeDark, multi: probeMulti,
  screenshots: ["ui-recovery-prototype-2x.png", "ui-recovery-prototype-dark-2x.png", "ui-recovery-prototype-multi-2x.png"],
}, null, 2));
ctx.ws.close();

/* ---------- 4. 静态层 ---------- */
const read = (p) => fs.readFileSync(p, "utf8");
const src = read("src/components/RecoveryPanel.vue");
const uiSpec = read("docs/UI设计规范.md");

ck("data-* 四个钩子齐全", ["restore", "disk", "discard", "later"].every((h) => src.includes(`data-recovery="${h}"`)));
ck("emit 四个事件未变", ['(e: "restore"', '(e: "use-disk"', '(e: "discard"', '(e: "later"'].every((s) => src.includes(s)));
ck("逐卡 emit 自带本卡 docId", src.includes("emit('use-disk', draft.docId)") && src.includes("emit('restore', draft.docId)")
  && src.includes("emit('discard', draft.docId)"));
ck("只有单草稿走页脚 uses drafts[0]，多草稿不落首卡",
  src.includes("drafts.length === 1") && src.includes("drafts[0].docId") && src.includes("drafts.length > 1"));
const bareColor = /#[0-9a-fA-F]{3,8}\b|rgba?\(/;
ck("组件无裸色值（UI-K04）", !bareColor.test(src));
ck("组件引用模态 token（宽度 / 圆角 / 阴影 / 按钮高 / 图标）",
  ["--ui-modal-w-default", "--radius-modal", "--shadow-modal", "--ui-modal-btn-h", "--ui-modal-icon"].every((t) => src.includes(`var(${t})`)));
ck("UI 规范 3.1 已按方案 B 原型回写（bg-chrome 条目卡 + 竖排动作 + 页脚单草稿）",
  uiSpec.includes("CR-82 按方案 B 原型校准") && uiSpec.includes("`--bg-chrome` 底 + `--divider-soft` 描边") &&
  uiSpec.includes("flex-column stretch"));

console.log(`\n汇总: ${pass}/${pass + fail} PASS, ${fail} FAIL`);
fs.writeFileSync(path.join(OUT, "ui-recovery-prototype-verification.json"), JSON.stringify({ schema: "recovery-panel-prototype-b-verify", pass, fail, results }, null, 2));
process.exit(fail ? 1 : 0);
