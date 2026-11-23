/* CR-29 窗口控制按钮去重验证（真实 Tauri 桌面窗口 WebView2 + CDP，非浏览器代理）
 * 前置：以 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 启动 pnpm tauri dev
 * 覆盖：自绘最小化/最大化/关闭按钮已移除、文件名拖拽区保留、CR-28 柔和分界与
 *       24px 标题栏未被破坏、系统原生装饰与菜单仍可用。
 * 输出 ui-cr29-verification.json + 截图 ui-cr29.png。
 */
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../docs/benchmarks/ui-contrast/ui-cr29-verification.json");
const SHOT = join(dirname(OUT), "ui-cr29.png");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let targets;
for (let i = 0; i < 60; i += 1) {
  await sleep(300);
  try {
    targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    if (targets?.length) break;
  } catch {}
}
if (!targets?.length) { console.error(`未找到桌面窗口 CDP ${PORT}`); process.exit(3); }
const page = targets.find((t) => t.type === "page" && /^(http|tauri|file)/.test(t.url || "")) || targets.find((t) => t.type === "page");
console.log(`连上真实桌面窗口: ${page.title} | ${page.url}`);

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, to) => { ws.onopen = r; setTimeout(() => to(new Error("CDP 连接超时")), 10000); });
let seq = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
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
for (let i = 0; i < 60; i += 1) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }
await sleep(2000);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name} :: ${detail}`); };
const cs = (sel, prop) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e?getComputedStyle(e).getPropertyValue(${JSON.stringify(prop)}):null})()`);
const ipc = async (cmd) => {
  try {
    return await ev(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)}).then(v=>({ok:true,v})).catch(e=>({ok:false,err:String(e)}))`);
  } catch (e) { return { ok: false, err: String(e) }; }
};

// 1. 自绘窗口按钮已彻底移除（两套按钮并存是用户反馈的问题）
const controls = await ev(`document.querySelectorAll('.title-controls').length`);
const winBtns = await ev(`document.querySelectorAll('.win-btn,.win-close,[aria-label="最小化"],[aria-label="最大化"],[aria-label="关闭"]').length`);
ck("自绘按钮容器已移除", controls === 0, `titleControls=${controls}`);
ck("DOM 中无自绘窗口按钮", winBtns === 0, `winButtons=${winBtns}`);

// 2. 标题栏主体保留：文件名拖拽区 + 24px + CR-28 柔和分界
const hasName = await ev(`!!document.querySelector('.title-bar .title-name')`);
const hasDrag = await ev(`!!document.querySelector('.title-bar .title-drag[data-tauri-drag-region]')`);
ck("文件名显示保留", hasName, `hasName=${hasName}`);
ck("标题栏拖拽区保留", hasDrag, `hasDrag=${hasDrag}`);
const titleH = await cs(".title-bar", "height");
ck("标题栏高度仍为 24px", titleH === "24px", `height=${titleH}`);
const titleBorder = await cs(".title-bar", "border-bottom-width");
const titleShadow = await cs(".title-bar", "box-shadow");
ck("CR-39 分界线口径未被破坏（1px 细线、无阴影）", titleBorder === "1px" && (titleShadow === "none" || titleShadow === ""),
  `border=${titleBorder} shadow=${titleShadow}`);

// 3. 系统原生窗口装饰仍开启（唯一一套按钮的来源）
const decorated = await ipc("plugin:window|is_decorated");
ck("系统窗口装饰开启", decorated.ok && decorated.v === true, JSON.stringify(decorated));
for (const [cmd, label] of [["is_minimizable", "最小化"], ["is_maximizable", "最大化"], ["is_closable", "关闭"]]) {
  const r = await ipc(`plugin:window|${cmd}`);
  ck(`系统原生${label}按钮可用`, r.ok && r.v === true, JSON.stringify(r));
}

// 4. 原生菜单未被改动（DOM 工具区仍为 0）
const domMenu = await ev(`document.querySelectorAll('.menu-bar,.menu-group-btn,.menu-popup,[data-menu-id]').length`);
ck("DOM 顶部工具区元素数=0（原生菜单不变）", domMenu === 0, `domMenuCount=${domMenu}`);

// 5. Tauri 桌面身份
const hasTauri = await ev(`'__TAURI_INTERNALS__' in window`);
ck("运行于真实 Tauri 桌面窗口", hasTauri, `hasTauri=${hasTauri}`);

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) { writeFileSync(SHOT, Buffer.from(shot.data, "base64")); console.log(`截图: ${SHOT}`); }

const passed = checks.filter((c) => c.ok).length;
const result = {
  cr: "CR-29",
  meta: { source: "tauri-desktop-webview2-cdp", port: PORT, title: page.title, url: page.url, capturedAt: new Date().toISOString() },
  total: checks.length,
  passed,
  checks,
  screenshot: SHOT,
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`\n=== CR-29 真实桌面窗口验证 ${passed}/${checks.length} PASS ===`);
ws.close();
process.exit(passed === checks.length ? 0 : 1);
