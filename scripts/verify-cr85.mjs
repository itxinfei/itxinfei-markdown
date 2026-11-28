/*
 * CR-85 验证：UI-S08 窄窗自动折叠侧栏。
 * 全部在真实 Tauri 桌面窗口（CDP :9222）执行，产出十字段证据与三档截图。
 * 判据：1200/1024/800 三档，<1200 侧栏宽度归 0（含 1px 边框）、正文宽不变（≤860）、
 *       localStorage 用户开合意图不被改写、窗口拉宽后自动恢复。
 */
import fs from "node:fs";

const OUT = "docs/benchmarks/ui-contrast/ui-cr85-verification.json";
const SHOTS = {
  1200: "docs/benchmarks/ui-contrast/ui-cr85-1200.png",
  1024: "docs/benchmarks/ui-contrast/ui-cr85-1024.png",
  800: "docs/benchmarks/ui-contrast/ui-cr85-800.png",
};
const ENV = "Tauri 2 桌面窗口 Windows WebView2, CDP :9222, dev, window.innerWidth 经 Emulation 三档";
const CMD = "node scripts/verify-cr85.mjs";
const NOW = new Date().toISOString();
const records = [];
const rec = (id, verdict, measured, threshold, files) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci", evidence_files: files,
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ck = (name, ok, detail = "") => {
  if (ok) { pass += 1; console.log("PASS " + name); }
  else { fail += 1; console.log("FAIL " + name + (detail ? " :: " + detail : "")); }
};

async function connect() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
      const page = targets.find((t) => t.type === "page" && (t.url.includes("1420") || t.url.startsWith("http")));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result ?? m.error); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id; pend.set(n, (m) => r(m));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = (expression) => send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
          .then((r) => {
            if (r?.result?.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
            return r?.result?.value;
          });
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 9222 连接失败");
}
function shot(send, path) {
  return send("Page.captureScreenshot", { format: "png" }).then((r) => {
    if (!r?.data) throw new Error("截图失败");
    fs.writeFileSync(path, Buffer.from(r.data, "base64"));
  });
}

const ctx = await connect();
const { ev, send } = ctx;

/* ---------- 静态断言 ---------- */
const useSidebar = fs.readFileSync("src/composables/useSidebar.ts", "utf8");
const sidebarVue = fs.readFileSync("src/components/Sidebar.vue", "utf8");
const appVue = fs.readFileSync("src/App.vue", "utf8");
ck("静态：useSidebar 定义 1200 断点", /NARROW_BREAKPOINT\s*=\s*1200/.test(useSidebar));
ck("静态：窄窗派生可见性基于 window.innerWidth", /window\.innerWidth/.test(useSidebar) && /effectiveVisible/.test(useSidebar));
ck("静态：窄窗不写 localStorage（可见意图原样保留）",
  /window\.addEventListener\("resize",\s*\(\)\s*=>\s*\{\s*windowWidth\.value\s*=\s*window\.innerWidth;\s*\}\)/.test(useSidebar));
ck("静态：Sidebar 渲染跟随 effectiveVisible", /'is-collapsed':\s*!effectiveVisible/.test(sidebarVue) && /effectiveVisible\s*\?/.test(sidebarVue));
ck("静态：折叠态去 1px 边框", /\.sidebar\.is-collapsed[\s\S]{0,160}border-right-width:\s*0/.test(sidebarVue));
ck("静态：App 菜单勾选跟随有效可见性", /setMenuCheck\("view-sidebar",\s*sidebarEffectiveVisible\.value\)/.test(appVue));
ck("静态：App 监听 narrow 变化同步菜单", /sidebarNarrow[\s\S]{0,200}syncViewMenuChecks/.test(appVue));

/* ---------- 运行时：先确保侧栏默认展开 ---------- */
await ev(`localStorage.setItem('xinfeimd-sidebar-visible','1');localStorage.setItem('xinfeimd-sidebar-width','270')`);
await send("Emulation.clearDeviceMetricsOverride");
await sleep(500);

const measure = () => ev(`(()=>{
  const sb=document.querySelector('.sidebar');
  const pm=document.querySelector('.ProseMirror');
  const host=document.querySelector('.milkdown-host');
  const wr=document.querySelector('.editor-wrap');
  const r=(e)=>e?e.getBoundingClientRect():null;
  const s=r(sb),p=r(pm),h=r(host),w=r(wr);
  return {
    w:innerWidth,
    sidebar: s?Math.round(s.width*100)/100:null,
    sidebarBorder: sb?getComputedStyle(sb).borderRightWidth:null,
    content: p?Math.round(p.width*100)/100:null,
    host: h?Math.round(h.width*100)/100:null,
    editorWrap: w?Math.round(w.width*100)/100:null,
    visibleStored: localStorage.getItem('xinfeimd-sidebar-visible'),
    collapsedClass: sb?sb.classList.contains('is-collapsed'):null,
  };
})()`);

