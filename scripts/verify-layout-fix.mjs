/**
 * 布局复刻修正验证：几何对齐 Typora 真值 + 底栏图标真实功能
 * 前置：pnpm dev（http://localhost:1420）
 * 输出 docs/benchmarks/ui-contrast/layout-fix-verification.json + 截图
 */
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const APP_URL = process.env.MEASURE_URL || "http://localhost:1420/";
const DEBUG_PORT = Number(process.env.VERIFY_CDP_PORT || 9365);
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "benchmarks", "ui-contrast");
const OUT = join(OUT_DIR, "layout-fix-verification.json");
const SHOT = join(OUT_DIR, "layout-fix-after.png");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT_DIR, { recursive: true });

const { spawn } = await import("node:child_process");
const edge = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].find(existsSync);
if (!edge) { console.error("no edge"); process.exit(3); }
const profile = join(process.env.TEMP || "/tmp", `edge-verify-${Date.now()}`);
const child = spawn(edge, ["--headless=new", "--disable-gpu", `--user-data-dir=${profile}`, `--remote-debugging-port=${DEBUG_PORT}`, "--window-size=1280,800", APP_URL], { stdio: "ignore" });
process.on("exit", () => { try { child.kill(); } catch {} });

let targets = null;
for (let i = 0; i < 40; i++) { await sleep(500); try { targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json(); if (targets?.length) break; } catch {} }
if (!targets) { console.error("CDP not ready"); process.exit(3); }
const page = targets.find((t) => t.type === "page" && t.url?.startsWith("http"));
if (!page) { console.error("no app target"); process.exit(3); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
function send(method, params = {}) { const id = ++seq; return new Promise((res, rej) => { pending.set(id, (m) => m.error ? rej(new Error(m.error.message)) : res(m.result)); ws.send(JSON.stringify({ id, method, params })); }); }
async function evalJS(expression) { const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "evaluate fail"); return r.result.value; }
await send("Page.enable"); await send("Runtime.enable");
for (let i = 0; i < 30; i++) { await sleep(300); if ((await evalJS(`document.readyState`)) === "complete") break; }
await evalJS(`(() => { try { localStorage.setItem('xinfeimd-sidebar-visible','1'); } catch(e){} })()`);
await send("Page.reload");
for (let i = 0; i < 30; i++) { await sleep(300); if ((await evalJS(`document.readyState`)) === "complete") break; }
await sleep(500);

const R = `(el) => { if(!el) return null; const r=el.getBoundingClientRect(); const c=getComputedStyle(el); return {
  x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height),
  left:Math.round(r.left), top:Math.round(r.top), bottom:Math.round(r.bottom),
  padding:c.padding, maxWidth:c.maxWidth, fontSize:c.fontSize, borderRadius:c.borderRadius
};}`;
const geo = await evalJS(`(() => { const R=${R}; return {
  viewport:{w:innerWidth,h:innerHeight},
  sidebar:R(document.querySelector('.sidebar')),
  host:R(document.querySelector('.milkdown-host')),
  statusBar:R(document.querySelector('.status-bar')),
  tools:R(document.querySelector('.status-tools')),
  toolCount:document.querySelectorAll('.status-tool').length,
}; })()`);

// 截图
const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) writeFileSync(SHOT, Buffer.from(shot.data, "base64"));

// 点击测试：源码模式图标（第 2 个），验证是否真实切换
const before = await evalJS(`!!document.querySelector('.editor-wrap.is-source')`);
await evalJS(`document.querySelectorAll('.status-tool')[1].click()`);
await sleep(400);
const after = await evalJS(`!!document.querySelector('.editor-wrap.is-source')`);
// 再点一次还原
await evalJS(`document.querySelectorAll('.status-tool')[1].click()`);
await sleep(300);
const restored = await evalJS(`!!document.querySelector('.editor-wrap.is-source')`);

// 打字机图标（第 4 个）点击验证
const twBefore = await evalJS(`document.querySelector('.app')?.classList.contains('is-typewriter')`);
await evalJS(`document.querySelectorAll('.status-tool')[3].click()`);
await sleep(300);
const twAfter = await evalJS(`document.querySelector('.app')?.classList.contains('is-typewriter')`);
await evalJS(`document.querySelectorAll('.status-tool')[3].click()`);

const result = {
  meta: { source: "current app after layout fix", capturedAt: new Date().toISOString() },
  geometry: geo,
  truth: { statusBarH: 50, contentPadTop: "20px", contentPadBottom: "100px", contentMaxW: "860px", toolCount: 4 },
  checks: {
    statusBar50: geo.statusBar?.h === 50,
    padTop20: geo.host?.padding?.startsWith("20px"),
    padBottom100: geo.host?.padding?.includes("100px"),
    maxW860: geo.host?.maxWidth === "860px",
    fourTools: geo.toolCount === 4,
    sourceToggle: before === false && after === true && restored === false,
    typewriterToggle: twBefore === false && twAfter === true,
  },
  clickStates: { before, after, restored, twBefore, twAfter },
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
try { ws.close(); child.kill(); } catch {}
process.exit(0);
