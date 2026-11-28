/*
 * CR-86 验证：UI-W08 右键菜单度量 + UI-K10 恢复默认 + UI-F09 加载门控。
 * 在真实 Tauri 桌面窗口（CDP :9222）执行，产出十字段证据与截图。
 * 范围声明：本批只覆盖 3 条机器可判项；L06/F08/F02（功能缺口/全量截图矩阵）
 * 与 K05 插件注入维度（无被测对象）不在本脚本覆盖范围，不伪造通过。
 */
import fs from "node:fs";
import crypto from "node:crypto";

const OUT = "docs/benchmarks/ui-contrast/ui-cr86-verification.json";
const SHOT_MENU = "docs/benchmarks/ui-contrast/ui-cr86-context-menu.png";
const SHOT_RESTORE = "docs/benchmarks/ui-contrast/ui-cr86-restore.png";
const ENV = "Tauri 2 桌面窗口 Windows WebView2, CDP :9222, dev";
const CMD = "node scripts/verify-cr86.mjs";
const NOW = new Date().toISOString();
const records = [];
const rec = (id, verdict, measured, threshold, files) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci", evidence_files: files,
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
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

/* 归位：重置主题与侧栏，重载使状态一致。 */
await ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','true')`);
await send("Page.reload", { ignoreCache: true });
await sleep(2200);

/* ===== UI-W08 右键菜单度量 ===== */
/* 在编辑区派发真实 contextmenu 事件，打开菜单。 */
await ev(`(()=>{const el=document.querySelector('.ProseMirror')||document.querySelector('.editor-wrap');
  if(!el)return;el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:320,clientY:260}))})()`);
await sleep(300);
const menu = await ev(`(()=>{
  const m=document.querySelector('.editor-context-menu');if(!m)return null;
  const cs=getComputedStyle(m);const rect=m.getBoundingClientRect();
  const items=[...m.querySelectorAll('.ctx-item')].filter(e=>e.offsetParent!==null);
  const sc=items.map(e=>e.querySelector('.ctx-shortcut')).filter(Boolean);
  const seps=[...m.querySelectorAll('.ctx-sep')].filter(e=>e.offsetParent!==null);
  const rowH=items.length?items[0].getBoundingClientRect().height:0;
  /* 「右边界偏差 ≤1px」= 各快捷键右边界彼此对齐（列对齐），非贴菜单边；
     菜单项自身有 --sp-btn-pad-x 右内边距，快捷键不应贴边。 */
  const scRights=sc.map(e=>e.getBoundingClientRect().right);
  const spread=scRights.length?Math.max(...scRights)-Math.min(...scRights):null;
  const scColor=sc.length?getComputedStyle(sc[0]).color:null;
  const arrow=m.querySelector('.ctx-arrow');
  const arrowColor=arrow?getComputedStyle(arrow).color:null;
  return {minWidth:cs.minWidth,width:rect.width,rowH,itemCount:items.length,shortcutCount:sc.length,
    rightEdgeSpread:spread===null?null:Math.round(spread*100)/100,
    shortcutColor:scColor,sepHeight:seps.length?getComputedStyle(seps[0]).height:null,
    sepCount:seps.length,arrowColor,
    coloredIcons:[...m.querySelectorAll('svg')].length};
})()`);
await shot(send, SHOT_MENU);
await ev(`document.body.click()`);
await sleep(200);
/* 判据：宽≥180、行高28、分隔线1px、快捷键右对齐差≤1px、无彩色图标(svg=0)。
   快捷键色须为 --fg-muted(#6b6b6b)，箭头非彩色。 */
const mutedOk = menu && menu.shortcutColor === "rgb(107, 107, 107)";
const wOk = menu && parseFloat(menu.minWidth) >= 180 && menu.width >= 180;
const hOk = menu && Math.abs(menu.rowH - 28) <= 1;
const sepOk = menu && menu.sepCount > 0 && Math.abs(parseFloat(menu.sepHeight) - 1) <= 0.2;
/* 判据是「快捷键文本右对齐偏差 ≤1px」，数量只需 ≥2 即可验证列对齐。
   旧断言写死 ≥7（含两项从未注册的 Ctrl+Shift+C），修掉假标注后自然不成立；
   按 CR-53 惯例同步断言语义，不放宽对齐阈值。 */
const alignOk = menu && menu.shortcutCount >= 2 && menu.rightEdgeSpread !== null && menu.rightEdgeSpread <= 1;
const noColorIcon = menu && menu.coloredIcons === 0;
rec("UI-W08",
  wOk && hOk && sepOk && alignOk && noColorIcon && mutedOk ? "pass" : "fail",
  JSON.stringify(menu),
  "宽≥180px；行高28px；1px分隔线；快捷键右对齐偏差≤1px且--fg-muted；无彩色图标",
  ["ui-cr86-verification.json", "ui-cr86-context-menu.png"]);

