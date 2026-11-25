/* CR-23 实测：
 * 1) UI-L04 状态栏字段：编码/语法/字数/行列/光标位置
 * 2) UI-F10 侧栏底栏三入口：主页/设置/AI，键盘可达，点击有真实反馈
 * 3) T-030 源码模式 Alt+↓ 行交换（渲染模式依赖 view，headless 下另记限制）
 * 4) T-005 空栈 Ctrl+Shift+T 只给状态栏提示
 * 输出 docs/benchmarks/ui-contrast/ui-cr23-verification.json + 截图
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.CR23_CDP_PORT || 9412);
const APP = "http://localhost:1420/";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../docs/benchmarks/ui-contrast/ui-cr23-verification.json");
const SHOT = join(dirname(OUT), "ui-cr23-after.png");
mkdirSync(dirname(OUT), { recursive: true });

const edge = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].find(existsSync);
if (!edge) { console.error("未找到 Edge"); process.exit(3); }
const profile = join(process.env.TEMP || "/tmp", `edge-ui-cr23-${Date.now()}`);
const child = spawn(edge, ["--headless=new", "--disable-gpu", `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, "--window-size=1280,800", APP], { stdio: "ignore" });
process.on("exit", () => { try { child.kill(); } catch {} });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) {
  await sleep(300);
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets?.length) break; } catch {}
}
const page = targets?.find((t) => t.type === "page" && t.url?.startsWith("http")) || targets?.find((t) => t.type === "page");
if (!page) { console.error("未找到页面 target"); process.exit(3); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let seq = 0;
const pending = new Map();
const warnings = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "warning") {
    warnings.push(m.params.args?.map((a) => a.value || a.description).join(" "));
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
await send("Page.enable");
await send("Runtime.enable");
for (let i = 0; i < 40; i++) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }
await sleep(1200);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name} :: ${detail}`); };

// ---- 1) 状态栏字段 ----
const metrics = await ev(`document.querySelector('.status-metrics')?.textContent || ''`);
ck("状态栏含编码与换行", metrics.includes("UTF-8") && /LF|CRLF|CR/.test(metrics), `metrics=${metrics}`);
ck("状态栏含语法字段", metrics.includes("Markdown"), `metrics=${metrics}`);
ck("状态栏含字数与行列", /\d+\s*词/.test(metrics) && /\d+:\d+/.test(metrics), `metrics=${metrics}`);
ck("状态栏含光标位置", metrics.includes("光标"), `metrics=${metrics}`);
const statusHeight = await ev(`getComputedStyle(document.querySelector('.status-bar')).height`);
ck("状态栏高度=30px", statusHeight === "30px", `height=${statusHeight}`);

// ---- 2) 侧栏底栏入口 ----
const footerLabels = await ev(`Array.from(document.querySelectorAll('.sidebar-footer .footer-entry')).map(b=>b.textContent.trim()).join(',')`);
ck("侧栏底栏三入口=主页,设置,AI", footerLabels === "主页,设置,AI", `labels=${footerLabels}`);
const footerFocusable = await ev(`Array.from(document.querySelectorAll('.sidebar-footer .footer-entry')).every(b=>b.tagName==='BUTTON')`);
ck("底栏入口键盘可达(button)", footerFocusable, `focusable=${footerFocusable}`);

await ev(`document.querySelectorAll('.sidebar-footer .footer-entry')[1].click()`);
await sleep(150);
/* CR-36 起设置打开真实偏好模态（不再是状态提示）；CR-44 回归同步断言 */
const prefsOpen = await ev(`!!document.querySelector('.prefs-dialog')`);
ck("设置入口打开偏好模态", prefsOpen, `open=${prefsOpen}`);
await ev(`document.querySelector('.prefs-dialog .prefs-close')?.click()`);
await sleep(150);

await ev(`document.querySelectorAll('.sidebar-footer .footer-entry')[2].click()`);
await sleep(150);
const aiNotice = await ev(`document.querySelector('.status-note')?.textContent || ''`);
ck("AI入口默认离线提示", aiNotice.includes("AI 默认离线"), `notice=${aiNotice}`);

await ev(`document.querySelectorAll('.sidebar-footer .footer-entry')[0].click()`);
await sleep(300);
const homeOpened = await ev(`!!document.querySelector('.quick-open-mask')`);
ck("主页入口打开快速打开浮层", homeOpened, `quickOpen=${homeOpened}`);
await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
await sleep(200);

// ---- 3) T-005 空栈提示 ----
await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'t',ctrlKey:true,shiftKey:true,bubbles:true}))`);
await sleep(200);
const reopenNotice = await ev(`document.querySelector('.status-note')?.textContent || ''`);
ck("空栈重开只给状态提示", reopenNotice.includes("无最近关闭文件"), `notice=${reopenNotice}`);

// ---- 4) T-030 源码模式 Alt+↓ ----
await ev(`document.querySelectorAll('.status-tool')[1].click()`);
await sleep(350);
const hasTextarea = await ev(`!!document.querySelector('.source-editor')`);
ck("源码模式 textarea 存在", hasTextarea, `hasTextarea=${hasTextarea}`);
if (hasTextarea) {
  await ev(`(()=>{const ta=document.querySelector('.source-editor');const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;set.call(ta,'# A\\n# B\\n# C');ta.dispatchEvent(new Event('input',{bubbles:true}));ta.setSelectionRange(0,0);return 1})()`);
  await sleep(150);
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true}))`);
  await sleep(250);
  const moved = await ev(`document.querySelector('.source-editor').value`);
  ck("Alt+↓ 交换源码相邻行", moved === "# B\n# A\n# C", `value=${JSON.stringify(moved)}`);
}

// ---- 5) 无未接线告警 ----
const warnUnwired = warnings.filter((w) => w && w.includes("未接线"));
ck("无未接线命令告警", warnUnwired.length === 0, `warnCount=${warnUnwired.length}`);

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) writeFileSync(SHOT, Buffer.from(shot.data, "base64"));

const passed = checks.filter((c) => c.ok).length;
const result = {
  meta: { cr: "CR-23", source: "app CDP headless", capturedAt: new Date().toISOString() },
  limitations: [
    "headless 下 getEditorView() 为 null，渲染模式 Alt+↑/↓ 与真实文件重开流程未覆盖；需真实 Tauri 窗口证据。",
    "编码字段按 read_text_file 的 UTF-8 实现事实展示；GBK 解码需后端改造，本批未实现。",
  ],
  passed,
  total: checks.length,
  checks,
  warnings,
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`\n=== CR-23 实测 ${passed}/${checks.length} PASS ===`);
try { ws.close(); child.kill(); } catch {}
process.exit(passed === checks.length ? 0 : 1);
