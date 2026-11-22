/* Tauri 真实桌面窗口验证（WebView2 + CDP，非浏览器代理）
 * 前置：以 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 启动 pnpm tauri dev
 * 本脚本只连接已存在的桌面窗口，不启动任何浏览器。
 * 覆盖：编辑器实例可用性、渲染模式 Alt+↑/↓、撤销、边界、状态栏；并探测 Tauri IPC 原生菜单事件通路。
 * 输出 docs/benchmarks/ui-contrast/ui-tauri-window-verification.json + 截图
 */
import { existsSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../docs/benchmarks/ui-contrast/ui-tauri-window-verification.json");
const SHOT = join(dirname(OUT), "ui-tauri-window.png");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 连接真实 Tauri WebView2 的 CDP（不启动浏览器）----
let targets;
for (let i = 0; i < 60; i += 1) {
  await sleep(300);
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (targets?.length) break;
  } catch {}
}
if (!targets?.length) {
  console.error(`未找到 Tauri WebView2 调试端口 ${PORT}；请用 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=${PORT} 启动 pnpm tauri dev`);
  process.exit(3);
}
const page = targets.find((t) => t.type === "page" && /^(http|tauri|file)/.test(t.url || ""))
  || targets.find((t) => t.type === "page");
if (!page) { console.error("未找到页面 target: " + JSON.stringify(targets.map((t) => [t.type, t.url]))); process.exit(3); }
console.log(`连上真实桌面窗口: ${page.title} | ${page.url}`);

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, to) => { ws.onopen = r; setTimeout(() => to(new Error("CDP 连接超时")), 10000); });
let seq = 0;
const pending = new Map();
const consoleErrors = [];
const warnings = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.method === "Runtime.consoleAPICalled") {
    const text = m.params.args?.map((a) => a.value || a.description).join(" ") || "";
    if (m.params.type === "error") consoleErrors.push(text);
    if (m.params.type === "warning") warnings.push(text);
  }
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
const send = (method, params = {}) => {
  const id = ++seq;
  return new Promise((res, rej) => {
    pending.set(id, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
};
const ev = async (exp) => {
  const r = await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " :: " + JSON.stringify(r.result));
  return r.result?.value;
};
const key = async (keyName, code, vk, modifiers = 0) => {
  const base = { key: keyName, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
};
await send("Page.enable");
await send("Runtime.enable");
for (let i = 0; i < 60; i += 1) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }
await sleep(2000);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name} :: ${detail}`); };
const bodyText = () => ev(`document.querySelector('.ProseMirror').innerText.trim().replace(/\\n+/g,'|')`);
const getView = () => ev(`(()=>{
  const app=document.querySelector('#app')?.__vue_app__;let g=null;
  const walk=(c,d)=>{if(!c||d>30||g)return;const f=c.exposed?.getView||c.exposeProxy?.getView;if(typeof f==='function'){try{const v=f();if(v&&v.state)g=v}catch{}}walk(c.subTree,d+1);if(c.component)walk(c.component,d+1);if(Array.isArray(c.children))for(const ch of c.children)walk(ch.component||ch,d+1)};
  walk(app?._instance,0);
  return g?g.state.doc.toString():'no-view';
})()`);

// ---- 0) 桌面窗口身份：确认是 Tauri WebView2，不是 Edge 代理 ----
const tauriInfo = await ev(`(()=>({
  ua: navigator.userAgent.slice(0,120),
  hasTauri: !!(window.__TAURI_INTERNALS__ || window.__TAURI__),
  title: document.title,
  href: location.href,
}))()`);
ck("运行于 Tauri 桌面窗口", !!tauriInfo.hasTauri, `hasTauri=${tauriInfo.hasTauri} href=${tauriInfo.href} title=${tauriInfo.title}`);
ck("窗口加载本地应用页面", /^(http:\/\/localhost:1420|tauri:|file:)/.test(tauriInfo.href), `href=${tauriInfo.href}`);

// ---- 1) 编辑器真实挂载且实例可用 ----
ck("编辑器 DOM 挂载", (await ev(`document.querySelectorAll('.ProseMirror').length`)) >= 1, "ProseMirror DOM 存在");
const doc0 = await getView();
ck("编辑器 view 实例可用", doc0.startsWith("doc("), `doc=${doc0.slice(0, 80)}`);
ck("编辑器创建无 console.error", consoleErrors.length === 0, `errors=${JSON.stringify(consoleErrors).slice(0, 200)}`);

// ---- 2) 清空并输入三行 ----
await ev(`document.querySelector('.ProseMirror').focus()`);
await sleep(200);
await key("a", "KeyA", 65, 2);
await key("Backspace", "Backspace", 8);
await sleep(200);
ck("编辑器清空成功", (await bodyText()) === "", `cleared=${JSON.stringify(await bodyText())}`);
await send("Input.insertText", { text: "AAA" }); await key("Enter", "Enter", 13);
await send("Input.insertText", { text: "BBB" }); await key("Enter", "Enter", 13);
await send("Input.insertText", { text: "CCC" });
await sleep(500);
const before = await bodyText();
ck("三行文本输入成功", before === "AAA|BBB|CCC", `before=${JSON.stringify(before)}`);

// ---- 3) Alt+↑ 上移当前行(CCC) ----
await key("ArrowUp", "ArrowUp", 38, 1);
await sleep(400);
const afterUp = await bodyText();
ck("桌面窗口 Alt+↑ 上移行", afterUp === "AAA|CCC|BBB", `afterUp=${JSON.stringify(afterUp)}`);

// ---- 4) 撤销恢复 ----
await key("z", "KeyZ", 90, 2);
await sleep(400);
const afterUndo = await bodyText();
ck("撤销恢复原顺序", afterUndo === "AAA|BBB|CCC", `afterUndo=${JSON.stringify(afterUndo)}`);

// ---- 5) 边界：末行 Alt+↓ 无副作用 ----
await key("ArrowDown", "ArrowDown", 40, 1);
await sleep(300);
const afterDownBoundary = await bodyText();
ck("末行 Alt+↓ 边界无副作用", afterDownBoundary === "AAA|BBB|CCC", `afterDown=${JSON.stringify(afterDownBoundary)}`);

// ---- 6) 边界：首行 Alt+↑ 无副作用 ----
await ev(`(()=>{const el=document.querySelector('.ProseMirror');el.focus();const t=el.querySelector('p')?.firstChild;if(!t)return 0;const r=document.createRange();r.setStart(t,0);r.collapse(true);const s=window.getSelection();s.removeAllRanges();s.addRange(r);return 1})()`);
await sleep(200);
await key("ArrowUp", "ArrowUp", 38, 1);
await sleep(300);
const afterTopBoundary = await bodyText();
ck("首行 Alt+↑ 边界无副作用", afterTopBoundary === "AAA|BBB|CCC", `afterTop=${JSON.stringify(afterTopBoundary)}`);

// ---- 7) 中间行 Alt+↓ 下移 ----
await ev(`(()=>{const el=document.querySelector('.ProseMirror');el.focus();const ps=el.querySelectorAll('p');const t=ps[0]?.firstChild;if(!t)return 0;const r=document.createRange();r.setStart(t,0);r.collapse(true);const s=window.getSelection();s.removeAllRanges();s.addRange(r);return 1})()`);
await sleep(200);
await key("ArrowDown", "ArrowDown", 40, 1);
await sleep(300);
const afterDown = await bodyText();
ck("桌面窗口 Alt+↓ 下移行", afterDown === "BBB|AAA|CCC", `afterDown=${JSON.stringify(afterDown)}`);

// ---- 8) 状态栏字段与行列跟随 ----
const metrics = await ev(`document.querySelector('.status-metrics')?.textContent || ''`);
ck("状态栏行列字段存在", /\d+:\d+/.test(metrics), `metrics=${metrics}`);

// ---- 9) Tauri IPC 通路与原生菜单事件桥（真实桌面能力，浏览器代理无法覆盖）----
const ipcInfo = await ev(`(()=>{
  const t = window.__TAURI_INTERNALS__ || {};
  return {
    invoke: typeof t.invoke === 'function',
    transform: typeof t.transformCallback === 'function',
    currentWindow: !!(t.metadata && t.metadata.currentWindow),
  };
})()`);
ck("Tauri IPC 可用（真实桌面能力）", ipcInfo.invoke && ipcInfo.transform && ipcInfo.currentWindow,
  `invoke=${ipcInfo.invoke} transform=${ipcInfo.transform} currentWindow=${ipcInfo.currentWindow}`);

const sidebarBefore = await ev(`localStorage.getItem("xinfeimd-sidebar-visible")`);
const emitResult = await ev(`(async()=>{
  try {
    await window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "sidebar-command", payload: "view-sidebar" });
    return "OK";
  } catch (e) { return "ERR:" + e; }
})()`);
await sleep(400);
const sidebarAfter = await ev(`localStorage.getItem("xinfeimd-sidebar-visible")`);
ck("原生菜单 IPC 往返（侧栏显隐真实改变）", emitResult === "OK" && sidebarBefore !== sidebarAfter,
  `emit=${emitResult} ${sidebarBefore}->${sidebarAfter}`);
// 恢复原状态，避免验证改变用户窗口设置
await ev(`localStorage.setItem("xinfeimd-sidebar-visible", ${JSON.stringify(sidebarBefore ?? "1")})`);
await ev(`(async()=>{ await window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "sidebar-command", payload: "view-sidebar" }); })()`);
await sleep(300);
const sidebarRestored = await ev(`localStorage.getItem("xinfeimd-sidebar-visible")`);
ck("侧栏状态已恢复", sidebarRestored === sidebarBefore, `restored=${sidebarRestored}`);

const domMenuCount = await ev(`document.querySelectorAll('.menu-bar,.menu-group-btn,.menu-popup,[data-menu-id]').length`);
ck("DOM 顶部工具区元素数=0（原生菜单）", domMenuCount === 0, `domMenuCount=${domMenuCount}`);

// ---- 10) 无未接线告警 ----
const warnUnwired = warnings.filter((w) => w && w.includes("未接线"));
ck("无未接线命令告警", warnUnwired.length === 0, `warnCount=${warnUnwired.length}`);

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) writeFileSync(SHOT, Buffer.from(shot.data, "base64"));

const passed = checks.filter((c) => c.ok).length;
const result = {
  meta: {
    cr: "CR-25",
    source: "Tauri 2 desktop window (WebView2) + CDP",
    note: "直连真实桌面窗口的 WebView2 调试端口，未启动 Edge/Chrome 代理；按键由 CDP Input 注入到桌面窗口 WebView。",
    ua: tauriInfo.ua,
    capturedAt: new Date().toISOString(),
  },
  passed,
  total: checks.length,
  checks,
  consoleErrors,
  warnings,
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`\n=== Tauri 真实桌面窗口实测 ${passed}/${checks.length} PASS ===`);
try { ws.close(); } catch {}
process.exit(passed === checks.length ? 0 : 1);
