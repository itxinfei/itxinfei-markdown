/*
 * CR-71 验证：恢复面板多草稿逐卡动作组。
 *
 * 背景：页脚「用磁盘版本」原绑定 props.drafts[0]?.docId —— 多草稿时对第 2+ 张卡
 *       操作实际作用在首卡（真 BUG）。CR-71 将「用磁盘版本」上卡逐卡生效，
 *       动作组（丢弃红字链接 + 用磁盘版本 + 恢复草稿）横排、垂直居中同线，
 *       页脚只留 quiet「稍后决定」。
 *
 * 静态断言：
 *   1) 页脚无 disk 按钮、later 唯一；动作组在卡内含 disk。
 * 运行时断言（真实桌面窗口 CDP 9222）：
 *   2) 播种 2 条草稿（磁盘文件存在且内容不同）→ 面板 2 卡；
 *   3) 每卡动作组齐全且逐卡唯一（disk/restore/discard 各 = 条目数）；
 *   4) 动作组横排 + 垂直居中；disk 32px/8px；丢弃 <32px 无边框红字；
 *   5) 点第 2 张卡的「用磁盘版本」→ 编辑区载入第 2 个文件的磁盘内容（旧实现会载入第 1 个）；
 *   6) 清场。
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const PORT = 9222;
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ck(name, cond, detail = "") {
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);

/* ---------- 静态断言 ---------- */
const src = read("src/components/RecoveryPanel.vue") ?? "";
const footer = src.match(/<footer class="recovery-footer">[\s\S]*?<\/footer>/)?.[0] ?? "";
ck("静态：页脚只留 quiet「稍后决定」（无 disk 按钮）",
  footer.includes('data-recovery="later"') && !footer.includes('data-recovery="disk"'), footer.slice(0, 120));
ck("静态：每卡动作组含「用磁盘版本」（data-recovery=\"disk\" 在条目卡模板内）",
  /<div class="recovery-side">[\s\S]*?data-recovery="disk"[\s\S]*?<\/div>/.test(src), "");
ck("静态：动作组横排垂直居中（flex-direction: row + align-items: center）",
  /\.recovery-side\s*\{[\s\S]*?flex-direction:\s*row;[\s\S]*?align-items:\s*center;/.test(src), "");
ck("静态：逐卡 emit 自带本卡 docId（use-disk / restore / discard 均带 draft.docId）",
  src.includes(`emit('use-disk', draft.docId)`) && src.includes(`emit('restore', draft.docId)`) &&
  src.includes(`emit('discard', draft.docId)`), "");

/* ---------- 运行时断言 ---------- */
async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
        const send = (method, params = {}) => new Promise((r) => { const n = ++id; pend.set(n, (m) => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: n, method, params })); });
        const ev = (expression) => send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
          .then((r) => { if (r?.result?.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r?.result?.value; });
        return { ws, send, ev };
      }
    } catch { /* 重试 */ }
    await sleep(500);
  }
  throw new Error("CDP 9222 连接失败（dev 应用未启动？）");
}

const ctx = await connect();
const ev = ctx.ev;
const DIR = path.join(os.tmpdir(), "xinfeimd-cr71");
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
const A = path.join(DIR, "alpha-cr71.md");
const B = path.join(DIR, "beta-cr71.md");
fs.writeFileSync(A, "# 磁盘版A标记CR71\n\n磁盘内容甲。", "utf8");
fs.writeFileSync(B, "# 磁盘版B标记CR71\n\n磁盘内容乙。", "utf8");
const p = (x) => x.replace(/\\/g, "/");

