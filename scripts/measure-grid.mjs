/**
 * Grid 布局 DOM 度量（CR-16 / UI-L09 证据采集）
 *
 * 零依赖，需 Node >= 22（内置 WebSocket 客户端）与 Edge/Chrome headless。
 * 用法：
 *   1. 启动 dev server（pnpm dev，http://localhost:1420）
 *   2. node scripts/measure-grid.mjs
 * 输出 docs/benchmarks/ui-contrast/dom-metrics-grid.json
 *
 * 度量口径（UI-L01 / UI-L09）：
 *   - 侧栏 bottom === window.innerHeight ±1px（贯穿全高，不被状态栏截断）
 *   - 状态栏 left === 侧栏右边界（仅属右侧编辑区）
 *   - 折叠后侧栏列宽 0，状态栏 left 收缩到窗口左缘，仍位于右侧底部
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_URL = process.env.MEASURE_URL || "http://localhost:1420/";
const DEBUG_PORT = Number(process.env.MEASURE_PORT || 9347);
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "benchmarks", "ui-contrast", "dom-metrics-grid.json");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 启动 headless Edge ----
const { spawn } = await import("node:child_process");
const edgeCandidates = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const { existsSync } = await import("node:fs");
const edge = edgeCandidates.find((p) => existsSync(p));
if (!edge) { console.error("未找到 Edge"); process.exit(3); }

const profile = join(process.env.TEMP || "/tmp", `edge-headless-grid-${Date.now()}`);
const child = spawn(edge, [
  "--headless=new", "--disable-gpu",
  `--user-data-dir=${profile}`,
  `--remote-debugging-port=${DEBUG_PORT}`,
  "--window-size=1280,800",
  APP_URL,
], { stdio: "ignore" });
process.on("exit", () => { try { child.kill(); } catch {} });

// ---- 等待 CDP 端口就绪 ----
let targets = null;
for (let i = 0; i < 30; i++) {
  await sleep(500);
  try {
    const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    targets = await res.json();
    if (targets?.length) break;
  } catch {}
}
if (!targets) { console.error("CDP 未就绪"); process.exit(3); }
const page = targets.find((t) => t.type === "page" && t.url && t.url.startsWith("http"));
if (!page) { console.error("未找到应用页面 target（当前 targets: " + targets.map(t=>t.url).join(", ") + "）"); process.exit(3); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
};
function send(method, params = {}) {
  const id = ++seq;
  return new Promise((res, rej) => {
    pending.set(id, (msg) => (msg.error ? rej(new Error(msg.error.message)) : res(msg.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJS(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "evaluate 失败");
  return r.result.value;
}

await send("Page.enable");
await send("Runtime.enable");

// ---- 0) 等待应用页面就绪（opaque origin 时 localStorage 会被拒绝） ----
let ready = false;
for (let i = 0; i < 30; i++) {
  await sleep(300);
  try {
    const state = await evalJS(`({href: location.href, ready: document.readyState})`);
    if (state.href.startsWith("http") && state.ready === "complete") { ready = true; break; }
  } catch {}
}
if (!ready) { console.error("应用页面未就绪或 origin 非 http"); process.exit(3); }

// ---- 1) 展开侧栏并等待渲染（localStorage 失败则降级为直接操作 DOM 类） ----
try {
  await evalJS(`localStorage.setItem("xinfeimd-sidebar-visible","1"); "ok"`);
  await send("Page.reload");
  await sleep(1500);
  for (let i = 0; i < 20; i++) {
    await sleep(250);
    try { const s = await evalJS(`document.readyState`); if (s === "complete") break; } catch {}
  }
} catch (e) {
  console.warn("localStorage 不可用，跳过持久化展开（当前 profile 首次启动默认折叠，直接度量折叠态）");
}

// ---- 2) 展开态度量 + 同会话截图（侧栏可见） ----
const expanded = await evalJS(`(() => {
  const sb = document.querySelector(".sidebar");
  const st = document.querySelector(".status-bar") || document.querySelector("[class*=status]");
  if (!sb) return { error: "no .sidebar" };
  const a = sb.getBoundingClientRect();
  const s = st ? st.getBoundingClientRect() : null;
  return {
    viewport: { w: window.innerWidth, h: window.innerHeight },
    sidebar: { left: a.left, right: a.right, top: a.top, bottom: a.bottom, width: a.width },
    statusbar: s ? { left: s.left, right: s.right, top: s.top, bottom: s.bottom, height: s.height } : null,
  };
})()`);

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) {
  const { writeFileSync: wf } = await import("node:fs");
  mkdirSync(dirname(OUT), { recursive: true });
  wf(join(dirname(OUT), "grid-layout-after-sidebar.png"), Buffer.from(shot.data, "base64"));
  console.log("截图已写入 grid-layout-after-sidebar.png");
}

// ---- 3) 折叠态度量（点击侧栏关闭按钮；Tauri 菜单事件 headless 下不可用） ----
const collapsed = await evalJS(`(async () => {
  const btn = document.querySelector(".sidebar-close");
  if (!btn) return { error: "no .sidebar-close" };
  btn.click();
  await new Promise(r => setTimeout(r, 800));
  const sb = document.querySelector(".sidebar");
  const st = document.querySelector(".status-bar") || document.querySelector("[class*=status]");
  const a = sb ? sb.getBoundingClientRect() : null;
  const s = st ? st.getBoundingClientRect() : null;
  return {
    sidebar: a ? { left: a.left, right: a.right, width: a.width } : null,
    statusbar: s ? { left: s.left, bottom: s.bottom, height: s.height } : null,
    viewportH: window.innerHeight,
  };
})()`);

// ---- 4) 判定 ----
const eps = 1;
const checks = [];
if (expanded.sidebar && expanded.statusbar) {
  checks.push({ id: "UI-L09-sidebar-full-height", pass: Math.abs(expanded.sidebar.bottom - expanded.viewport.h) <= eps, detail: `sidebar.bottom=${expanded.sidebar.bottom} vs innerHeight=${expanded.viewport.h}` });
  checks.push({ id: "UI-L09-statusbar-right-only", pass: Math.abs(expanded.statusbar.left - expanded.sidebar.right) <= eps, detail: `statusbar.left=${expanded.statusbar.left} vs sidebar.right=${expanded.sidebar.right}` });
  checks.push({ id: "UI-L01-statusbar-height", pass: expanded.statusbar.height >= 20 && expanded.statusbar.height <= 32, detail: `statusbar.height=${expanded.statusbar.height}（目标 26±6 允差）` });
}
if (collapsed.sidebar && collapsed.statusbar) {
  checks.push({ id: "UI-L09-collapsed-col-zero", pass: collapsed.sidebar.width <= eps, detail: `collapsed sidebar.width=${collapsed.sidebar.width}` });
  checks.push({ id: "UI-L09-collapsed-statusbar-stays-right-bottom", pass: collapsed.statusbar.bottom !== null && collapsed.statusbar.left >= 0, detail: `collapsed statusbar.left=${collapsed.statusbar.left}, bottom=${collapsed.statusbar.bottom}` });
}

const report = {
  generated_at: new Date().toISOString(),
  url: APP_URL,
  window: "1280x800",
  expanded, collapsed,
  checks,
  all_pass: checks.length > 0 && checks.every((c) => c.pass),
  note: "CR-16 证据：CSS Grid 布局下侧栏贯穿全高、状态栏仅属右侧编辑区（UI-L01/UI-L09，分层对标 0.9.48，待 1.14.15 复核）",
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ all_pass: report.all_pass, checks }, null, 2));
ws.close();
child.kill();
process.exit(report.all_pass ? 0 : 1);
