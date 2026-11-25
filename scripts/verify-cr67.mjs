/*
 * CR-67 验证：模态「现代卡片」重做（方案 B，真实 Tauri 桌面窗口 CDP 9222）。
 *
 * 运行时证据（先跑）：
 *   1) 恢复面板：save_draft 播种草稿 → location.reload 触发启动扫描 → 面板打开；
 *   2) 几何光学居中（DOM 度量，|Δ|≤0.5px 过线，沿用 CR-64 口径）；
 *   3) 计算样式：卡片 14px 圆角 + --shadow-modal、遮罩浅 0.4 / 深 0.55、
 *      图标头部 40px/信息蓝、条目信息卡 --bg-chrome、动作按钮 32px/8px 圆角；
 *   4) 2 倍放大截图浅 / 深双主题 + 冲突对话框（含警示图标头部）浅色；
 *   5) 收尾：丢弃播种草稿，恢复现场。
 * 静态断言（后跑）：
 *   6) token 层与实现层引用正确、无裸色值、data-* / emit 未变；
 *   7) 规范 v1.8 / 3.1 方案 B 口径登记；
 *   8) 反向：门禁判据、发布总闸、S-02/S-05 状态未动。
 *
 * 前提：`pnpm tauri dev`（CDP 9222）在跑。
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
    if (r?.exceptionDetails) {
      throw new Error(`CDP eval 失败: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    }
    return r?.result?.value ?? null;
  };
  return { ws, send, ev };
}

/* ---------- 运行时证据 ---------- */
const ctx = await connect();

// 先清场：丢弃历史残留草稿，保证面板单条目状态可复现。
const preClean = await ctx.ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  return (await inv('list_drafts')).length;
})()`);
ck("清场后草稿数为 0", preClean === 0, `残留 ${preClean}`);

// 播种一条草稿（路径不存在 → draft_disk_changed 走 catch 按「已变」提示，安全）。
const seeded = await ctx.ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const meta = await inv('save_draft', { path: 'C:\\\\demo\\\\CR67演示.md', content: '# CR-67 现代卡片验证草稿\\n\\n这是一条用于模态视觉验证的草稿内容。' });
  return meta;
})()`);
ck("播种草稿成功（save_draft）", !!seeded && !!seeded.docId, JSON.stringify(seeded)?.slice(0, 80));

await ctx.ev("location.reload()");
await sleep(1500);
let panelOpen = false;
for (let i = 0; i < 20; i += 1) {
  panelOpen = await ctx.ev(`!!document.querySelector('[data-recovery-panel]')`);
  if (panelOpen) break;
  await sleep(500);
}
ck("启动扫描后恢复面板自动打开", panelOpen === true);

// 浅色几何 + 计算样式。
const light = await ctx.ev(`(()=>{
  const mask = document.querySelector('[data-recovery-mask]');
  const card = document.querySelector('[data-recovery-panel]');
  const m = mask.getBoundingClientRect();
  const c = card.getBoundingClientRect();
  const cs = getComputedStyle(card);
  const icon = card.querySelector('.recovery-icon');
  const item = card.querySelector('.recovery-item');
  const primary = card.querySelector('[data-recovery="restore"]');
  const danger = card.querySelector('[data-recovery="discard"]');
  const secondary = card.querySelector('[data-recovery="disk"]');
  const quiet = card.querySelector('[data-recovery="later"]');
  const center = (rect, l, t, r, b) => ({
    x: rect.left + l + (rect.width - l - r) / 2,
    y: rect.top + t + (rect.height - t - b) / 2
  });
  const mc = center(m, 0, 0, 0, 0);
  const padL = parseFloat(cs.paddingLeft), padR = parseFloat(cs.paddingRight);
  const padT = parseFloat(cs.paddingTop), padB = parseFloat(cs.paddingBottom);
  const cc = center(c, padL, padT, padR, padB);
  const btn = (el) => el ? { h: Math.round(el.getBoundingClientRect().height), r: getComputedStyle(el).borderRadius } : null;
  return {
    maskColor: getComputedStyle(mask).backgroundColor,
    cardRadius: cs.borderRadius,
    cardShadow: cs.boxShadow,
    deltaX: Math.abs(cc.x - mc.x), deltaY: Math.abs(cc.y - mc.y),
    cardH: Math.round(c.height),
    iconSize: icon ? Math.round(icon.getBoundingClientRect().width) : 0,
    iconBg: icon ? getComputedStyle(icon).backgroundColor : null,
    itemBg: item ? getComputedStyle(item).backgroundColor : null,
    itemRadius: item ? getComputedStyle(item).borderRadius : null,
    primary: btn(primary), danger: btn(danger), secondary: btn(secondary), quiet: btn(quiet),
    titleFont: getComputedStyle(card.querySelector('.recovery-title')).fontSize,
    padding: cs.padding
  };
})()`);