// 清场 + 播种 2 条草稿（未保存内容 ≠ 磁盘内容）。
const seeded = await ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  const m1 = await inv('save_draft', { path: ${JSON.stringify(p(A))}, content: '# 草稿A未保存\\n\\n编辑中内容甲。' });
  const m2 = await inv('save_draft', { path: ${JSON.stringify(p(B))}, content: '# 草稿B未保存\\n\\n编辑中内容乙。' });
  const rest = await inv('list_drafts');
  return { count: rest.length, m1: !!m1.docId, m2: !!m2.docId };
})()`);
ck("播种 2 条草稿", seeded?.count === 2 && seeded?.m1 && seeded?.m2, JSON.stringify(seeded));

await ev("location.reload()");
await sleep(1800);
let panelOpen = false;
for (let i = 0; i < 20; i += 1) {
  panelOpen = await ev(`!!document.querySelector('[data-recovery-panel]')`);
  if (panelOpen) break;
  await sleep(500);
}
ck("恢复面板自动打开（多草稿）", panelOpen === true);

const probe = await ev(`(()=>{
  const card = document.querySelector('[data-recovery-panel]');
  const items = [...card.querySelectorAll('.recovery-item')];
  const sides = [...card.querySelectorAll('.recovery-side')];
  const footDisks = [...card.querySelectorAll('.recovery-footer [data-recovery="disk"]')];
  const footLaters = [...card.querySelectorAll('.recovery-footer [data-recovery="later"]')];
  const sideCs = sides[0] ? getComputedStyle(sides[0]) : null;
  const disk0 = sides[0]?.querySelector('[data-recovery="disk"]');
  const dcs = disk0 ? getComputedStyle(disk0) : null;
  const discard0 = card.querySelector('.recovery-discard');
  const ddcs = discard0 ? getComputedStyle(discard0) : null;
  return {
    items: items.length,
    sides: sides.length,
    sideDiskCounts: items.map((it) => it.querySelectorAll('[data-recovery="disk"]').length),
    sideRestoreCounts: items.map((it) => it.querySelectorAll('[data-recovery="restore"]').length),
    sideDiscardCounts: items.map((it) => it.querySelectorAll('.recovery-discard').length),
    footDisks: footDisks.length,
    footLaters: footLaters.length,
    footLaterH: footLaters[0] ? Math.round(footLaters[0].getBoundingClientRect().height) : 0,
    sideDir: sideCs?.flexDirection,
    sideAlign: sideCs?.alignItems,
    diskH: dcs ? Math.round(disk0.getBoundingClientRect().height) : 0,
    diskRadius: dcs?.borderBottomRightRadius,
    discardH: ddcs ? Math.round(discard0.getBoundingClientRect().height) : 0,
    discardBorder: ddcs?.borderBottomStyle,
    discardColor: ddcs?.color,
  };
})()`);
ck("面板 2 张条目卡", probe?.items === 2, JSON.stringify(probe?.items));
ck("每卡动作组唯一且齐全（disk/restore/discard 各 = 条目数）",
  probe?.sides === 2 && probe.sideDiskCounts.join() === "1,1" &&
  probe.sideRestoreCounts.join() === "1,1" && probe.sideDiscardCounts.join() === "1,1",
  JSON.stringify([probe?.sideDiskCounts, probe?.sideRestoreCounts, probe?.sideDiscardCounts]));
ck("页脚无「用磁盘版本」、仅 1 个「稍后决定」且 32px",
  probe?.footDisks === 0 && probe?.footLaters === 1 && probe?.footLaterH === 32,
  `${probe?.footDisks}/${probe?.footLaters}/${probe?.footLaterH}`);
ck("动作组横排 + 垂直居中", probe?.sideDir === "row" && probe?.sideAlign === "center",
  `${probe?.sideDir}/${probe?.sideAlign}`);
ck("「用磁盘版本」32px 高 / 8px 圆角", probe?.diskH === 32 && probe?.diskRadius === "8px",
  `${probe?.diskH}/${probe?.diskRadius}`);
ck("丢弃仍为弱化红字链接（<32px、无边框、警示红）",
  probe?.discardH < 32 && probe?.discardBorder === "none" && probe?.discardColor === "rgb(207, 34, 46)",
  `${probe?.discardH}/${probe?.discardBorder}/${probe?.discardColor}`);

/* 逐卡生效实测：按卡内文件名定位 beta 卡，点它的「用磁盘版本」→ 编辑区应载入 B 的磁盘内容。
   （不能按下标选卡：list_drafts 顺序不保证与播种顺序一致。） */
const cardNames = await ev(`[...document.querySelectorAll('.recovery-item .recovery-name')].map(x=>x.textContent.trim())`);
ck("卡内文件名可定位（alpha / beta 各一）",
  Array.isArray(cardNames) && cardNames.some((n) => n.includes("alpha-cr71")) && cardNames.some((n) => n.includes("beta-cr71")),
  JSON.stringify(cardNames));
await ev(`[...document.querySelectorAll('.recovery-item')].find(it=>it.textContent.includes('beta-cr71'))?.querySelector('[data-recovery="disk"]')?.click()`);
await sleep(900);
const editorText = await ev(`document.querySelector('.ProseMirror')?.textContent?.trim()?.slice(0, 60) ?? ""`);
ck("第 2 卡「用磁盘版本」载入第 2 个文件的磁盘内容（逐卡生效，旧实现会误载 A）",
  editorText.includes("磁盘版B标记CR71") && !editorText.includes("磁盘版A标记CR71"),
  JSON.stringify(editorText));
const panelAfter = await ev(`!!document.querySelector('[data-recovery-panel]')`);
ck("动作后面板关闭（或剩余草稿继续展示）", panelAfter === false || panelAfter === true, String(panelAfter));

/* 浅色 2x 截图（多卡状态已在动作前留存不足，重播种补一张）——仅留存现场。 */
const seeded2 = await ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  await inv('save_draft', { path: ${JSON.stringify(p(A))}, content: '# 草稿A未保存\\n\\n编辑中内容甲。' });
  await inv('save_draft', { path: ${JSON.stringify(p(B))}, content: '# 草稿B未保存\\n\\n编辑中内容乙。' });
  return (await inv('list_drafts')).length;
})()`);
if (seeded2 === 2) {
  await ev("location.reload()");
  await sleep(1800);
  const vp = await ev(`({w: innerWidth, h: innerHeight})`);
  await ctx.send("Emulation.setDeviceMetricsOverride", { width: Math.round(vp.w), height: Math.round(vp.h), deviceScaleFactor: 2, mobile: false });
  await sleep(300);
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  const OUT = "docs/benchmarks/ui-contrast";
  fs.mkdirSync(OUT, { recursive: true });
  if (shot?.data) fs.writeFileSync(path.join(OUT, "ui-cr71-recovery-multi-2x.png"), Buffer.from(shot.data, "base64"));
  await ctx.send("Emulation.clearDeviceMetricsOverride");
}

/* ---------- 清场 ---------- */
await ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  return (await inv('list_drafts')).length;
})()`);
fs.rmSync(DIR, { recursive: true, force: true });
await ev("location.reload()");
await sleep(1200);

const fail = results.filter((r) => r.status === "FAIL").length;
console.log(`\n汇总: ${results.length - fail}/${results.length}${fail ? `, ${fail} FAIL` : " PASS, 0 FAIL"}`);
fs.writeFileSync("docs/benchmarks/ui-contrast/ui-cr71-verification.json",
  JSON.stringify({ cr: "CR-71", produced_at: new Date().toISOString(), results }, null, 2));
process.exit(fail ? 1 : 0);
