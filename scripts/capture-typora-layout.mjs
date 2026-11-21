/**
 * Typora 0.9.x 真实布局采集（file:// 加载安装目录 window.html + 真实 CSS）
 *
 * 零依赖，Node >= 22 内置 WebSocket + Edge/Chrome headless。
 * 用途：把 Typora 安装目录的真实 DOM 骨架与 CSS 在 headless 中渲染，
 * 度量侧栏 / 内容区 / footer / titlebar 的关键几何，并截图作为布局复刻真值。
 *
 * 采集口径：
 *   - 侧栏默认态（typora-node，不加 pin-outline）
 *   - 侧栏固定态（加 pin-outline，left:0）
 *   - #write 内容区 max-width / padding
 *   - footer 高度与左右图标区
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TYPORA_APP = "D:/Program Files/Typora/resources/app";
const PAGE_URL = `file:///${TYPORA_APP}/window.html`;
const DEBUG_PORT = Number(process.env.TYPORA_CDP_PORT || 9351);
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "benchmarks", "ui-contrast");
const OUT_JSON = join(OUT_DIR, "typora-0.9.48-layout.json");
const SHOT_DEFAULT = join(OUT_DIR, "typora-layout-default.png");
const SHOT_PIN = join(OUT_DIR, "typora-layout-pinned.png");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT_DIR, { recursive: true });

const { spawn } = await import("node:child_process");
const edgeCandidates = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];
const edge = edgeCandidates.find((p) => existsSync(p));
if (!edge) { console.error("未找到 Edge"); process.exit(3); }
const profile = join(process.env.TEMP || "/tmp", `edge-typora-${Date.now()}`);
const child = spawn(edge, [
  "--headless=new", "--disable-gpu", "--allow-file-access-from-files",
  `--user-data-dir=${profile}`,
  `--remote-debugging-port=${DEBUG_PORT}`,
  "--window-size=1280,800",
  PAGE_URL,
], { stdio: "ignore" });
process.on("exit", () => { try { child.kill(); } catch {} });

let targets = null;
for (let i = 0; i < 40; i++) {
  await sleep(500);
  try { targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json(); if (targets?.length) break; } catch {}
}
if (!targets) { console.error("CDP 未就绪"); process.exit(3); }
const page = targets.find((t) => t.type === "page" && t.url?.includes("window.html"));
if (!page) { console.error("未找到 Typora window.html target: " + targets.map(t=>t.url).join(", ")); process.exit(3); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
function send(method, params = {}) { const id = ++seq; return new Promise((res, rej) => { pending.set(id, (m) => m.error ? rej(new Error(m.error.message)) : res(m.result)); ws.send(JSON.stringify({ id, method, params })); }); }
async function evalJS(expression) { const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "evaluate 失败"); return r.result.value; }

await send("Page.enable"); await send("Runtime.enable");
for (let i = 0; i < 30; i++) { await sleep(300); if ((await evalJS(`document.readyState`)) === "complete") break; }

// 注入真实 github 主题（typora:// 协议在 file:// 下无法加载，用本地 github.css 替代）
const themeCss = readFileSync(join(TYPORA_APP, "style", "themes", "github.css"), "utf-8");
await evalJS(`(() => { let s = document.getElementById('__probe_theme'); if(!s){s=document.createElement('style');s.id='__probe_theme';document.head.appendChild(s);} s.textContent = ${JSON.stringify(themeCss)}; return s.textContent.length; })()`);
await sleep(400);

// 造一点内容到 #write，便于观察内容区留白
await evalJS(`(() => { const w = document.getElementById('write'); if(w){ w.innerHTML = '<h1>布局复刻验证</h1><p>这是一段正文，用于观察 Typora 内容区宽度与留白。</p><h2>小节</h2><p>列表与引用测试。</p>'; } return !!w; })()`);

const measureExpr = () => `(() => {
  const R = (el) => { if(!el) return null; const r = el.getBoundingClientRect(); const c = getComputedStyle(el); return {
    x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
    left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom),
    display: c.display, position: c.position, width: c.width, maxWidth: c.maxWidth, height: c.height,
    padding: c.padding, margin: c.margin, borderLeft: c.borderLeftWidth, bg: c.backgroundColor
  };};
  return {
    viewport: { w: innerWidth, h: innerHeight },
    bodyClass: document.body.className,
    sidebar: R(document.getElementById('typora-sidebar')),
    write: R(document.getElementById('write')),
    footer: R(document.querySelector('footer')),
    titlebar: R(document.getElementById('top-titlebar')),
    wordCount: R(document.getElementById('footer-word-count')),
    tabs: R(document.querySelector('.info-panel-tab-wrapper')),
    sidebarFooter: R(document.getElementById('ty-sidebar-footer')),
    sidebarContent: R(document.querySelector('.sidebar-content')),
  };
})()`;

const defaultMetrics = await evalJS(measureExpr());
const shot1 = await send("Page.captureScreenshot", { format: "png" });
if (shot1?.data) writeFileSync(SHOT_DEFAULT, Buffer.from(shot1.data, "base64"));

// 展开侧栏（Typora 用 pin-outline class 让侧栏 left:0，内容让位）
await evalJS(`(() => { document.body.classList.add('pin-outline'); return document.body.className; })()`);
await sleep(600);
const pinnedMetrics = await evalJS(measureExpr());
const shot2 = await send("Page.captureScreenshot", { format: "png" });
if (shot2?.data) writeFileSync(SHOT_PIN, Buffer.from(shot2.data, "base64"));

const result = {
  meta: { source: "Typora 0.9.48 window.html + local CSS (file://)", note: "0.9.x 布局骨架与 0.9.98 一致；file:// 下 typora:// 主题以本地 github.css 替代", capturedAt: new Date().toISOString() },
  default: defaultMetrics,
  pinned: pinnedMetrics,
};
writeFileSync(OUT_JSON, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ default: { sidebar: defaultMetrics.sidebar, write: defaultMetrics.write, footer: defaultMetrics.footer }, pinned: { sidebar: pinnedMetrics.sidebar, write: pinnedMetrics.write, footer: pinnedMetrics.footer } }, null, 2));
ws.close();
