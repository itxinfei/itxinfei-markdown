import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const PORT = 9381;
const URL = "http://localhost:1420/";
import { existsSync } from "node:fs";
const exe = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].find(existsSync);
const prof = join(process.env.TEMP || "/tmp", `edge-shot-${Date.now()}`);
const c = spawn(exe, ["--headless=new", "--disable-gpu", `--user-data-dir=${prof}`, `--remote-debugging-port=${PORT}`, "--window-size=1280,800", URL], { stdio: "ignore" });
process.on("exit", () => { try { c.kill(); } catch {} });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t = null;
for (let i = 0; i < 40; i++) { await sleep(500); try { t = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (t?.length) break; } catch {} }
if (!t) { console.error("CDP not ready"); process.exit(3); }
const p = t.find((x) => x.type === "page" && x.url?.startsWith("http"));
if (!p) { console.error("no page"); process.exit(3); }
const ws = new WebSocket(p.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let s = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => { const id = ++s; return new Promise((res, rej) => { pend.set(id, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id, method, params })); }); };
const ev = async (exp) => (await send("Runtime.evaluate", { expression: exp, returnByValue: true })).result.value;
await send("Page.enable"); await send("Runtime.enable");
for (let i = 0; i < 30; i++) { await sleep(300); if ((await ev("document.readyState")) === "complete") break; }
await ev(`(()=>{const b=document.querySelectorAll('.status-tool')[0]; if(b && document.querySelector('.sidebar')?.getBoundingClientRect().width<50) b.click(); return 1})()`);
await sleep(600);
const w = await ev(`Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().width||0)`);
console.log("sidebar width after toggle:", w);
const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) writeFileSync("docs/benchmarks/ui-contrast/layout-fix-expanded.png", Buffer.from(shot.data, "base64"));
try { ws.close(); c.kill(); } catch {}
process.exit(0);
