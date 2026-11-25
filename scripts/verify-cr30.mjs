/* CR-30 文件树键盘导航 + 右键菜单验证（真实 Tauri 桌面窗口 WebView2 + CDP）
 * 前置：WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 pnpm tauri dev
 * 载体：真实桌面窗口，不启动浏览器。测试文件夹为 docs/benchmarks/tree-fixture。
 * 覆盖：方向键/Home/End 焦点导航、右键菜单 5 项、新建/重命名/删除(回收站)/复制路径、
 *       操作后整树重扫与磁盘一致。输出 ui-cr30-verification.json + 截图。
 */
import { writeFileSync, existsSync, readFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const ROOT = resolve("docs/benchmarks/tree-fixture");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../docs/benchmarks/ui-contrast/ui-cr30-verification.json");
const SHOT = join(dirname(OUT), "ui-cr30.png");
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
await send("Browser.enable").catch(() => {});
for (let i = 0; i < 60; i += 1) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name} :: ${detail}`); };

// 授予剪贴板权限（复制路径需要）
try {
  await send("Browser.grantPermissions", { origin: page.url.replace(/\/$/, ""), permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
} catch (e) { console.log("剪贴板授权跳过:", e.message); }

// 预设侧栏为 files + tree 视图并 reload，确保树视图挂载
await ev(`localStorage.setItem('xinfeimd-sidebar-view','files');localStorage.setItem('xinfeimd-file-style','tree');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
for (let i = 0; i < 60; i += 1) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }
await sleep(1000);

// 通过程序化入口加载 fixture（CDP 无法操作原生目录对话框）
await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(ROOT)}}))`);
for (let i = 0; i < 40; i += 1) {
  await sleep(200);
  if (await ev(`document.querySelectorAll('[data-tree-row]').length>=4`)) break;
}
await sleep(500);

// 1. 树加载成功
const rowCount = await ev(`document.querySelectorAll('[data-tree-row]').length`);
ck("文件树加载出节点", rowCount >= 3, `rows=${rowCount}`);
const rowPaths = await ev(`[...document.querySelectorAll('[data-tree-row]')].map(e=>e.getAttribute('data-tree-row'))`);
ck("树节点含 fixture 文件", rowPaths.some((p) => p && p.includes("alpha.md")) && rowPaths.some((p) => p && p.includes("beta.md")),
  `paths=${JSON.stringify(rowPaths.map((p)=>p?.split(/[\\/]/).pop()))}`);

// 2. 键盘导航：Home 到首行、ArrowDown 下移、ArrowUp 上移、End 末行
await ev(`document.querySelector('[data-tree-row]').focus()`);
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
await sleep(150);
let activeIdx = await ev(`[...document.querySelectorAll('[data-tree-row]')].indexOf(document.activeElement)`);
ck("ArrowDown 焦点下移一行", activeIdx === 1, `activeIdx=${activeIdx}`);
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowUp", code: "ArrowUp", windowsVirtualKeyCode: 38 });
await sleep(150);
activeIdx = await ev(`[...document.querySelectorAll('[data-tree-row]')].indexOf(document.activeElement)`);
ck("ArrowUp 焦点上移一行", activeIdx === 0, `activeIdx=${activeIdx}`);
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "End", code: "End", windowsVirtualKeyCode: 35 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "End", code: "End", windowsVirtualKeyCode: 35 });
await sleep(150);
activeIdx = await ev(`(()=>{const r=[...document.querySelectorAll('[data-tree-row]')];return r.indexOf(document.activeElement)})()`);
const lastIdx = await ev(`document.querySelectorAll('[data-tree-row]').length-1`);
ck("End 跳到末行", activeIdx === lastIdx, `activeIdx=${activeIdx} last=${lastIdx}`);
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Home", code: "Home", windowsVirtualKeyCode: 36 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Home", code: "Home", windowsVirtualKeyCode: 36 });
await sleep(150);
activeIdx = await ev(`[...document.querySelectorAll('[data-tree-row]')].indexOf(document.activeElement)`);
ck("Home 跳到首行", activeIdx === 0, `activeIdx=${activeIdx}`);

// 3. 右键菜单出现，含 5 项
// 用合成 contextmenu 事件触发（避免坐标依赖，验证菜单逻辑本身）
await ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('alpha.md'));e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200,clientY:200}));return true})()`);
await sleep(200);
const menuVisible = await ev(`!!document.querySelector('.tree-context-menu')`);
ck("右键菜单出现", menuVisible, `visible=${menuVisible}`);
const items = await ev(`[...document.querySelectorAll('.tree-context-menu .ctx-item')].map(e=>e.textContent.trim())`);
ck("右键菜单含 5 个操作项", items.length === 5 && items.some((t) => t.includes("新建文件")) && items.some((t) => t.includes("重命名")) && items.some((t) => t.includes("复制路径")) && items.some((t) => t.includes("删除")),
  `items=${JSON.stringify(items)}`);

