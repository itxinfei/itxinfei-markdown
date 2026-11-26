/*
 * CR-69 验证：弹窗按钮「唯一视觉重点」分级（真实 Tauri 桌面窗口 CDP 9222）。
 *
 * 背景：用户反馈「弹窗的按钮过多，没有重点，用户无法知道用哪一个」。
 * 修复口径（D-40）：
 *   - 恢复面板：条目卡上只留 primary「恢复草稿」，「丢弃」降级为元信息行内
 *     红色文字链接（无描边无底色），页脚两动作保持弱化；
 *   - 冲突弹窗：唯一安全项「另存为新文件」加强调描边 +「推荐」徽标，
 *     破坏性项去掉红描边、只留红色文字；
 *   - data-* 钩子 / emit / S-04 三路径行为不变。
 *
 * 运行时证据：
 *   1) 播种草稿 → reload → 恢复面板：主按钮唯一、is-danger 类为 0、
 *      丢弃链接高度 <32px 且无描边、页脚按钮 32px；
 *   2) 冲突对话框：推荐项强调描边 + 徽标（accent 底白字）、破坏项标签红字
 *      但描边非红；
 *   3) 2 倍放大截图（恢复浅色 + 冲突浅色）落 docs/benchmarks/ui-contrast/。
 * 静态断言：
 *   4) 组件结构（recovery-discard / is-recommended / 徽标）+ data-* 全保留；
 *   5) PRD v1.58 + CR-69 + D-40、契约 / CLAUDE v1.20、规范 v1.9；
 *   6) 反向：发布总闸仍 pending，未代批。
 *
 * 前提：`pnpm tauri dev`（CDP 9222）在跑。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = path.join(process.cwd(), "docs", "benchmarks", "ui-contrast");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function ck(name, cond, detail = "") {
  if (cond) pass += 1;
  else fail += 1;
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

/* ---------- 运行时：恢复面板 ---------- */
const ctx = await connect();

const preClean = await ctx.ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  return (await inv('list_drafts')).length;
})()`);
ck("清场后草稿数为 0", preClean === 0, `残留 ${preClean}`);

const seeded = await ctx.ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  return await inv('save_draft', { path: 'C:\\\\demo\\\\CR69演示.md', content: '# CR-69 按钮分级验证草稿\\n\\n验证唯一视觉重点。' });
})()`);
ck("播种草稿成功", !!seeded?.docId, JSON.stringify(seeded)?.slice(0, 60));

await ctx.ev("location.reload()");
await sleep(1500);
let panelOpen = false;
for (let i = 0; i < 20; i += 1) {
  panelOpen = await ctx.ev(`!!document.querySelector('[data-recovery-panel]')`);
  if (panelOpen) break;
  await sleep(500);
}
ck("恢复面板已打开", panelOpen === true);

