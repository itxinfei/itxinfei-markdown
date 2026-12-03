/*
 * CR-109 / UI-L02 验证：侧栏单栏视图切换 + 折叠后编辑区水平居中。
 * 真实 Tauri 桌面窗口（dev，CDP 9222 / 可用 TAURI_CDP_PORT 覆盖）。
 *
 * 口径（T-046 / CR-42 / D-27）：
 *   原生「视图」菜单已挂 CmdOrCtrl+Shift+1 → 大纲、CmdOrCtrl+Shift+3 → 文件树；
 *   Ctrl+Shift+2（Articles）经 CR-31 减法标注不适用。
 *   快捷键归属原生菜单，前端不得重复绑定 —— 故本脚本静态断言「前端无重复键处理」，
 *   动态经 Tauri IPC 投递原生菜单等价事件（view-outline / view-files）。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/ui-contrast/ui-l02-verification.json";
const SHOTS = {
  outline: "ui-l02-outline.png",
  files: "ui-l02-files.png",
  collapsed: "ui-l02-collapsed.png",
};
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-l02.mjs";
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, ...Object.values(SHOTS)],
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 静态断言 ---------- */
console.log("step: static");
const appVue = fs.readFileSync("src/App.vue", "utf8");
const libRs = fs.readFileSync("src-tauri/src/lib.rs", "utf8");
const accelOk =
  /"view-outline",\s*"大纲\(&O\)",\s*true,\s*false,\s*Some\("CmdOrCtrl\+Shift\+1"\)/.test(libRs)
  && /"view-files",\s*"文件树\(&T\)",\s*true,\s*false,\s*Some\("CmdOrCtrl\+Shift\+3"\)/.test(libRs);
rec("L02-ACCEL-STATIC", accelOk ? "pass" : "fail",
  JSON.stringify({ outlineAccel: /CmdOrCtrl\+Shift\+1/.test(libRs), filesAccel: /CmdOrCtrl\+Shift\+3/.test(libRs) }),
  "原生视图菜单：大纲 = CmdOrCtrl+Shift+1、文件树 = CmdOrCtrl+Shift+3");

/* D-27：快捷键由原生菜单持有，前端不得重复绑定数字键。 */
const feDup = /key === "1"[\s\S]{0,40}setSidebarView/.test(appVue) || /key === "3"[\s\S]{0,40}setSidebarView/.test(appVue);
rec("L02-SINGLE-OWNER", feDup ? "fail" : "pass",
  JSON.stringify({ frontendDuplicateDigitHandler: feDup }),
  "快捷键单一归属：前端无 Ctrl+Shift+1/3 重复处理");

/* ---------- 连接真实窗口 ---------- */
async function connect() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && (t.url.includes("1420") || t.url.startsWith("http")));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pend = new Map();
        const events = { exceptions: [], consoleErrors: [] };
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
          if (m.method === "Runtime.exceptionThrown") events.exceptions.push(m.params?.exceptionDetails?.text || "unknown");
          if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
            events.consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
          }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id;
          pend.set(n, (m) => r(m));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = async (expression) => {
          const msg = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          const payload = msg?.result;
          if (payload?.exceptionDetails) throw new Error("eval: " + JSON.stringify(payload.exceptionDetails).slice(0, 300));
          return payload?.result?.value;
        };
        await send("Runtime.enable");
        return { ws, send, ev, events };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

console.log("step: connect");
const { ev, send, events } = await connect();
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 1, mobile: false });
await sleep(300);

const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  if (!r?.result?.data) throw new Error("截图失败");
  fs.writeFileSync(`docs/benchmarks/ui-contrast/${name}`, Buffer.from(r.result.data, "base64"));
};

await ev(`(async () => {
  for (let i = 0; i < 120; i += 1) {
    const inst = document.querySelector('#app')?.__vue_app__?._instance?.setupState;
    if (inst && inst.documentManager && document.querySelector('.ProseMirror')) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);
await ev(`localStorage.setItem('xinfeimd-sidebar-visible','1'); window.dispatchEvent(new Event('resize')); true`);
await sleep(200);

const state = () => ev(`(() => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  const side = document.querySelector('.sidebar');
  const vis = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(el).display };
  };
  const pm = document.querySelector('.ProseMirror');
  const pr = pm ? pm.getBoundingClientRect() : null;
  return {
    view: s.sidebarView,
    visible: s.sidebarVisible,
    sidebarW: side ? Math.round(side.getBoundingClientRect().width) : null,
    files: vis('.files-view'),
    aiPanel: vis('.ai-panel'),
    outline: vis('.outline-panel'),
    pm: pr ? { center: Math.round((pr.left + pr.width / 2) * 10) / 10, width: Math.round(pr.width * 10) / 10 } : null,
    winW: window.innerWidth,
  };
})()`);

/* 等价于原生菜单「视图 → 大纲 / 文件树」的 IPC 事件。 */
const emit = (payload) => ev(`(() => {
  window.__TAURI_INTERNALS__?.invoke('plugin:event|emit', { event: 'sidebar-command', payload: ${JSON.stringify(payload)} }).catch(() => {});
  return true;
})()`);

/* 1. 大纲（Ctrl+Shift+1 对应的菜单事件） */
await emit("view-outline"); await sleep(350);
const s1 = await state();
rec("L02-VIEW-OUTLINE", s1.view === "outline" && s1.sidebarW > 0 ? "pass" : "fail",
  JSON.stringify(s1), "view-outline → activeView=outline、侧栏展开");
await shot(SHOTS.outline);

/* 2. 文件树（Ctrl+Shift+3 对应的菜单事件） */
await emit("view-files"); await sleep(350);
const s2 = await state();
rec("L02-VIEW-FILES", s2.view === "files" && s2.files && s2.files.display !== "none" ? "pass" : "fail",
  JSON.stringify(s2), "view-files → activeView=files、文件树可见");
await shot(SHOTS.files);

/* 3. 折叠态居中 */
await emit("view-sidebar"); await sleep(450);
const sc = await state();
const offset = sc.pm ? Math.abs(sc.pm.center - sc.winW / 2) : null;
rec("L02-COLLAPSE-CENTER",
  sc.sidebarW === 0 && offset !== null && offset <= 1 ? "pass" : "fail",
  JSON.stringify({ sidebarW: sc.sidebarW, pmCenter: sc.pm?.center, winCenter: sc.winW / 2, offset }),
  "折叠后侧栏宽 0、编辑区水平居中偏差 ≤1px");
await shot(SHOTS.collapsed);

/* 4. 复原 */
await emit("view-sidebar"); await sleep(250);
await emit("view-outline"); await sleep(200);

rec("L02-ERRORS", events.exceptions.length === 0 && events.consoleErrors.length === 0 ? "pass" : "fail",
  JSON.stringify(events), "视图切换与折叠期间无未捕获异常与 console error");

const summary = {
  total: records.length,
  pass: records.filter((r) => r.verdict === "pass").length,
  fail: records.filter((r) => r.verdict === "fail").length,
};
fs.writeFileSync(OUT, JSON.stringify({ meta: { cr: "CR-109", requirement: "UI-L02", environment: ENV, command: CMD, produced_at: NOW, producer: "ci", summary }, records }, null, 2));
console.log(`UI-L02: ${summary.pass}/${summary.total} pass, ${summary.fail} fail -> ${OUT}`);
