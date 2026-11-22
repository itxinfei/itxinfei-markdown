/* CR-24 真实渲染窗口验证（headed Edge 加载 Vite dev server）
 * 覆盖 headless 未验证的渲染模式 Alt+↑/↓、撤销链路，以及编辑器实例可用性。
 * 用 CDP Input 事件模拟真实按键，ProseMirror 编辑器真实挂载。
 * 输出 docs/benchmarks/ui-contrast/ui-cr23-realtime-verification.json + 截图
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.CR23_REALTIME_CDP_PORT || 9413);
const APP = "http://localhost:1420/";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../docs/benchmarks/ui-contrast/ui-cr23-realtime-verification.json");
const SHOT = join(dirname(OUT), "ui-cr23-realtime.png");
mkdirSync(dirname(OUT), { recursive: true });

const edge = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].find(existsSync);
if (!edge) { console.error("未找到 Edge"); process.exit(3); }
const profile = join(process.env.TEMP || "/tmp", `edge-cr23-realtime-${Date.now()}`);
const child = spawn(edge, [
  "--no-first-run",
  "--disable-features=msEdgeSidebarV2",
  `--user-data-dir=${profile}`,
  `--remote-debugging-port=${PORT}`,
  "--window-size=1280,860",
  "--window-position=40,40",
  APP,
], { stdio: "ignore" });
process.on("exit", () => { try { child.kill(); } catch {} });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 60; i += 1) {
  await sleep(300);
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets?.length) break; } catch {}
}
const page = targets?.find((t) => t.type === "page" && t.url?.startsWith("http")) || targets?.find((t) => t.type === "page");
if (!page) { console.error("未找到页面 target"); process.exit(3); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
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

// ---- 0) 编辑器真实挂载且实例可用（CR-24 修复核心）----
ck("渲染模式编辑器挂载", (await ev(`document.querySelectorAll('.ProseMirror').length`)) >= 1, "ProseMirror DOM 存在");
ck("编辑器 view 实例可用(get() 非 null)", !!(await getView()).startsWith("doc("), `doc=${(await getView()).slice(0, 80)}`);
ck("编辑器创建无 console.error", consoleErrors.length === 0, `errors=${JSON.stringify(consoleErrors).slice(0, 200)}`);

// 聚焦并清空默认内容
await ev(`document.querySelector('.ProseMirror').focus()`);
await sleep(200);
await key("a", "KeyA", 65, 2);
await key("Backspace", "Backspace", 8);
await sleep(200);
ck("编辑器清空成功", (await bodyText()) === "", `cleared=${JSON.stringify(await bodyText())}`);

// ---- 1) 输入三行文本 ----
await send("Input.insertText", { text: "AAA" }); await key("Enter", "Enter", 13);
await send("Input.insertText", { text: "BBB" }); await key("Enter", "Enter", 13);
await send("Input.insertText", { text: "CCC" });
await sleep(500);
const before = await bodyText();
ck("三行文本输入成功", before === "AAA|BBB|CCC", `before=${JSON.stringify(before)}`);

// ---- 2) Alt+↑ 上移当前行(CCC) ----
await key("ArrowUp", "ArrowUp", 38, 1);
await sleep(400);
const afterUp = await bodyText();
ck("渲染模式 Alt+↑ 上移行", afterUp === "AAA|CCC|BBB", `afterUp=${JSON.stringify(afterUp)}`);

// ---- 3) 撤销恢复 ----
await key("z", "KeyZ", 90, 2);
await sleep(400);
const afterUndo = await bodyText();
ck("撤销恢复原顺序", afterUndo === "AAA|BBB|CCC", `afterUndo=${JSON.stringify(afterUndo)}`);

// ---- 4) Alt+↓ 下移当前行(CCC 在末行，边界无副作用) ----
await key("ArrowDown", "ArrowDown", 40, 1);
await sleep(300);
const afterDownBoundary = await bodyText();
ck("末行 Alt+↓ 边界无副作用", afterDownBoundary === "AAA|BBB|CCC", `afterDown=${JSON.stringify(afterDownBoundary)}`);

// ---- 5) 首行 Alt+↑ 边界无副作用 ----
await ev(`(()=>{const el=document.querySelector('.ProseMirror');el.focus();const t=el.querySelector('p')?.firstChild;if(!t)return 0;const r=document.createRange();r.setStart(t,0);r.collapse(true);const s=window.getSelection();s.removeAllRanges();s.addRange(r);return 1})()`);
await sleep(200);
await key("ArrowUp", "ArrowUp", 38, 1);
await sleep(300);
const afterTopBoundary = await bodyText();
ck("首行 Alt+↑ 边界无副作用", afterTopBoundary === "AAA|BBB|CCC", `afterTop=${JSON.stringify(afterTopBoundary)}`);

// ---- 6) 中间行 Alt+↓ 下移 ----
await ev(`(()=>{const el=document.querySelector('.ProseMirror');el.focus();const ps=el.querySelectorAll('p');const t=ps[0]?.firstChild;if(!t)return 0;const r=document.createRange();r.setStart(t,0);r.collapse(true);const s=window.getSelection();s.removeAllRanges();s.addRange(r);return 1})()`);
await sleep(200);
await key("ArrowDown", "ArrowDown", 40, 1);
await sleep(300);
const afterDown = await bodyText();
ck("渲染模式 Alt+↓ 下移行", afterDown === "BBB|AAA|CCC", `afterDown=${JSON.stringify(afterDown)}`);

// ---- 7) 状态栏行列跟随 ----
const metrics = await ev(`document.querySelector('.status-metrics')?.textContent || ''`);
ck("状态栏行列字段存在", /\d+:\d+/.test(metrics), `metrics=${metrics}`);

// ---- 8) 无未接线告警 ----
const warnUnwired = warnings.filter((w) => w && w.includes("未接线"));
ck("无未接线命令告警", warnUnwired.length === 0, `warnCount=${warnUnwired.length}`);

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) writeFileSync(SHOT, Buffer.from(shot.data, "base64"));

const passed = checks.filter((c) => c.ok).length;
const result = {
  meta: { cr: "CR-24", source: "headed Edge + CDP Input (real ProseMirror)", capturedAt: new Date().toISOString() },
  fixes: [
    "CR-24: customMarks 组合插件整体展开 [schemaCtx, plugin]，修复 editor.create() 因 Context not found 而 reject、get() 恒 null 的既有缺陷。",
    "CR-24: moveSiblingBlock 修正顶层 depth=1 时 before(0) 抛错，改用 parentStart=0 + tr.mapping 跟踪位置。",
  ],
  limitations: [
    "headed Edge 加载 Vite dev server，非 Tauri WebView2；编辑器/快捷键链路等价，但原生菜单加速器与真实文件 I/O 未覆盖。",
  ],
  passed,
  total: checks.length,
  checks,
  consoleErrors,
  warnings,
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`\n=== CR-24 真实渲染实测 ${passed}/${checks.length} PASS ===`);
try { ws.close(); child.kill(); } catch {}
process.exit(passed === checks.length ? 0 : 1);