let rec = null;
if (panelOpen) {
  rec = await ctx.ev(`(()=>{
    const card = document.querySelector('[data-recovery-panel]');
    const primaries = card.querySelectorAll('.recovery-action.is-primary');
    const discards = card.querySelectorAll('.recovery-discard');
    const items = card.querySelectorAll('.recovery-item');
    const discard = discards[0];
    const dcs = discard ? getComputedStyle(discard) : null;
    const footDisk = card.querySelector('[data-recovery="disk"]');
    const footLater = card.querySelector('[data-recovery="later"]');
    const item0 = items[0];
    return {
      itemsCount: items.length,
      itemBg: item0 ? getComputedStyle(item0).backgroundColor : null,
      itemBorder: item0 ? getComputedStyle(item0).borderTopColor : null,
      primaryCount: primaries.length,
      discardCount: discards.length,
      primaryBg: primaries.length ? getComputedStyle(primaries[0]).backgroundColor : null,
      primaryColor: primaries.length ? getComputedStyle(primaries[0]).color : null,
      dangerClassCount: card.querySelectorAll('.is-danger').length,
      discard: dcs ? {
        h: Math.round(discard.getBoundingClientRect().height),
        borderStyle: dcs.borderBottomStyle,
        borderWidth: dcs.borderBottomWidth,
        bg: dcs.backgroundColor,
        color: dcs.color,
      } : null,
      footerDiskH: footDisk ? Math.round(footDisk.getBoundingClientRect().height) : 0,
      footerLaterH: footLater ? Math.round(footLater.getBoundingClientRect().height) : 0,
    };
  })()`);

  /* 断言按「每张条目卡」口径（面板条目数可能因应用草稿自动保存而变化，
     关键规则是每张卡有且只有一个主按钮与一个弱化丢弃链接）。 */
  ck("恢复面板条目 ≥1", rec?.itemsCount >= 1, String(rec?.itemsCount));
  /* CR-70：草稿卡与冲突弹窗推荐卡同语言（--bg-selected 底 + --fg-selected 描边）。 */
  ck("草稿卡 = 强调卡（--bg-selected 底 + --fg-selected 描边）",
    rec?.itemBg === "rgb(232, 238, 245)" && rec?.itemBorder === "rgb(43, 107, 168)",
    `${rec?.itemBg}/${rec?.itemBorder}`);
  ck("每张卡主按钮唯一（is-primary 数 = 条目数）", rec?.primaryCount === rec?.itemsCount,
    `${rec?.primaryCount}/${rec?.itemsCount}`);
  ck("每张卡丢弃链接唯一（recovery-discard 数 = 条目数）", rec?.discardCount === rec?.itemsCount,
    `${rec?.discardCount}/${rec?.itemsCount}`);
  ck("主按钮 = accent 底 + 白字", rec?.primaryBg === "rgb(58, 118, 179)" && rec?.primaryColor === "rgb(255, 255, 255)",
    `${rec?.primaryBg}/${rec?.primaryColor}`);
  ck("is-danger 类已移除（0 个）", rec?.dangerClassCount === 0, String(rec?.dangerClassCount));
  ck("丢弃为文字链接：高度 <32px、无边框、透明底、警示红字",
    rec?.discard && rec.discard.h < 32 && rec.discard.borderStyle === "none" && rec.discard.bg === "rgba(0, 0, 0, 0)" &&
    rec.discard.color === "rgb(207, 34, 46)", JSON.stringify(rec?.discard));
  ck("页脚按钮保持 32px 弱化档", rec?.footerDiskH === 32 && rec?.footerLaterH === 32,
    `${rec?.footerDiskH}/${rec?.footerLaterH}`);

  // 浅色 2x 截图。
  const vp = await ctx.ev(`({w: innerWidth, h: innerHeight})`);
  await ctx.send("Emulation.setDeviceMetricsOverride", {
    width: Math.round(vp.w), height: Math.round(vp.h), deviceScaleFactor: 2, mobile: false,
  });
  await sleep(300);
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) fs.writeFileSync(path.join(OUT, "ui-cr69-recovery-2x.png"), Buffer.from(shot.data, "base64"));
  await ctx.send("Emulation.clearDeviceMetricsOverride");
}

/* ---------- 运行时：冲突对话框 ---------- */
// 先关掉恢复面板（z-index 220 > 冲突 210）。
await ctx.ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(400);
const DIR = path.join(process.cwd(), ".tmp-cr69");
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

let cf = null;
if (conflictShown) {
  const vp = await ctx.ev(`({w: innerWidth, h: innerHeight})`);
  await ctx.send("Emulation.setDeviceMetricsOverride", {
    width: Math.round(vp.w), height: Math.round(vp.h), deviceScaleFactor: 2, mobile: false,
  });
  await sleep(300);
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) fs.writeFileSync(path.join(OUT, "ui-cr69-conflict-2x.png"), Buffer.from(shot.data, "base64"));
  await ctx.send("Emulation.clearDeviceMetricsOverride");

  cf = await ctx.ev(`(()=>{
    const card = document.querySelector('[data-conflict-dialog]');
    const recBtn = card.querySelector('.conflict-action.is-recommended');
    const badge = card.querySelector('.conflict-badge');
    const dangerBtn = card.querySelector('.conflict-action.is-danger');
    const dangerLabel = card.querySelector('.conflict-action.is-danger .conflict-action-label');
    return {
      recommended: recBtn ? {
        border: getComputedStyle(recBtn).borderTopColor,
        bg: getComputedStyle(recBtn).backgroundColor,
      } : null,
      badgeText: badge?.textContent?.trim() ?? null,
      badgeBg: badge ? getComputedStyle(badge).backgroundColor : null,
      badgeColor: badge ? getComputedStyle(badge).color : null,
      dangerBorder: dangerBtn ? getComputedStyle(dangerBtn).borderTopColor : null,
      dangerLabelColor: dangerLabel ? getComputedStyle(dangerLabel).color : null,
      hooks: [...card.querySelectorAll('[data-conflict]')].map(b => b.dataset.conflict),
    };
  })()`);

  ck("推荐项 = --fg-selected 强调描边 + --bg-selected 底",
    cf?.recommended?.border === "rgb(43, 107, 168)" && cf?.recommended?.bg === "rgb(232, 238, 245)",
    JSON.stringify(cf?.recommended));
  ck("推荐徽标 =「推荐」accent 底白字", cf?.badgeText === "推荐" && cf?.badgeBg === "rgb(58, 118, 179)" &&
    cf?.badgeColor === "rgb(255, 255, 255)", `${cf?.badgeText}/${cf?.badgeBg}/${cf?.badgeColor}`);
  ck("破坏性项描边非红（去抢眼描边）", cf?.dangerBorder && cf.dangerBorder !== "rgb(207, 34, 46)", String(cf?.dangerBorder));
  ck("破坏性项标签仍为警示红字", cf?.dangerLabelColor === "rgb(207, 34, 46)", String(cf?.dangerLabelColor));
  ck("四个 data-conflict 钩子齐全", JSON.stringify(cf?.hooks) === JSON.stringify(["use-disk", "save-as", "keep-local", "cancel"]),
    JSON.stringify(cf?.hooks));

  await ctx.ev(`document.querySelector('[data-conflict="cancel"]')?.click()`);
  await sleep(400);
}