// 浅色 2x 截图。
const vp = await ctx.ev(`({w: innerWidth, h: innerHeight})`);
await ctx.send("Emulation.setDeviceMetricsOverride", {
  width: Math.round(vp.w), height: Math.round(vp.h), deviceScaleFactor: 2, mobile: false,
});
await sleep(300);
const shotLight = await ctx.send("Page.captureScreenshot", { format: "png" });

// 深色主题。
await ctx.ev(`document.documentElement.setAttribute('data-theme','dark')`);
await sleep(400);
const dark = await ctx.ev(`(() => ({
  maskColor: getComputedStyle(document.querySelector('[data-recovery-mask]')).backgroundColor,
  cardShadow: getComputedStyle(document.querySelector('[data-recovery-panel]')).boxShadow
}))()`);
const shotDark = await ctx.send("Page.captureScreenshot", { format: "png" });
await ctx.ev(`document.documentElement.setAttribute('data-theme','light')`);
await ctx.send("Emulation.clearDeviceMetricsOverride");

// 冲突对话框（复用 S-04 触发方式，仅截图不改盘断言）。
// 先关掉恢复面板（z-index 220 > 冲突 210，不关会盖住冲突弹窗）。
await ctx.ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(400);
const DIR = path.join(process.cwd(), ".tmp-cr67");
fs.mkdirSync(DIR, { recursive: true });
const TARGET = path.join(DIR, "conflict.md");
fs.writeFileSync(TARGET, "DISK-V0", "utf8");
await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(DIR.replace(/\\/g, "/"))}}))`);
await sleep(700);
await ctx.ev(`[...document.querySelectorAll('.tree-row')].find(x=>x.textContent.trim().startsWith('conflict'))?.click()`);
await sleep(800);
await ctx.ev(`document.querySelector('.ProseMirror')?.focus()`);
await ctx.send("Input.insertText", { text: "-A" });
await sleep(300);
fs.writeFileSync(TARGET, "DISK-V1-EXTERNAL", "utf8");
await sleep(150);
await ctx.ev(`(async()=>{await window.__TAURI_INTERNALS__.invoke("plugin:event|emit",{event:"menu-command",payload:"file-save"});return "ok"})()`);
await sleep(700);
const conflictShown = await ctx.ev(`!!document.querySelector('[data-conflict-dialog]')`);
ck("冲突三选一对话框可触发", conflictShown === true);

let conflict = null;
if (conflictShown) {
  await ctx.send("Emulation.setDeviceMetricsOverride", {
    width: Math.round(vp.w), height: Math.round(vp.h), deviceScaleFactor: 2, mobile: false,
  });
  await sleep(300);
  const shotConflict = await ctx.send("Page.captureScreenshot", { format: "png" });
  conflict = await ctx.ev(`(()=>{
    const card = document.querySelector('[data-conflict-dialog]');
    const cs = getComputedStyle(card);
    const icon = card.querySelector('.conflict-icon');
    const opts = [...card.querySelectorAll('[data-conflict]')].map(b=>b.dataset.conflict);
    return {
      radius: cs.borderRadius, shadow: cs.boxShadow,
      iconSize: icon ? Math.round(icon.getBoundingClientRect().width) : 0,
      iconColor: icon ? getComputedStyle(icon).color : null,
      options: opts,
      cancelH: Math.round(card.querySelector('[data-conflict="cancel"]').getBoundingClientRect().height)
    };
  })()`);
  if (shotConflict?.data) fs.writeFileSync(path.join(OUT, "ui-cr67-conflict-2x.png"), Buffer.from(shotConflict.data, "base64"));
  await ctx.send("Emulation.clearDeviceMetricsOverride");
  // 关对话框（稍后决定）。
  await ctx.ev(`document.querySelector('[data-conflict="cancel"]')?.click()`);
  await sleep(400);
}

// 收尾：丢草稿、清临时目录（丢弃后复核列表确实为空）。
const discarded = await ctx.ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  return (await inv('list_drafts')).length;
})()`);
ck("播种草稿已清理（复核为 0）", discarded === 0, `剩余 ${discarded}`);
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch { /* 非阻塞 */ }

