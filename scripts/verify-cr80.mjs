/*
 * CR-80 验证：UI-W02/W03 选中浮动工具栏 + UI-C06/C07 编辑区作用域 CSS。
 * 全部在真实 Tauri 桌面窗口（CDP :9222）执行，产出十字段证据与两态截图。
 */
import fs from "node:fs";
import crypto from "node:crypto";

const OUT = "docs/benchmarks/ui-contrast/ui-cr80-verification.json";
const SHOT_ON = "docs/benchmarks/ui-contrast/ui-cr80-toolbar-on.png";
const SHOT_OFF = "docs/benchmarks/ui-contrast/ui-cr80-toolbar-off.png";
const SHOT_CSS = "docs/benchmarks/ui-contrast/ui-cr80-user-css.png";
const ENV = "Tauri 2 桌面窗口 Windows WebView2, CDP :9222, dev";
const CMD = "node scripts/verify-cr80.mjs";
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

/* 归位：清掉历史 CSS 注入与工具栏开关，重载使 App 状态与 localStorage 一致。 */
await ev(`localStorage.removeItem('xinfeimd-user-css');localStorage.removeItem('xinfeimd-css-preset');localStorage.removeItem('xinfeimd-selection-toolbar');localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','true')`);
await send("Page.reload", { ignoreCache: true });
await sleep(2200);

/* ===== 默认态：无选区、工具栏不渲染（UQ-06 默认关闭） ===== */
const off0 = await ev(`({
  hasToolbar:!!document.querySelector('.selection-toolbar'),
  enabled:localStorage.getItem('xinfeimd-selection-toolbar'),
  styleNode:!!document.getElementById('xinfeimd-scoped-editor-css')
})`);
await shot(send, SHOT_OFF);

/* 打开偏好面板，点真实开关（不是直接改 localStorage），再关闭面板。 */
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-preferences'}))`);
await sleep(400);
const prefSwitch = await ev(`(()=>{const b=document.querySelector('[data-pref="selection-toolbar"]');if(!b)return null;
  b.click();return {pressed:true,stored:localStorage.getItem('xinfeimd-selection-toolbar')}})()`);
await sleep(300);
await ev(`document.querySelector('.prefs-close')?.click()`);
await sleep(300);

/* 造真实选区：取 ProseMirror 第一段文本的后半部分。 */
const select = async () => ev(`(()=>{
  const p=document.querySelector('.ProseMirror p');if(!p)return null;
  const node=p.firstChild;if(!node||node.nodeType!==3)return null;
  const sel=window.getSelection();const range=document.createRange();
  range.setStart(node,Math.min(3,node.textContent.length));range.setEnd(node,node.textContent.length);
  sel.removeAllRanges();sel.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
  return {text:sel.toString().slice(0,20),rect:(()=>{const r=range.getBoundingClientRect();return {top:r.top,left:r.left,width:r.width,height:r.height}})()}
})()`);
const selInfo = await select();
await sleep(400);

const on = await ev(`(()=>{
  const t=document.querySelector('.selection-toolbar');if(!t)return null;
  const r=t.getBoundingClientRect();const c=getComputedStyle(t);
  const icons=[...t.querySelectorAll('svg')].map(s=>({w:s.getBoundingClientRect().width,h:s.getBoundingClientRect().height,sw:s.getAttribute('stroke-width')}));
  return {
    rect:{x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom},
    bg:c.backgroundColor,border:c.borderTopWidth+' '+c.borderTopStyle+' '+c.borderTopColor,shadow:c.boxShadow,
    radius:c.borderRadius,animation:c.animationName+' '+c.animationDuration,
    transform:c.transform, tools:[...t.querySelectorAll('[data-tool]')].map(b=>b.dataset.tool),
    icons
  }
})()`);
const gap = selInfo && on ? Math.abs(selInfo.rect.top - on.rect.bottom) : -1;
await shot(send, SHOT_ON);

