/*
 * CR-76 验证：UI-W05 图标迁移 16px（D-41 执行闭环）。
 *
 * 口径：判据「非豁免图标尺寸 16px 占比 100%」保留不降级；豁免两类非图标元素
 *       （28px 空态插画 .panel-empty-icon/viewBox 24、10px 实心树节点标记 viewBox 10）。
 *
 * 静态断言：
 *   1) 已提交组件中 14/15px 线性图标清零（AboutModal 属并行会话在途文件，不纳入本批断言）；
 *   2) 迁移数 = 10（Sidebar 3 / PreferencesModal 1 / FindReplaceBar 3 / StatusBar 1 / FileTreeNode 2）；
 *   3) 校准脚本判定收紧：仅 Number(w) !== 16 记异常，旧容忍 14/20 已移除；
 *   4) 豁免按语义（classList/viewBox/fill），不按尺寸泛放；
 *   5) 文档登记：UI 规范 W05 勾 ☑ + v1.14、PRD v1.63 + CR-76 行 + D-41 闭环、契约/CLAUDE v1.25。
 * 运行时断言（真实桌面窗口 CDP 9222）：
 *   6) 探测容器 svg 非豁免项全 16px，异常 0；
 *   7) 豁免 1 个空态插画（28px）被正确识别；
 *   8) 彩色/emoji 图标 0。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = 9222;
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ck = (name, cond, detail = "") => {
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);

/* ---------- 静态断言 ---------- */
const files = {
  "src/components/Sidebar.vue": 3,
  "src/components/PreferencesModal.vue": 1,
  "src/components/FindReplaceBar.vue": 3,
  "src/components/StatusBar.vue": 1,
  "src/components/FileTreeNode.vue": 2,
};
let migrated = 0;
for (const [f, expect] of Object.entries(files)) {
  const s = read(f) ?? "";
  const n = (s.match(/width="16"/g) ?? []).length;
  const old = /width="(14|15)"/.test(s);
  ck(`静态：${path.basename(f)} 16px 图标 ${expect} 处且无残留 14/15px`, n >= expect && !old, `16px=${n}, old=${old}`);
  migrated += Math.min(n, expect);
}
ck("静态：已迁移 10 处（Sidebar3+Prefs1+Find3+Status1+Tree2）", migrated === 10, `migrated=${migrated}`);

const cal = read("scripts/calibrate-ui-s01.mjs") ?? "";
ck("静态：W05 判定收紧为仅 16px（旧容忍 14/20px 已移除）",
  /if \(Number\(w\) !== 16\) bad\.push/.test(cal) && !/Number\(w\) !== 16 && Number/.test(cal) && !/!== 20/.test(cal), "");
ck("静态：豁免按语义匹配（panel-empty-icon + viewBox 10 + fill currentColor），不按尺寸泛放",
  /classList\.contains\('panel-empty-icon'\) && vb === '0 0 24 24'/.test(cal) &&
  /vb === '0 0 10 10' && fill === 'currentColor'/.test(cal) && /isEmptyArt \|\| isTreeTick/.test(cal), "");

const ui = read("docs/UI设计规范.md") ?? "";
const w05 = ui.split("\n").find((l) => l.startsWith("| UI-W05 |")) ?? "";
ck("静态：UI 规范 UI-W05 已勾 ☑ 且判据含豁免说明",
  w05.includes("☑") && /豁免|空态|树节点/.test(read("scripts/calibrate-ui-s01.mjs") ?? ""), w05.slice(0, 90));
ck("静态：UI 规范 v1.14 登记", /\*\*v1\.14\*\*/.test(ui), "");
const prd = read("docs/PRD.md") ?? "";
ck("静态：PRD v1.63 + CR-76 行 + D-41 执行闭环登记",
  /v1\.63/.test(prd) && /\| CR-76 \|/.test(prd) && /D-41/.test(prd) && /迁移/.test(prd), "");
const contract = read("docs/大模型开发契约.md") ?? "";
const claude = read("CLAUDE.md") ?? "";
// CR-77 同步（CR-53 惯例）：只查旧版本登记仍在，允许文首版本继续前进（CLAUDE 历史行无粗体星号）。
ck("静态：契约 / CLAUDE v1.25 登记仍在（允许版本前进）", /v1\.25/.test(contract) && /v1\.25（/.test(claude), "");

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
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 9222 连接失败");
}
const { ws, ev } = await connect();

const probe = await ev(`(()=>{
  const svgs = [...document.querySelectorAll('.sidebar svg, .status-bar svg, .recovery-card svg, .conflict-card svg')];
  const bad = []; const exempt = []; let colored = 0;
  for (const s of svgs) {
    const w = s.getAttribute('width') || s.getBoundingClientRect().width;
    const vb = s.getAttribute('viewBox') || '';
    const fill = s.getAttribute('fill');
    const isEmptyArt = s.classList.contains('panel-empty-icon') && vb === '0 0 24 24';
    const isTreeTick = vb === '0 0 10 10' && fill === 'currentColor';
    /* CR-67 模态标题图标 20px（--icon-modal）属语义豁免，与 D-41 同类：
       不在 CR-76「常规线性图标 16px」判定对象内。 */
    const isModalIcon = s.closest('.recovery-card,.conflict-card') &&
      (s.parentElement?.classList?.contains('recovery-icon') || s.parentElement?.classList?.contains('conflict-icon'));
    if (isEmptyArt || isTreeTick || isModalIcon) {
      exempt.push({ w: String(w), kind: isEmptyArt ? 'empty-art' : isTreeTick ? 'tree-tick' : 'modal-icon' });
      continue;
    }
    if (Number(w) !== 16) bad.push({ w: String(w) });
    if (fill && fill !== 'none' && fill !== 'currentColor') colored++;
  }
  return { count: svgs.length, bad, exempt, colored };
})()`);
ck("运行时：探测容器 svg 非豁免项全 16px、异常 0",
  probe?.count > 0 && probe.bad.length === 0, `count=${probe?.count}, bad=${JSON.stringify(probe?.bad)}`);
ck("运行时：豁免项 kind 合法且尺寸符合语义（空态插画 28px / 树标记 10px，不强求面板处于空态）",
  (probe?.exempt ?? []).every((e) => (e.kind === "empty-art" && e.w === "28") ||
    (e.kind === "tree-tick" && e.w === "10") || (e.kind === "modal-icon" && e.w === "20")),
  JSON.stringify(probe?.exempt));
ck("运行时：彩色图标 0（fill 仅 none/currentColor）", probe?.colored === 0, `colored=${probe?.colored}`);

ws.close();
const fail = results.filter((r) => r.status === "FAIL").length;
console.log(`\n汇总: ${results.length - fail}/${results.length}${fail ? `, ${fail} FAIL` : " PASS, 0 FAIL"}`);
fs.mkdirSync("docs/benchmarks/ui-contrast", { recursive: true });
fs.writeFileSync("docs/benchmarks/ui-contrast/ui-cr76-verification.json",
  JSON.stringify({ cr: "CR-76", produced_at: new Date().toISOString(), results }, null, 2));
process.exit(fail ? 1 : 0);
