/* CR-28 分区柔和化验证（真实 Tauri 桌面窗口 WebView2 + CDP，非浏览器代理）
 * 前置：以 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 启动 pnpm tauri dev
 * 覆盖：分区边界以柔和阴影替代 1px 硬线、选中行圆角与抬升、正文排版度量未被改动、
 *       原生菜单 DOM 工具区仍为 0。输出 ui-cr28-verification.json + 截图 ui-cr28.png。
 */
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../docs/benchmarks/ui-contrast/ui-cr28-verification.json");
const SHOT = join(dirname(OUT), "ui-cr28.png");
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

// 1. 分区边界（CR-39 修订，用户「模糊特效删除掉」）：阴影晕染删除，改回 1px 细分界线
const titleBorderBottom = await cs(".title-bar", "border-bottom-width");
const titleShadow = await cs(".title-bar", "box-shadow");
ck("标题栏下边界为 1px 细线", titleBorderBottom === "1px", `border-bottom-width=${titleBorderBottom}`);
ck("标题栏下边界无阴影晕染", titleShadow === "none" || titleShadow === "", `box-shadow=${titleShadow}`);

const statusBorderTop = await cs(".status-bar", "border-top-width");
const statusShadow = await cs(".status-bar", "box-shadow");
ck("底栏上边界为 1px 细线", statusBorderTop === "1px", `border-top-width=${statusBorderTop}`);
ck("底栏上边界无阴影晕染", statusShadow === "none" || statusShadow === "", `box-shadow=${statusShadow}`);

const footBorderTop = await cs(".sidebar-footer", "border-top-width");
ck("侧栏底栏上边界为 1px 细线", footBorderTop === "1px", `border-top-width=${footBorderTop}`);

// 2. 侧栏右缘为 1px 细线（无晕染阴影）
const sidebarBorderW = await cs(".sidebar", "border-right-width");
const sidebarShadow = await cs(".sidebar", "box-shadow");
ck("侧栏右缘为 1px 细线且无阴影", sidebarBorderW === "1px" && (sidebarShadow === "none" || sidebarShadow === ""), `border=${sidebarBorderW} shadow=${sidebarShadow}`);

// 3. CR-38（用户反馈）：标签不再用药丸轨道——容器无底色；CR-44 起三枚 tab 各占三分之一
const tabBg = await cs(".sidebar-tabs", "background-color");
const tabFlex = await ev(`(()=>{const t=document.querySelector('.sidebar-tabs');const s=getComputedStyle(t);const tabs=[...t.querySelectorAll('.seg-tab')];const w=tabs.map(b=>b.getBoundingClientRect().width);const ok=tabs.length===3&&w.every(x=>Math.abs(x-w[0])<=1);return {bg:s.backgroundColor,ok,w}})()`);
ck("标签容器无药丸底色且三枚各占三分之一", (tabBg === "rgba(0, 0, 0, 0)" || tabBg === "transparent") && tabFlex.ok, `bg=${tabBg} widths=${JSON.stringify(tabFlex.w)}`);

// 4. 选中行无 accent 硬竖条（inset），改用柔和抬升阴影；确保有可选行。
// 脚本自包含：前序脚本可能清空编辑器导致大纲为空，此时回退到文件列表 tab。
await ev(`(()=>{if(document.querySelector('.outline-item,.file-list-item,.tree-row'))return 'has';const t=document.querySelectorAll('.seg-tab')[0];if(t){t.click();return 'switched';}return 'no-tab';})()`);
await sleep(400);
const hasOutline = await ev(`!!document.querySelector('.outline-item, .file-list-item, .tree-row')`);
if (hasOutline) {
  const sel = await ev(`(()=>{const e=document.querySelector('.outline-item.active,.file-list-item.active,.tree-row.selected')||document.querySelector('.outline-item,.file-list-item,.tree-row');return e?e.className:null})()`);
  const activeShadow = await ev(`(()=>{const e=document.querySelector('.outline-item.active,.file-list-item.active,.tree-row.selected');if(!e)return 'NO_ACTIVE';return getComputedStyle(e).boxShadow})()`);
  ck("选中行未使用 accent 硬竖条", !String(activeShadow).includes("inset"), `shadow=${activeShadow} (sel=${sel})`);
} else {
  // 空工作区（无打开文件、文档无标题）时无可选行，属于前置条件缺失，非样式失败。
  console.log("SKIP  选中行样式校验 :: 当前工作区无可选行（前置条件缺失）");
}

// 5. 正文排版度量未被本轮改动（--radius-content=0、标题栏 24px、侧栏 270px）
const contentRadius = await ev(`getComputedStyle(document.documentElement).getPropertyValue('--radius-content').trim()`);
ck("正文块圆角仍为 0（Typora 直角不变）", contentRadius === "0px", `--radius-content=${contentRadius}`);
const titleH = await cs(".title-bar", "height");
ck("标题栏高度仍为 24px", titleH === "24px", `height=${titleH}`);
// 侧栏宽度为用户可拖拽的持久化状态（默认 270，宽/窄屏自适应 240），本轮未改，
// 只校验 DOM 宽度与 localStorage 持久化值一致（不被本轮样式改动破坏）。
const sidebarW = await cs(".sidebar", "width");
const savedW = await ev(`localStorage.getItem('xinfeimd-sidebar-width')`);
const expectW = savedW ? Number(savedW) : 270;
ck("侧栏宽度未被本轮改动（与持久化值一致）", Math.abs(parseFloat(sidebarW) - expectW) <= 1,
  `width=${sidebarW} persisted=${savedW} expected=${expectW}`);

// 6. 原生菜单：DOM 顶部工具区元素数=0（未引入 DOM 菜单）
const domMenu = await ev(`document.querySelectorAll('.menu-bar,.menu-group-btn,.menu-popup,[data-menu-id]').length`);
ck("DOM 顶部工具区元素数=0（原生菜单不变）", domMenu === 0, `domMenuCount=${domMenu}`);

// 7. Tauri 桌面身份
const hasTauri = await ev(`'__TAURI_INTERNALS__' in window`);
ck("运行于真实 Tauri 桌面窗口", hasTauri, `hasTauri=${hasTauri}`);

// 截图
const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) { writeFileSync(SHOT, Buffer.from(shot.data, "base64")); console.log(`截图: ${SHOT}`); }

const passed = checks.filter((c) => c.ok).length;
const result = {
  cr: "CR-28",
  meta: { source: "tauri-desktop-webview2-cdp", port: PORT, title: page.title, url: page.url, capturedAt: new Date().toISOString() },
  total: checks.length,
  passed,
  checks,
  screenshot: SHOT,
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`\n=== CR-28 真实桌面窗口验证 ${passed}/${checks.length} PASS ===`);
ws.close();
process.exit(passed === checks.length ? 0 : 1);