// 4. 复制路径（写剪贴板，再读回校验）
await ev(`(()=>{[...document.querySelectorAll('.ctx-item')].find(e=>e.textContent.includes('复制路径')).click();return true})()`);
await sleep(300);
const clip = await ev(`navigator.clipboard.readText().catch(()=>'')`);
ck("复制路径写入剪贴板", String(clip).includes("alpha.md"), `clip=${clip}`);

// 5. 新建文件：右键根目录行 → 新建文件 → 输入名称 → 确定
await ev(`(()=>{const e=document.querySelector('[data-tree-row]');e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200,clientY:200}));return true})()`);
await sleep(150);
await ev(`(()=>{[...document.querySelectorAll('.ctx-item')].find(e=>e.textContent.includes('新建文件')).click();return true})()`);
await sleep(150);
await ev(`(()=>{const i=document.querySelector('.ctx-input');i.value='cr30-new.md';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
await ev(`(()=>{[...document.querySelectorAll('.ctx-btn')].find(e=>e.textContent.includes('确定')).click();return true})()`);
await sleep(600);
const created = existsSync(join(ROOT, "cr30-new.md"));
ck("新建文件落到磁盘", created, `exists=${created}`);
const createdInTree = await ev(`[...document.querySelectorAll('[data-tree-row]')].some(e=>e.getAttribute('data-tree-row').endsWith('cr30-new.md'))`);
ck("新建后整树重扫反映到视图", createdInTree, `inTree=${createdInTree}`);

// 6. 重命名：右键新文件 → 重命名 → 输入新名 → 确定
await ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('cr30-new.md'));e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200,clientY:200}));return true})()`);
await sleep(150);
await ev(`(()=>{[...document.querySelectorAll('.ctx-item')].find(e=>e.textContent.includes('重命名')).click();return true})()`);
await sleep(150);
await ev(`(()=>{const i=document.querySelector('.ctx-input');i.value='cr30-renamed.md';i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
await ev(`(()=>{[...document.querySelectorAll('.ctx-btn')].find(e=>e.textContent.includes('确定')).click();return true})()`);
await sleep(600);
const renamedOldGone = !existsSync(join(ROOT, "cr30-new.md"));
const renamedNewThere = existsSync(join(ROOT, "cr30-renamed.md"));
ck("重命名：旧名消失、新名落盘", renamedOldGone && renamedNewThere, `oldGone=${renamedOldGone} newThere=${renamedNewThere}`);

// 7. 删除到回收站：window.confirm 需自动确认，删除后磁盘文件消失
await ev(`window.confirm=()=>true;true`);
await ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('cr30-renamed.md'));e.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200,clientY:200}));return true})()`);
await sleep(150);
await ev(`(()=>{[...document.querySelectorAll('.ctx-item')].find(e=>e.textContent.includes('删除')).click();return true})()`);
await sleep(700);
const trashed = !existsSync(join(ROOT, "cr30-renamed.md"));
ck("删除后磁盘文件消失（移入回收站）", trashed, `exists=${!trashed ? "yes" : "no"}`);
const trashedInTree = await ev(`[...document.querySelectorAll('[data-tree-row]')].some(e=>e.getAttribute('data-tree-row').endsWith('cr30-renamed.md'))`);
ck("删除后视图同步移除节点", !trashedInTree, `stillInTree=${trashedInTree}`);

// 8. Tauri 桌面身份与原生菜单未受影响
const hasTauri = await ev(`'__TAURI_INTERNALS__' in window`);
ck("运行于真实 Tauri 桌面窗口", hasTauri, `hasTauri=${hasTauri}`);
const domMenu = await ev(`document.querySelectorAll('.menu-bar,.menu-group-btn').length`);
ck("未引入顶部 DOM 菜单（原生菜单不变）", domMenu === 0, `domMenu=${domMenu}`);

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) { writeFileSync(SHOT, Buffer.from(shot.data, "base64")); console.log(`截图: ${SHOT}`); }

const passed = checks.filter((c) => c.ok).length;
const result = {
  cr: "CR-30",
  meta: { source: "tauri-desktop-webview2-cdp", port: PORT, title: page.title, url: page.url, fixture: ROOT, capturedAt: new Date().toISOString() },
  total: checks.length,
  passed,
  checks,
  screenshot: SHOT,
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`\n=== CR-30 真实桌面窗口验证 ${passed}/${checks.length} PASS ===`);
ws.close();
process.exit(passed === checks.length ? 0 : 1);
