/*
 * CR-72 验证：Esc 关闭恢复 / 冲突面板等同「稍后决定」 + 侧栏过期提示修正。
 *
 * 静态断言：
 *   1) App.vue Esc 分支：QuickOpen / 查找替换优先，其后 recoveryOpen / conflictOpen；
 *   2) Sidebar 偏好设置 title 无「未实现」。
 * 运行时断言（真实桌面窗口 CDP 9222）：
 *   3) 播种 1 条草稿 → 面板开 → Esc → 面板关、草稿仍在、重启后仍开（等同稍后决定）；
 *   4) 外部变更触发三选一 → Esc → 弹窗关、磁盘未被覆盖、本地内容未丢（等同稍后决定）；
 *   5) 侧栏「偏好设置」提示运行时复核。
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
const app = read("src/App.vue") ?? "";
const escBlock = app.match(/if \(event\.key === "Escape"\) \{[\s\S]*?return;/)?.[0] ?? "";
ck("静态：Esc 分支 QuickOpen / 查找替换优先于恢复面板与冲突弹窗",
  escBlock.includes("quickOpen.visible") && escBlock.includes("findReplace.visible") &&
  escBlock.indexOf("quickOpen") < escBlock.indexOf("recoveryOpen") &&
  escBlock.indexOf("recoveryOpen") < escBlock.indexOf("conflictOpen"), escBlock.slice(0, 80));
ck("静态：Esc 关恢复面板（草稿保留语义注释在位）", /recoveryOpen\.value = false/.test(escBlock) && /CR-72/.test(app), "");
ck("静态：Esc 关冲突弹窗（不覆盖磁盘语义）", /conflictOpen\.value = false/.test(escBlock), "");
const sidebar = read("src/components/Sidebar.vue") ?? "";
ck("静态：侧栏偏好设置提示无「未实现」", sidebar.includes('title="偏好设置"') && !sidebar.includes("偏好设置（未实现）"), "");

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
const p = (x) => x.replace(/\\/g, "/");
const DIR = path.join(os.tmpdir(), "xinfeimd-cr72");
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
const escKey = `window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`;

/* 3) 恢复面板 Esc = 稍后决定 */
const seeded = await ev(`(async()=>{
  const inv = window.__TAURI_INTERNALS__.invoke;
  const list = await inv('list_drafts');
  for (const d of list) await inv('discard_draft', { docId: d.docId });
  await inv('save_draft', { path: 'C:\\\\demo\\\\CR72演示.md', content: '# CR-72 Esc 验证草稿' });
  return (await inv('list_drafts')).length;
})()`);
ck("播种 1 条草稿", seeded === 1, String(seeded));
await ev("location.reload()");
await sleep(1800);
let panelOpen = false;
for (let i = 0; i < 20; i += 1) {
  panelOpen = await ev(`!!document.querySelector('[data-recovery-panel]')`);
  if (panelOpen) break;
  await sleep(500);
}
ck("恢复面板自动打开", panelOpen === true);
await ev(escKey);
await sleep(500);
const panelAfterEsc = await ev(`!!document.querySelector('[data-recovery-panel]')`);
ck("Esc 关闭恢复面板", panelAfterEsc === false, String(panelAfterEsc));
const draftsAfterEsc = await ev(`window.__TAURI_INTERNALS__.invoke('list_drafts').then(l=>l.length)`);
ck("Esc 不删草稿（等同稍后决定）", draftsAfterEsc === 1, String(draftsAfterEsc));
await ev("location.reload()");
await sleep(1800);
const panelReopen = await ev(`!!document.querySelector('[data-recovery-panel]')`);
ck("重启后面板仍在（草稿保留）", panelReopen === true, String(panelReopen));
/* 恢复面板在模板中后渲染、视觉位于冲突弹窗上层：Esc 自顶向下关。
   冲突弹窗单测前先 Esc 关掉恢复面板（等同稍后决定，草稿仍在）。 */
await ev(escKey);
await sleep(500);
const panelClosed2 = await ev(`!!document.querySelector('[data-recovery-panel]')`);
ck("再次 Esc 关闭恢复面板（自顶向下）", panelClosed2 === false, String(panelClosed2));

/* 4) 冲突弹窗 Esc = 稍后决定（不覆盖磁盘、不丢本地） */
const target = path.join(DIR, "conflict-cr72.md");
fs.writeFileSync(target, "V0", "utf8");
await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(p(DIR))}}))`);
await sleep(800);
await ev(`[...document.querySelectorAll('.tree-row')].find(x=>x.textContent.trim().startsWith('conflict-cr72'))?.click()`);
await sleep(900);
await ev(`document.querySelector('.ProseMirror')?.focus()`);
await ctx.send("Input.insertText", { text: "-LOCAL-EDIT" });
await sleep(300);
fs.writeFileSync(target, "V1-EXTERNAL", "utf8");
await sleep(150);
await ev(`(async()=>{await window.__TAURI_INTERNALS__.invoke("plugin:event|emit",{event:"menu-command",payload:"file-save"});return "ok"})()`);
await sleep(900);
const shown = await ev(`!!document.querySelector('[data-conflict-dialog]')`);
ck("外部变更后三选一弹窗出现", shown === true, String(shown));
await ev(escKey);
await sleep(500);
const conflictAfterEsc = await ev(`!!document.querySelector('[data-conflict-dialog]')`);
ck("Esc 关闭冲突弹窗", conflictAfterEsc === false, String(conflictAfterEsc));
const diskAfter = fs.readFileSync(target, "utf8");
ck("Esc 不覆盖磁盘（仍是外部版本）", diskAfter === "V1-EXTERNAL", diskAfter);
const localKept = await ev(`document.querySelector('.ProseMirror')?.textContent?.includes('-LOCAL-EDIT')`);
ck("Esc 不丢本地未保存内容", localKept === true, String(localKept));

/* 5) 侧栏提示运行时复核 */
const tip = await ev(`[...document.querySelectorAll('.footer-entry')].find(b=>b.title.startsWith('偏好设置'))?.title ?? ""`);
ck("侧栏「偏好设置」提示无「未实现」", tip === "偏好设置", JSON.stringify(tip));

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
fs.writeFileSync("docs/benchmarks/audit/cr72-verification.json",
  JSON.stringify({ cr: "CR-72", produced_at: new Date().toISOString(), results }, null, 2));
process.exit(fail ? 1 : 0);
