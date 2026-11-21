/**
 * 当前应用布局度量（与 Typora 真值同口径）
 * 前置：pnpm dev（http://localhost:1420）
 * 输出 docs/benchmarks/ui-contrast/app-layout.json
 */
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const APP_URL = process.env.MEASURE_URL || "http://localhost:1420/";
const DEBUG_PORT = Number(process.env.APP_CDP_PORT || 9363);
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "benchmarks", "ui-contrast");
const OUT = join(OUT_DIR, "app-layout.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT_DIR, { recursive: true });

const { spawn } = await import("node:child_process");
const edge = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].find(existsSync);
if (!edge) { console.error("no edge"); process.exit(3); }
const profile = join(process.env.TEMP || "/tmp", `edge-app-${Date.now()}`);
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

// 确保侧栏展开
await evalJS(`(() => { try { localStorage.setItem('xinfeimd-sidebar-visible','1'); } catch(e){} return 1; })()`);
await send("Page.reload");
for (let i = 0; i < 30; i++) { await sleep(300); if ((await evalJS(`document.readyState`)) === "complete") break; }
await sleep(500);

const R = `(el) => { if(!el) return null; const r=el.getBoundingClientRect(); const c=getComputedStyle(el); return {
  x:Math.round(r.x), y:Math.round(r.y), w:Math.round(r.width), h:Math.round(r.height),
  left:Math.round(r.left), right:Math.round(r.right), top:Math.round(r.top), bottom:Math.round(r.bottom),
  display:c.display, position:c.position, width:c.width, maxWidth:c.maxWidth, height:c.height,
  padding:c.padding, margin:c.margin, bg:c.backgroundColor, fontSize:c.fontSize, borderRadius:c.borderRadius
};}`;
const expr = `(() => { const R = ${R}; return {
  viewport:{w:innerWidth,h:innerHeight},
  app:R(document.querySelector('.app')),
  sidebar:R(document.querySelector('.sidebar')),
  editorWrap:R(document.querySelector('.editor-wrap')),
  host:R(document.querySelector('.milkdown-host')),
  statusBar:R(document.querySelector('.status-bar')),
  titlebar:R(document.querySelector('.titlebar, #top-titlebar')),
}; })()`;
const metrics = await evalJS(expr);
writeFileSync(OUT, JSON.stringify({ meta: { source: "current app headless", capturedAt: new Date().toISOString() }, metrics }, null, 2));
console.log(JSON.stringify(metrics, null, 2));
try { ws.close(); child.kill(); } catch {}
process.exit(0);