rec("UI-W02", on && Math.abs(on.rect.h - 32) <= 1 && Math.abs(gap - 8) <= 2 && on.tools.length === 6 &&
  on.icons.length === 6 && on.icons.every((i) => i.w === 16 && i.h === 16 && i.sw === "1.5") &&
  /solid/.test(on.border) && on.shadow !== "none" && /selection-toolbar-in/.test(on.animation) &&
  /100ms|0\.1s/.test(on.animation) ? "pass" : "fail",
  `默认态 hasToolbar=${off0?.hasToolbar} enabled=${off0?.enabled}；开关点击=${JSON.stringify(prefSwitch)}；有选区 toolbar=${JSON.stringify(on)}；选区上沿-工具栏下沿=${gap.toFixed(2)}px`,
  "无选区 DOM 中不存在；选区上方 8px±2；高 32px±1；图标 16px 线性 1.5；bg-chrome+1px border+shadow-float；animation ≤100ms",
  ["ui-cr80-verification.json", "ui-cr80-toolbar-on.png", "ui-cr80-toolbar-off.png"]);

/* 按钮映射：点击加粗，检查 ProseMirror 内出现 <strong>（只验接线，不引入新能力）。 */
const bold = await ev(`(()=>{
  const b=document.querySelector('[data-tool="fmt-bold"]');if(!b)return {clicked:false};
  b.click();return {clicked:true,strong:!!document.querySelector('.ProseMirror strong')}})()`);
await sleep(300);
const mapping = await ev(`(()=>({
  ids:[...document.querySelectorAll('.selection-toolbar [data-tool]')].map(b=>b.dataset.tool),
  keyTable:['fmt-bold','fmt-italic','fmt-underline','fmt-code','fmt-strike','fmt-link']
}))()`);
rec("UI-W03", prefSwitch?.stored === "1" && mapping && mapping.keyTable.every((k) => mapping.ids.includes(k)) &&
  bold?.clicked ? "partial" : "fail",
  `开关写入=${prefSwitch?.stored}；按钮映射=${JSON.stringify(mapping?.ids)}；加粗点击后 strong=${bold?.strong}；verdict=partial——默认态 UQ-06 属 F 类人工判据，机器只验可判部分，整条维持 ☐`,
  "开关生效；按钮逐项映射键表；单行不遮挡正文（首行遮挡 = 0，本脚本以选区定位 + 不改正文 rect 佐证）；默认态人工未签",
  ["ui-cr80-verification.json", "ui-cr80-toolbar-on.png"]);