/* ---------- 收尾 ---------- */
/* 先 reload 清掉「未保存」编辑态：冲突文档停留在未保存状态时，
   应用 30s 周期草稿自动保存会在收尾后再次产生草稿，导致清场不净。 */
await ctx.ev("location.reload()");
await sleep(3000);
const cleaned = await ctx.ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  await new Promise((r) => setTimeout(r, 1500));
  return (await inv('list_drafts')).length;
})()`);
ck("播种草稿已清理（1.5s 后复核仍为 0）", cleaned === 0, `剩余 ${cleaned}`);
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch { /* 非阻塞 */ }
ctx.ws.close();

/* ---------- 静态断言 ---------- */
const read = (p) => fs.readFileSync(p, "utf8");
const recovery = read("src/components/RecoveryPanel.vue");
const conflictSrc = read("src/components/ConflictDialog.vue");
const prd = read("docs/PRD.md");
const contract = read("docs/大模型开发契约.md");
const claude = read("CLAUDE.md");
const uiSpec = read("docs/UI设计规范.md");
const gateState = JSON.parse(read("docs/.gate-state.json"));

ck("恢复面板：is-danger 类已移除，recovery-discard 弱化链接在位",
  !recovery.includes("is-danger") && recovery.includes("recovery-discard") && recovery.includes('data-recovery="discard"'));
ck("冲突弹窗：is-recommended + 推荐徽标在位，红描边样式已删",
  conflictSrc.includes("is-recommended") && conflictSrc.includes("conflict-badge") && conflictSrc.includes("推荐") &&
  !conflictSrc.includes("border-color: var(--alert-caution)"));
ck("规范 v1.9 登记唯一视觉重点规则", uiSpec.includes("**v1.9**") && /唯一视觉重点/.test(uiSpec));
ck("PRD 升 v1.58 + CR-69 + D-40", /\*\*v1\.58/.test(prd) && /CR-69/.test(prd) && /D-40/.test(prd));
// CR-79 同步（CR-53 惯例）：契约 / CLAUDE 已随 CR-79 前进到 v1.28，登记历史仍在，允许版本前进。
ck("契约 / CLAUDE ≥v1.20 已登记（CR-79 后允许版本前进；CLAUDE 历史行无粗体星号）",
  /\*\*v1\.20/.test(contract) && /v1\.20（/.test(claude) &&
  /v1\.21/.test(contract) && /v1\.21/.test(claude) &&
  /v1\.22/.test(contract) && /v1\.22/.test(claude) &&
  /v1\.23/.test(contract) && /v1\.23/.test(claude) &&
  /v1\.24/.test(contract) && /v1\.24/.test(claude) &&
  /v1\.25/.test(contract) && /v1\.25（/.test(claude) &&
  /v1\.26/.test(contract) && /v1\.26（/.test(claude) &&
  /v1\.27/.test(contract) && /v1\.27/.test(claude) &&
  /\*\*v1\.28/.test(contract) && /v1\.28/.test(claude));
ck("反向：发布总闸仍 pending，未代批", gateState.release.exit === "pending" && gateState.release.approver === null,
  `exit=${gateState.release.exit}`);

console.log(`\n汇总: ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