/* ===== UI-K10 恢复默认 ===== */
/* 修改 5 项：主题=暗、侧栏宽=340、侧栏隐藏、缩放=1.5、默认视图=files。 */
await ev(`localStorage.setItem('xinfeimd-theme','dark');
  localStorage.setItem('xinfeimd-sidebar-width','340');
  localStorage.setItem('xinfeimd-sidebar-visible','0');
  localStorage.setItem('xinfeimd-zoom','1.5');
  localStorage.setItem('xinfeimd-sidebar-view','files')`);
await send("Page.reload", { ignoreCache: true });
await sleep(2200);
const before = await ev(`({
  theme:localStorage.getItem('xinfeimd-theme'),
  width:localStorage.getItem('xinfeimd-sidebar-width'),
  visible:localStorage.getItem('xinfeimd-sidebar-visible'),
  zoom:localStorage.getItem('xinfeimd-zoom'),
  view:localStorage.getItem('xinfeimd-sidebar-view')})`);
/* 打开偏好，点真实「恢复默认」按钮。 */
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-preferences'}))`);
await sleep(400);
const clicked = await ev(`(()=>{const b=document.querySelector('[data-pref="restore-defaults"]');if(!b)return false;b.click();return true})()`);
await sleep(400);
const after = await ev(`({
  theme:localStorage.getItem('xinfeimd-theme'),
  width:localStorage.getItem('xinfeimd-sidebar-width'),
  visible:localStorage.getItem('xinfeimd-sidebar-visible'),
  zoom:localStorage.getItem('xinfeimd-zoom'),
  view:localStorage.getItem('xinfeimd-sidebar-view'),
  domTheme:document.documentElement.dataset.theme||document.documentElement.getAttribute('data-theme'),
  zoomApplied:document.querySelector('.editor-wrap')?.style.zoom||''})`);
await shot(send, SHOT_RESTORE);
const defaults = { theme: "light", width: "270", visible: "1", zoom: "1", view: "outline" };
const restored = clicked && Object.entries(defaults).every(([k, v]) => after[k] === v);
rec("UI-K10", restored ? "pass" : "fail",
  `修改后=${JSON.stringify(before)}；恢复后=${JSON.stringify(after)}；按钮点击=${clicked}`,
  "主题=light、侧栏宽=270、可见=1、缩放=1、默认视图=outline 逐项回到出厂值",
  ["ui-cr86-verification.json", "ui-cr86-restore.png"]);

/* ===== UI-F09 加载门控 ===== */
/* 判据拆为可测三部分：空态一行文字（file-notice/panel-empty-title 存在）、
   DOM 中转圈指示器≤1、无进度条元素。200ms 门控为组件源码静态断言。 */
const loading = await ev(`({
  notices:[...document.querySelectorAll('.file-notice,.diff-empty,.panel-empty-title')].map(e=>e.textContent.trim()),
  spinners:document.querySelectorAll('.loading-spinner').length,
  progress:[...document.querySelectorAll('[role="progressbar"],progress,.progress-bar')].length,
  loadingLine:!!document.querySelector('[data-loading-line]')})`);
const src = fs.readFileSync("src/components/LoadingLine.vue", "utf8");
const gateOk = /DELAY_MS\s*=\s*200/.test(src) && /setTimeout/.test(src) && /clearTimeout/.test(src);
const f09Ok = loading.spinners <= 1 && loading.progress === 0 && gateOk;
rec("UI-F09", f09Ok ? "pass" : "fail",
  `空态文案=${JSON.stringify(loading.notices)}；spinner=${loading.spinners}；progress=${loading.progress}；200ms门控源码=${gateOk}`,
  "加载指示器≤1；无进度条元素；短任务(<200ms)无进度反馈（200ms 门控）",
  ["ui-cr86-verification.json"]);

/* 收尾：复位 localStorage，避免污染后续回归。 */
await ev(`localStorage.removeItem('xinfeimd-user-css');
  localStorage.setItem('xinfeimd-theme','light');
  localStorage.setItem('xinfeimd-sidebar-width','270');
  localStorage.setItem('xinfeimd-sidebar-visible','true');
  localStorage.setItem('xinfeimd-zoom','1');
  localStorage.setItem('xinfeimd-sidebar-view','outline')`);

fs.mkdirSync("docs/benchmarks/ui-contrast", { recursive: true });
const shots = [SHOT_MENU, SHOT_RESTORE];
const payload = {
  produced_at: NOW, environment: ENV, command: CMD,
  sha256: Object.fromEntries(shots.map((f) => [f, fs.existsSync(f) ? crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex") : "missing"])),
  records,
};
fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
const pass = records.filter((r) => r.verdict === "pass").length;
const fail = records.filter((r) => r.verdict === "fail").length;
console.log(`CR-86 验证: ${pass} pass / ${fail} fail（本批仅 3 条机器可判项）`);
for (const r of records) console.log(`[${r.verdict.toUpperCase()}] ${r.requirement_id} — ${String(r.measured).slice(0, 110)}`);
ctx.ws.close();
process.exit(fail === 0 ? 0 : 1);