/* ---------- 断言运行时观测 ---------- */
const SHADOW_MODAL_LIGHT = "rgba(15, 25, 38, 0.28) 0px 24px 48px 0px, rgba(15, 25, 38, 0.1) 0px 4px 10px 0px";
const SHADOW_MODAL_DARK = "rgba(0, 0, 0, 0.55) 0px 24px 48px 0px, rgba(0, 0, 0, 0.4) 0px 4px 10px 0px";
ck("光学居中 δX ≤ 0.5px", light.deltaX <= 0.5, `δX=${light.deltaX}`);
ck("光学居中 δY ≤ 0.5px", light.deltaY <= 0.5, `δY=${light.deltaY}`);
ck("浅色遮罩 = rgba(0,0,0,0.4)（CR-67 加深）", light.maskColor === "rgba(0, 0, 0, 0.4)", light.maskColor);
ck("深色遮罩 = rgba(0,0,0,0.55)（CR-67 新增覆盖）", dark.maskColor === "rgba(0, 0, 0, 0.55)", dark.maskColor);
ck("卡片圆角 = --radius-modal 14px", light.cardRadius === "14px", light.cardRadius);
ck("恢复卡片阴影 = --shadow-modal（浅色解析值）", light.cardShadow === SHADOW_MODAL_LIGHT, light.cardShadow);
ck("冲突卡片阴影 = --shadow-modal", conflict?.shadow === SHADOW_MODAL_LIGHT, String(conflict?.shadow));
ck("冲突卡片圆角 14px", conflict?.radius === "14px", String(conflict?.radius));
ck("图标头部 40px 容器 + 信息蓝底", light.iconSize === 40 && light.iconBg === "rgb(232, 238, 245)",
  `${light.iconSize}/${light.iconBg}`);
ck("冲突警示图标 40px + 警示红", conflict?.iconSize === 40 && conflict?.iconColor === "rgb(207, 34, 46)",
  `${conflict?.iconSize}/${conflict?.iconColor}`);
/* CR-70 同步：条目信息卡改为「推荐卡」同语言（--bg-selected 底 + --fg-selected 描边）。 */
ck("条目信息卡 = --bg-selected 底 + 10px 圆角（CR-70 强调卡）",
  light.itemBg === "rgb(232, 238, 245)" && light.itemRadius === "10px", `${light.itemBg}/${light.itemRadius}`);
const btn32 = (b) => b && b.h === 32 && b.r === "8px";
/* CR-69 同步：丢弃降级为文字链接（高度自适应 <32px），不再算 32px 按钮。 */
ck("主按钮/页脚按钮 32px 高 / 8px 圆角",
  btn32(light.primary) && btn32(light.secondary) && btn32(light.quiet),
  JSON.stringify([light.primary, light.secondary, light.quiet]));
ck("丢弃为弱化文字链接（高度自适应且非 32px 按钮）", !!light.danger && light.danger.h < 32, JSON.stringify(light.danger));
ck("冲突三选一入口齐全", JSON.stringify(conflict?.options) === JSON.stringify(["use-disk", "save-as", "keep-local", "cancel"]),
  JSON.stringify(conflict?.options));
ck("标题 16px、卡片 padding 24px 保持（CR-64 口径不变）",
  light.titleFont === "16px" && light.padding === "24px", `${light.titleFont}/${light.padding}`);

fs.mkdirSync(OUT, { recursive: true });
if (shotLight?.data) fs.writeFileSync(path.join(OUT, "ui-cr67-recovery-2x.png"), Buffer.from(shotLight.data, "base64"));
if (shotDark?.data) fs.writeFileSync(path.join(OUT, "ui-cr67-recovery-dark-2x.png"), Buffer.from(shotDark.data, "base64"));
const raw = {
  schema: "cr67-modal-focus-v2",
  generated_at: new Date().toISOString(),
  mode: "Tauri dev 真实桌面窗口（CDP 9222）",
  plan: "方案 B 现代卡片（人类对话选定 2026-11-25）",
  light, dark, conflict, cardHeight: light.cardH,
  screenshots: ["ui-cr67-recovery-2x.png", "ui-cr67-recovery-dark-2x.png", "ui-cr67-conflict-2x.png"],
  note: "本脚本只落原始观测与断言；光学居中按 8.2 规则 7 以 2 倍放大目测 + 几何差值双确认。",
};
fs.writeFileSync(path.join(OUT, "ui-cr67-runtime.json"), JSON.stringify(raw, null, 2));
ctx.ws.close();