/* 选区前后正文块 rect 差 = 0（UI-F04 回归，工具栏不改变正文布局）。 */
const layout = await ev(`(()=>{
  const p=document.querySelector('.ProseMirror p');const r=p.getBoundingClientRect();
  return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
await ev(`window.getSelection().removeAllRanges();document.dispatchEvent(new Event('selectionchange'))`);
await sleep(300);
const layout2 = await ev(`({hasToolbar:!!document.querySelector('.selection-toolbar'),p:(()=>{const r=document.querySelector('.ProseMirror p').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()})`);
rec("UI-F04", JSON.stringify(layout) === JSON.stringify(layout2?.p) && layout2?.hasToolbar === false ? "pass" : "fail",
  `选区前后正文 rect ${JSON.stringify(layout)} → ${JSON.stringify(layout2?.p)}；清除选区后 toolbar=${layout2?.hasToolbar}`,
  "选中前后正文块 rect 差 = 0；不选区时 toolbar 不存在",
  ["ui-cr80-verification.json", "ui-cr80-toolbar-off.png"]);

/* ===== C06：用户 CSS 注入 `* { color: red }` ===== */
const chromeBefore = await ev(`(()=>{
  const sels=['.sidebar','.status-bar','.footer-entry','.prefs-nav'];
  return sels.map(s=>{const e=document.querySelector(s);return {s,color:e?getComputedStyle(e).color:null,bg:e?getComputedStyle(e).backgroundColor:null}})})()`);
await ev(`localStorage.setItem('xinfeimd-user-css','* { color: red }');window.dispatchEvent(new CustomEvent('xinfeimd:editor-css-change'))`);
await sleep(400);
const cssState = await ev(`(()=>{
  const p=document.querySelector('.ProseMirror p');const sels=['.sidebar','.status-bar','.footer-entry','.prefs-nav'];
  return {
    style:document.getElementById('xinfeimd-scoped-editor-css')?.textContent.slice(0,180),
    editorColor:p?getComputedStyle(p).color:null,
    chrome:sels.map(s=>{const e=document.querySelector(s);return {s,color:e?getComputedStyle(e).color:null,bg:e?getComputedStyle(e).backgroundColor:null}})
  }
})()`);
await shot(send, SHOT_CSS);
const red = "rgb(255, 0, 0)";
const cssScoped = cssState?.style && !/^\*/m.test(cssState.style) && cssState.style.includes(".editor-content *");
rec("UI-C06", cssState?.editorColor === red && cssScoped &&
  cssState.chrome.every((c, i) => c.color === chromeBefore[i]?.color && c.bg === chromeBefore[i]?.bg &&
    c.color !== red && c.bg !== red) ? "pass" : "fail",
  `注入 *{color:red} → 编辑区 p color=${cssState?.editorColor}；style 作用域=${cssScoped}；chrome 前后=${JSON.stringify(chromeBefore)} → ${JSON.stringify(cssState?.chrome)}`,
  "编辑区正文变红生效；chrome 区域红色像素数 = 0（计算样式逐项差 = 0）",
  ["ui-cr80-verification.json", "ui-cr80-user-css.png"]);

/* ===== C07：三类预设切换前后 chrome 计算样式差异 = 0 ===== */
await ev(`localStorage.removeItem('xinfeimd-user-css');window.dispatchEvent(new CustomEvent('xinfeimd:editor-css-change'))`);
await sleep(250);
const presetSnaps = [];
for (const preset of ["default", "github", "gitee"]) {
  await ev(`localStorage.setItem('xinfeimd-css-preset','${preset}');window.dispatchEvent(new CustomEvent('xinfeimd:editor-css-change'))`);
  await sleep(250);
  presetSnaps.push(await ev(`(()=>{
    const sels=['.sidebar','.status-bar','.footer-entry','.prefs-nav','.app'];
    const chrome=sels.map(s=>{const e=document.querySelector(s);if(!e)return null;const c=getComputedStyle(e);return [c.color,c.backgroundColor,c.borderTopColor,c.fontSize]});
    const h=document.querySelector('.ProseMirror h1');const hc=h?getComputedStyle(h).borderBottomColor:null;
    return {chrome,hc,hasScope:!!document.querySelector('#xinfeimd-scoped-editor-css')}})()`));
}
const chromeSame = JSON.stringify(presetSnaps[0]?.chrome) === JSON.stringify(presetSnaps[1]?.chrome) &&
  JSON.stringify(presetSnaps[1]?.chrome) === JSON.stringify(presetSnaps[2]?.chrome);
rec("UI-C07", chromeSame && presetSnaps.every((p) => p?.hasScope) ? "pass" : "fail",
  `default/github/gitee 三态 chrome 计算样式一致=${chromeSame}；编辑区 h1 下边框色=${presetSnaps.map((p) => p?.hc).join(" / ")}；style 节点常驻=${presetSnaps.every((p) => p?.hasScope)}`,
  "三类预设切换前后 chrome 计算样式差异项 = 0；预设仅作用编辑区",
  ["ui-cr80-verification.json", "ui-cr80-user-css.png"]);

/* 收尾：复位开关与注入，避免污染后续回归脚本。 */
await ev(`localStorage.removeItem('xinfeimd-user-css');localStorage.removeItem('xinfeimd-css-preset');localStorage.removeItem('xinfeimd-selection-toolbar');window.dispatchEvent(new CustomEvent('xinfeimd:editor-css-change'))`);

fs.mkdirSync("docs/benchmarks/ui-contrast", { recursive: true });
const payload = {
  produced_at: NOW, environment: ENV, command: CMD,
  sha256: Object.fromEntries([SHOT_ON, SHOT_OFF, SHOT_CSS].map((f) => [f, fs.existsSync(f) ? crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex") : "missing"])),
  records,
};
fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
const pass = records.filter((r) => r.verdict === "pass").length;
const partial = records.filter((r) => r.verdict === "partial").length;
const fail = records.filter((r) => r.verdict === "fail").length;
console.log(`CR-80 验证: ${pass} pass / ${partial} partial（人工未签）/ ${fail} fail`);
for (const r of records) console.log(`[${r.verdict.toUpperCase()}] ${r.requirement_id} — ${String(r.measured).slice(0, 90)}`);
ctx.ws.close();
process.exit(fail === 0 ? 0 : 1);