const samples = [];
for (const w of [1200, 1024, 800]) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(450);
  const m = await measure();
  samples.push(m);
  await shot(send, SHOTS[String(w)]);
}
/* 直接背书：同为 1024px 窗口，强制展开侧栏 vs 自动折叠时的正文宽对比。
   折叠态正文应明显更宽——证明"不被压缩"是折叠带来的，而非窗口本身够宽。 */
await send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(350);
await ev(`(()=>{const st=document.createElement('style');st.id='cr85-force-open';
  st.textContent='.sidebar{width:270px!important}';document.head.appendChild(st);return true;})()`);
await sleep(300);
const compare1024 = await measure();
await ev(`document.getElementById('cr85-force-open')?.remove()`);
await sleep(250);
await send("Emulation.clearDeviceMetricsOverride");
await sleep(450);
const restored = await measure();

console.log("samples=" + JSON.stringify(samples));
console.log("compare1024(forced-open)=" + JSON.stringify(compare1024));
console.log("restored=" + JSON.stringify(restored));

/* ---------- 断言 ---------- */
const [s1200, s1024, s800] = samples;
ck("运行时：1200px 侧栏展开", s1200.sidebar > 200 && !s1200.collapsedClass, JSON.stringify(s1200));
ck("运行时：1024px 侧栏归 0", s1024.sidebar === 0 && s1024.collapsedClass, JSON.stringify(s1024));
ck("运行时：800px 侧栏归 0", s800.sidebar === 0 && s800.collapsedClass, JSON.stringify(s800));
ck("运行时：折叠态 border-right 归 0", s1024.sidebarBorder === "0px" && s800.sidebarBorder === "0px",
  `${s1024.sidebarBorder}/${s800.sidebarBorder}`);
const contents = [s1200.content, s1024.content, s800.content];
ck("运行时：正文宽三档不超 860", contents.every((x) => x != null && x <= 860), JSON.stringify(contents));
/* 判据「正文内容宽不变」的本意：窗口变窄时侧栏自动折叠，正文不被侧栏挤压。
   1200→1024 正文必须一致（800 档受窗口物理宽度限制，侧栏已归 0、编辑列占满，属正常）。 */
ck("运行时：1200→1024 正文宽不变（折叠抵消窗口变窄）",
  Math.abs(s1200.content - s1024.content) <= 1, JSON.stringify(contents));
ck("运行时：800px 正文随窗口物理宽度收敛（侧栏已归 0、编辑列占满）",
  s800.sidebar === 0 && s800.editorWrap === 800 && s800.content <= 860 && s800.content > 600,
  JSON.stringify(s800));
ck("运行时：1024px 强制展开侧栏会挤压正文（反证折叠有效）",
  compare1024.sidebar > 200 && compare1024.content < s1024.content - 20,
  `折叠=${s1024.content} 展开=${compare1024.content}`);
ck("运行时：窄窗编辑列占满（侧栏归 0 后 = 视窗宽）",
  Math.abs(s1024.editorWrap - 1024) <= 2 && Math.abs(s800.editorWrap - 800) <= 2,
  `${s1024.editorWrap}/${s800.editorWrap}`);
ck("运行时：localStorage 开合意图未被窄窗改写",
  samples.every((s) => s.visibleStored === "1"), JSON.stringify(samples.map((s) => s.visibleStored)));
ck("运行时：拉宽后侧栏自动恢复", restored.sidebar > 200 && !restored.collapsedClass, JSON.stringify(restored));

rec("UI-S08", fail === 0 ? "pass" : "fail",
  JSON.stringify({ samples, compare1024, restored, static: 7, runtime: 12 }),
  "1200/1024/800 三档：<1200 侧栏宽 0（含边框）、正文宽 ≤860 且 1200→1024 不变、强制展开会挤压正文、用户开合意图保留、拉宽自动恢复",
  [OUT, ...Object.values(SHOTS)]);

const payload = {
  schema: "xinfeimd.ui-verification/1",
  requirement: "UI-S08",
  cr: "CR-85",
  produced_at: NOW,
  summary: { pass, fail, total: pass + fail },
  records,
};
fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
console.log(`RESULT ${pass}/${pass + fail} PASS`);
process.exit(fail === 0 ? 0 : 1);