/* ---------- 静态断言 ---------- */
const read = (p) => fs.readFileSync(p, "utf8");
const tokens = read("src/styles/tokens.css");
const recovery = read("src/components/RecoveryPanel.vue");
const conflictSrc = read("src/components/ConflictDialog.vue");
const prefs = read("src/components/PreferencesModal.vue");
const uiSpec = read("docs/UI设计规范.md");
const prd = read("docs/PRD.md");
const gateState = JSON.parse(read("docs/.gate-state.json"));

for (const [t, v] of [
  ["--ui-modal-btn-h", "32px"], ["--ui-modal-icon", "40px"], ["--icon-modal", "20px"],
  ["--sp-modal-item-pad", "12px"], ["--radius-modal", "14px"], ["--radius-modal-btn", "8px"],
  ["--bg-mask", "rgba(0, 0, 0, 0.4)"],
]) {
  ck(`tokens.css 定义 ${t}: ${v}`, new RegExp(`${t}:\\s*${v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*;`).test(tokens));
}
ck("tokens.css 深色 --bg-mask 0.55 / --shadow-modal", /--bg-mask:\s*rgba\(0,\s*0,\s*0,\s*0\.55\)/.test(tokens) &&
  /--shadow-modal:\s*0 24px 48px rgba\(0, 0, 0, 0\.55\)/.test(tokens));
ck("两组件引用 --radius-modal / --shadow-modal / --ui-modal-btn-h",
  recovery.includes("var(--radius-modal)") && recovery.includes("var(--shadow-modal)") && recovery.includes("var(--ui-modal-btn-h)") &&
  conflictSrc.includes("var(--radius-modal)") && conflictSrc.includes("var(--shadow-modal)") && conflictSrc.includes("var(--ui-modal-btn-h)"));
ck("两组件含图标头部（--ui-modal-icon 容器）",
  recovery.includes("var(--ui-modal-icon)") && conflictSrc.includes("var(--ui-modal-icon)"));
ck("恢复面板不再引用 --shadow-float / --shadow-menu", !recovery.includes("--shadow-float") && !recovery.includes("--shadow-menu"));
ck("偏好设置弹窗同语言（--radius-modal + --shadow-modal）",
  prefs.includes("var(--radius-modal)") && prefs.includes("var(--shadow-modal)"));
const bareColor = /#[0-9a-fA-F]{3,8}\b|rgba?\(/;
ck("两组件无裸色值（UI-K04）", !bareColor.test(recovery) && !bareColor.test(conflictSrc));
for (const hook of ["restore", "disk", "discard", "later"]) {
  ck(`恢复面板 data-recovery="${hook}" 未变`, recovery.includes(`data-recovery="${hook}"`));
}
for (const hook of ["use-disk", "save-as", "keep-local", "cancel"]) {
  ck(`冲突面板 data-conflict="${hook}" 未变`, conflictSrc.includes(`data-conflict="${hook}"`));
}
ck("业务 emit 未变", recovery.includes('(e: "restore"') && recovery.includes('(e: "later"') &&
  conflictSrc.includes('(e: "save-as"') && conflictSrc.includes('(e: "keep-local"'));
// CR-73 同步（CR-53 惯例）：设计语言旧称按禁用词表改写为「卡片风」，断言同步改词，判据不变。
ck("UI 规范 v1.8 登记方案 B", uiSpec.includes("**v1.8**") && /卡片风/.test(uiSpec) && /`--shadow-modal`/.test(uiSpec) &&
  /`--ui-modal-btn-h`/.test(uiSpec) && /`--radius-modal`/.test(uiSpec));
ck("3.1 八部件行齐备", ["遮罩", "卡片", "标题", "描述", "条目区", "动作按钮", "页脚", "居中"].every((p) => uiSpec.includes(`| ${p} |`)));
ck("PRD 登记 CR-67 方案 B", /CR-67/.test(prd) && /卡片风/.test(prd));
ck("反向：发布总闸仍 pending，未代批", gateState.release.exit === "pending" && gateState.release.approver === null,
  `exit=${gateState.release.exit}`);

/* ---------- 汇总 ---------- */
const summary = { schema: "cr67-verification-v2", pass, fail, results };
fs.writeFileSync(path.join(OUT, "ui-cr67-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n汇总: ${pass}/${pass + fail} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
