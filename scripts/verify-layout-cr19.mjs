/**
 * CR-19 布局实测（CR-20 修正下留白断言）：标题栏 24px / 底栏 30px 默认隐藏+hover /
 * 下留白 100px（github.css padding-bottom，CR-20 纠正 CR-19 的 70px 误判）/ 内容 860px / 侧栏贯穿全高。
 * 零依赖，Node >= 22 内置 WebSocket + fetch + Edge headless。
 */
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const PORT = Number(process.env.CR19_CDP_PORT || 9397);
const URL = "http://localhost:1420/";
const OUT_DIR = join(process.cwd(), "docs", "benchmarks", "ui-contrast");
mkdirSync(OUT_DIR, { recursive: true });
const OUT = join(OUT_DIR, "layout-cr19-verification.json");
const SHOT = join(OUT_DIR, "layout-cr19-after.png");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { spawn } = await import("node:child_process");
const edge = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].find(existsSync);
if (!edge) { console.error("未找到 Edge"); process.exit(3); }
const profile = join(process.env.TEMP || "/tmp", `edge-cr19-${Date.now()}-${PORT}`);
const child = spawn(edge, [
  "--headless=new", "--disable-gpu", `--user-data-dir=${profile}`,
  `--remote-debugging-port=${PORT}`, "--window-size=1280,800", URL,
], { stdio: "ignore" });
process.on("exit", () => { try { child.kill(); } catch {} });

let targets = null;
for (let i = 0; i < 50; i++) {
  await sleep(400);
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets?.length) break; } catch {}
}
if (!targets) { console.error("CDP 未就绪"); process.exit(3); }
const page = targets.find((t) => t.type === "page" && t.url?.startsWith("http://localhost"));
if (!page) { console.error("未找到 app target: " + targets.map((t) => t.url).join(", ")); process.exit(3); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
function send(method, params = {}) { const id = ++seq; return new Promise((res, rej) => { pending.set(id, (m) => m.error ? rej(new Error(m.error.message)) : res(m.result)); ws.send(JSON.stringify({ id, method, params })); }); }
async function ev(expression) { const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval 失败"); return r.result.value; }

await send("Page.enable"); await send("Runtime.enable");
for (let i = 0; i < 40; i++) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }
await sleep(600);

const measure = () => `(() => {
  const R=(s)=>{const el=document.querySelector(s);if(!el)return null;const r=el.getBoundingClientRect();const c=getComputedStyle(el);return {
    x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),
    left:Math.round(r.left),right:Math.round(r.right),top:Math.round(r.top),bottom:Math.round(r.bottom),
    opacity:c.opacity,display:c.display,padTop:c.paddingTop,padBottom:c.paddingBottom,maxWidth:c.maxWidth
  };};
  return {
    viewport:{w:innerWidth,h:innerHeight},
    app:R('.app'), titlebar:R('.title-bar'), sidebar:R('.sidebar'),
    editor:R('.editor-wrap'), milkdown:R('.milkdown-host'), statusbar:R('.status-bar'),
    appClass:document.querySelector('.app')?.className||'',
    statusTools:document.querySelectorAll('.status-tool').length,
  };
})()`;

const before = await ev(measure());

// 模拟鼠标移到窗口底部 20px，触发底栏浮现
await ev(`(() => {
  const app=document.querySelector('.app');
  app.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientY:innerHeight-12,clientX:innerWidth/2}));
  return app.className;
})()`);
await sleep(300);
const afterHover = await ev(measure());

// 截图（hover 态）
const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
if (shot?.data) writeFileSync(SHOT, Buffer.from(shot.data, "base64"));

const checks = [];
function ck(name, ok, detail) { checks.push({ name, ok, detail }); }
ck("DOM 标题栏已移除（CR-46）", !before.titlebar, `titlebar=${JSON.stringify(before.titlebar)}`);
ck("编辑区顶缘贴窗口内容区顶（无标题栏行）", Math.abs((before.editor?.y ?? -1) - (before.app?.y ?? -2)) <= 1, `editor.y=${before.editor?.y} app.y=${before.app?.y}`);
ck("底栏高30px", before.statusbar?.h === 30, `h=${before.statusbar?.h}`);
ck("底栏默认隐藏(opacity 0)", before.statusbar?.opacity === "0", `opacity=${before.statusbar?.opacity}`);
ck("底栏仅右侧(左边界=侧栏右缘)", Math.abs((before.statusbar?.left ?? -1) - (before.sidebar?.right ?? -2)) <= 1, `statusbar.left=${before.statusbar?.left} sidebar.right=${before.sidebar?.right}`);
ck("hover后底栏浮现(opacity 1)", afterHover.statusbar?.opacity === "1", `opacity=${afterHover.statusbar?.opacity}`);
ck("内容区下留白100px(CR-20)", before.milkdown?.padBottom === "100px", `padBottom=${before.milkdown?.padBottom}`);
ck("内容区上留白20px", before.milkdown?.padTop === "20px", `padTop=${before.milkdown?.padTop}`);
ck("内容最大宽860px", before.milkdown?.maxWidth === "860px", `maxWidth=${before.milkdown?.maxWidth}`);
ck("侧栏贯穿全高", before.sidebar?.h === before.app?.h, `sidebar.h=${before.sidebar?.h} app.h=${before.app?.h}`);
ck("底栏4个工具图标", before.statusTools === 4, `count=${before.statusTools}`);

const result = {
  meta: { cr: "CR-20（基于 CR-19 脚本，纠正下留白断言为 100px）", source: "app CDP headless", capturedAt: new Date().toISOString() },
  before, afterHover, checks,
  summary: { pass: checks.filter((c) => c.ok).length, total: checks.length },
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log("=== CR-20 实测（下留白纠正为 100px）===");
for (const c of checks) console.log(`${c.ok ? "PASS" : "FAIL"} ${c.name} — ${c.detail}`);
console.log(`汇总 ${result.summary.pass}/${result.summary.total}`);
try { ws.close(); } catch {}
process.exit(checks.every((c) => c.ok) ? 0 : 1);
