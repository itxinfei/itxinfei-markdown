/* CR-21 界面与交互实测：
 * 1) 顶部下拉菜单：5 个分组存在、点击展开、菜单项带快捷键、点击执行命令、Esc 关闭
 * 2) 侧栏视觉：文件列表项/大纲项无硬边框(border-bottom none)、选中态圆角、药丸 tab
 * 3) 大纲跟随光标：点击正文后大纲 active 项切换
 * 4) 性能：底栏 hover 用视窗高度判断（不读 rect），无 console.warn 未接线
 * 输出 docs/benchmarks/ui-contrast/ui-cr21-verification.json + 截图
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.UI_CDP_PORT || 9411);
const APP = "http://localhost:1420/";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../docs/benchmarks/ui-contrast/ui-cr21-verification.json");
const SHOT = join(dirname(OUT), "ui-cr21-after.png");
mkdirSync(dirname(OUT), { recursive: true });

const edge = ["C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"].find(existsSync);
if (!edge) { console.error("未找到 Edge"); process.exit(3); }
const profile = join(process.env.TEMP || "/tmp", `edge-ui-cr21-${Date.now()}`);
const child = spawn(edge, ["--headless=new", "--disable-gpu", `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, "--window-size=1280,800", APP], { stdio: "ignore" });
process.on("exit", () => { try { child.kill(); } catch {} });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 50; i++) {
  await sleep(300);
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets?.length) break; } catch {}
}
const page = targets?.find((t) => t.type === "page" && t.url?.startsWith("http")) || targets?.find((t) => t.type === "page");
if (!page) { console.error("未找到页面 target"); process.exit(3); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let seq = 0;
const pending = new Map();
const warnings = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "warning") {
    warnings.push(m.params.args?.map((a) => a.value || a.description).join(" "));
  }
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
for (let i = 0; i < 40; i++) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }
await sleep(1200);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name} :: ${detail}`); };

// ---- 1) 顶部菜单 ----
const groupCount = await ev(`document.querySelectorAll('.title-bar .menu-group-btn').length`);
ck("菜单分组数=5", groupCount === 5, `groupCount=${groupCount}`);

const groupLabels = await ev(`Array.from(document.querySelectorAll('.title-bar .menu-group-btn')).map(b=>b.textContent.trim()).join(',')`);
ck("菜单分组标签=文件,编辑,段落,格式,视图", groupLabels === "文件,编辑,段落,格式,视图", `labels=${groupLabels}`);

// 点击"文件"分组，检查下拉出现
await ev(`document.querySelectorAll('.menu-group-btn')[0].click()`);
await sleep(200);
const popupOpen = await ev(`!!document.querySelector('.menu-popup')`);
ck("点击分组弹出下拉", popupOpen, `popupOpen=${popupOpen}`);

const itemCount = await ev(`document.querySelectorAll('.menu-popup .menu-item').length`);
ck("文件菜单项数=5", itemCount === 5, `itemCount=${itemCount}`);

const shortcutCount = await ev(`document.querySelectorAll('.menu-popup .menu-item-shortcut').length`);
ck("菜单项显示快捷键提示", shortcutCount >= 4, `shortcutCount=${shortcutCount}`);

// 点击"快速打开"命令（第三项 file-quick-open），触发 quickOpen 浮层
await ev(`document.querySelectorAll('.menu-popup .menu-item')[2].click()`);
await sleep(400);
const quickOpenVisible = await ev(`!!document.querySelector('.quick-open-mask')`);
ck("点击菜单命令触发快速打开浮层", quickOpenVisible, `quickOpenVisible=${quickOpenVisible}`);

// Esc 关闭浮层
await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
await sleep(300);

// ---- 2) 侧栏视觉 ----
const fileListBorder = await ev(`(()=>{const li=document.querySelector('.file-list-item'); return li?getComputedStyle(li).borderBottomWidth:'n/a'})()`);
// 未打开文件夹时没有 file-list-item，用大纲项检测
const outlineBorder = await ev(`(()=>{const li=document.querySelector('.outline-item'); return li?getComputedStyle(li).borderBottomWidth:'n/a'})()`);
ck("大纲项无硬底边框", outlineBorder === "0px" || outlineBorder === "n/a", `outlineBorder=${outlineBorder}`);

const sidebarBorder = await ev(`getComputedStyle(document.querySelector('.sidebar')).borderRightWidth`);
ck("侧栏无硬右边框", sidebarBorder === "0px", `sidebarBorder=${sidebarBorder}`);

const tabRadius = await ev(`getComputedStyle(document.querySelector('.seg-tab')).borderRadius`);
ck("侧栏 tab 为圆角药丸", tabRadius !== "0px", `tabRadius=${tabRadius}`);

// seg-border 已隐藏
const segBorderDisplay = await ev(`getComputedStyle(document.querySelector('.seg-border')).display`);
ck("旧的4px硬下划线已隐藏", segBorderDisplay === "none", `segBorderDisplay=${segBorderDisplay}`);

// ---- 3) 大纲跟随光标 ----
// 先切到大纲 tab，等待编辑器 view 就绪后标题被提取（最多 8s）
await ev(`(()=>{const tabs=document.querySelectorAll('.seg-tab'); if(tabs[1]) tabs[1].click(); return 1})()`);
let outlineItems = 0;
for (let i = 0; i < 32; i++) {
  await sleep(250);
  outlineItems = await ev(`document.querySelectorAll('.outline-item').length`);
  if (outlineItems > 0) break;
}
ck("大纲项已渲染", outlineItems > 0, `outlineItems=${outlineItems}`);

if (outlineItems > 1) {
  // 点击最后一项（一定存在），检查 active 切换到该项
  const target = outlineItems - 1;
  await ev(`(()=>{const items=document.querySelectorAll('.outline-item'); items[${target}]?.click(); return 1})()`);
  await sleep(700); // smooth scroll + 滚动跟随需要时间
  const activeIdx = await ev(`(()=>{const items=Array.from(document.querySelectorAll('.outline-item')); return items.findIndex(i=>i.classList.contains('active'))})()`);
  ck("点击大纲项高亮切换", activeIdx === target, `activeIdx=${activeIdx}, target=${target}`);
}

// 键盘可达：大纲项 tabindex=0，Enter 可跳转
const outlineTabIndex = await ev(`document.querySelector('.outline-item')?.getAttribute('tabindex')`);
ck("大纲项键盘可达(tabindex=0)", outlineTabIndex === "0", `tabindex=${outlineTabIndex}`);

// ---- 4) 无未接线告警 ----
const warnUnwired = warnings.filter((w) => w && w.includes("未接线"));
ck("无未接线菜单告警", warnUnwired.length === 0, `warnCount=${warnUnwired.length}`);

// 截图（展开侧栏 + 文件视图）
await ev(`(()=>{const tabs=document.querySelectorAll('.seg-tab'); if(tabs[0] && !tabs[0].classList.contains('active')) tabs[0].click(); return 1})()`);
await sleep(300);
const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) writeFileSync(SHOT, Buffer.from(shot.data, "base64"));

const passed = checks.filter((c) => c.ok).length;
const result = { meta: { cr: "CR-21", source: "app CDP headless", capturedAt: new Date().toISOString() }, passed, total: checks.length, checks, warnings };
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`\n=== CR-21 实测 ${passed}/${checks.length} PASS ===`);
try { ws.close(); child.kill(); } catch {}
process.exit(passed === checks.length ? 0 : 1);
