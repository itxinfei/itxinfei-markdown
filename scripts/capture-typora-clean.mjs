/**
 * Typora 0.9.x 干净视觉采集
 * 用 Edge headless 加载真实 window.html + 全部本地 CSS，
 * 注入规则隐藏因 file:// 缺 JS 而暴露的弹窗/对话框模板节点，
 * 填入示例正文，截默认态与侧栏固定态两张图作为布局复刻的视觉真值。
 *
 * 零依赖：Node >= 22 内置 WebSocket + fetch。
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const TYPORA_APP = "D:/Program Files/Typora/resources/app";
const PAGE_URL = `file:///${TYPORA_APP}/window.html`;
const PORT = Number(process.env.CLEAN_CDP_PORT || 9391);
const OUT_DIR = join(process.cwd(), "docs", "benchmarks", "ui-contrast");
const SHOT_DEFAULT = join(OUT_DIR, "typora-clean-default.png");
const SHOT_PINNED = join(OUT_DIR, "typora-clean-pinned.png");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT_DIR, { recursive: true });

const { spawn } = await import("node:child_process");
const edge = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => existsSync(p));
if (!edge) { console.error("未找到 Edge"); process.exit(3); }
const profile = join(process.env.TEMP || "/tmp", `edge-clean-${Date.now()}-${PORT}`);
const child = spawn(edge, [
  "--headless=new", "--disable-gpu", "--allow-file-access-from-files",
  `--user-data-dir=${profile}`,
  `--remote-debugging-port=${PORT}`,
  "--window-size=1280,800",
  PAGE_URL,
], { stdio: "ignore" });
process.on("exit", () => { try { child.kill(); } catch {} });

let targets = null;
for (let i = 0; i < 50; i++) {
  await sleep(400);
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets?.length) break; } catch {}
}
if (!targets) { console.error("CDP 未就绪"); process.exit(3); }
const page = targets.find((t) => t.type === "page" && t.url?.includes("window.html"));
if (!page) { console.error("未找到 target: " + targets.map((t) => t.url).join(", ")); process.exit(3); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
function send(method, params = {}) {
  const id = ++seq;
  return new Promise((res, rej) => { pending.set(id, (m) => m.error ? rej(new Error(m.error.message)) : res(m.result)); ws.send(JSON.stringify({ id, method, params })); });
}
async function ev(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "evaluate 失败");
  return r.result.value;
}

await send("Page.enable"); await send("Runtime.enable");
for (let i = 0; i < 40; i++) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }

// 注入 github 主题（typora:// 在 file:// 下无法加载）
const theme = readFileSync(join(TYPORA_APP, "style", "themes", "github.css"), "utf-8");
await ev(`(() => { let s=document.getElementById('__theme'); if(!s){s=document.createElement('style');s.id='__theme';document.head.appendChild(s);} s.textContent=${JSON.stringify(theme)}; return s.textContent.length })()`);

// 诊断：列出 body 直接子节点
const children = await ev(`Array.from(document.body.children).map(el=>({tag:el.tagName,id:el.id,cls:String(el.className||'').slice(0,50),disp:getComputedStyle(el).display,pos:getComputedStyle(el).position,z:getComputedStyle(el).zIndex,kids:el.children.length}))`);
console.log("=== body 直接子节点(前45) ===");
console.log(JSON.stringify(children.slice(0, 45), null, 1));

// 精准隐藏「未初始化 JS 暴露的弹窗模板」：按 id/class 语义匹配，保留所有骨架。
// Typora 0.9.x 弹窗普遍带 .modal / .dialog / *-dialog / megamenu / quick-open 等类名。
const hidden = await ev(`(() => {
  const out=[];
  const isTemplate = (el) => {
    const id = el.id || '';
    const cls = String(el.className || '');
    if (/dialog|modal|megamenu|quick-open|notification|contextmenu|dropdown|float-menu|source/i.test(id+' '+cls)) return true;
    // 无 id 且无 class 的裸 div，若含表单控件（输入框/按钮）则多半是弹窗模板
    if ((el.tagName==='DIV') && !id && !cls.trim() && el.querySelector('input,button')) return true;
    return false;
  };
  const all = Array.from(document.body.querySelectorAll('*'));
  for (const el of all) {
    if (isTemplate(el)) { el.style.setProperty('display','none','important'); out.push(el.id || String(el.className||'').slice(0,36) || el.tagName); }
  }
  // 强制显示真实底栏（默认 display:none）与标题栏，便于观察骨架
  const f = document.querySelector('footer');
  if (f) f.style.setProperty('display','flex','important');
  const t = document.getElementById('top-titlebar');
  if (t) t.style.removeProperty('display');
  return out;
})()`);
console.log("=== 已隐藏节点数 ===", hidden.length, "示例:", hidden.slice(0,12).join(" | "));

// 填入示例正文（github 主题样式）
await ev(`(() => {
  const w=document.getElementById('write'); if(!w) return false;
  w.innerHTML = [
    '<h1>布局复刻 · 视觉真值采集</h1>',
    '<p>这是用于观察 Typora 内容区宽度与留白的正文段落，包含一段普通的文字用来确认行高与字号。</p>',
    '<h2>二级标题</h2>',
    '<p>列表与引用测试：</p>',
    '<ul><li>第一项内容</li><li>第二项内容</li></ul>',
    '<blockquote><p>这是一段引用文字，用于观察引用块的左边框与底色。</p></blockquote>',
    '<pre><code class="language-js">const greeting = "hello typora";</code></pre>',
    '<p>行内 <code>code</code> 与 <strong>加粗</strong> 文本。</p>'
  ].join('');
  return true;
})()`);

await sleep(500);

// 默认态截图（侧栏隐藏）
const shot1 = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
if (shot1?.data) writeFileSync(SHOT_DEFAULT, Buffer.from(shot1.data, "base64"));
console.log("已保存", SHOT_DEFAULT);

// 固定侧栏态截图
await ev(`(() => { document.body.classList.add('pin-outline'); return document.body.className })()`);
await sleep(500);
const shot2 = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
if (shot2?.data) writeFileSync(SHOT_PINNED, Buffer.from(shot2.data, "base64"));
console.log("已保存", SHOT_PINNED);

try { ws.close(); } catch {}
process.exit(0);
