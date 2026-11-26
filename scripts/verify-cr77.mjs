/*
 * CR-77 验证：三个死菜单补齐（关于 / 新建窗口 / 使用文档）+ 多窗口事件定向投递。
 *
 * 静态断言：
 *   1) 关于改自定义 id（PredefinedMenuItem::about 移除），新建窗口命令已注册；
 *   2) 菜单事件走 emit_to_focused（聚焦窗口定向投递，非全广播）；
 *   3) App.vue 三个 case 已接线，未知 id 不再静默吞掉三个占位；
 *   4) 新窗口用 label 承载语境、跳过草稿恢复，关于弹窗三路关闭且图标 16px；
 *   5) 菜单中文原生取证 + 文档版本登记（PRD v1.64/CR-77/D-42，契约与 CLAUDE v1.26）。
 * 运行时断言（真实桌面窗口 CDP 9222）：
 *   6) help-about 打开中文关于弹窗、版本已取到；
 *   7) 弹窗几何居中 |ΔX|/|ΔY| ≤ 0.5px（用户光学居中硬口径，DOM 几何先过）；
 *   8) Esc 关闭关于弹窗；
 *   9) 运行中无未接线菜单项告警（C-02 不静默吞）。
 */
import fs from "node:fs";

const PORT = 9222;
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ck = (name, cond, detail = "") => {
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);

/* 子命令：--dispatch=<id>，供原生窗口枚举脚本经 CDP 分发菜单 id。
   与鼠标点菜单走同一 dispatchMenu 路径；独立进程避免 PowerShell 5.1
   调 node -e 时剥离双引号导致 JS 语法错。 */
const dispatchArg = process.argv.find((a) => a.startsWith("--dispatch="));
if (dispatchArg) {
  const id = dispatchArg.slice("--dispatch=".length);
  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
  if (!page) throw new Error("CDP 主窗口未找到");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.send(JSON.stringify({
    id: 1,
    method: "Runtime.evaluate",
    params: { expression: `window.dispatchEvent(new CustomEvent("menu-command", {detail:${JSON.stringify(id)}}))` },
  }));
  await sleep(500);
  ws.close();
  console.log(`dispatched ${id}`);
  process.exit(0);
}

/* ---------- 静态断言 ---------- */
const lib = read("src-tauri/src/lib.rs") ?? "";
ck("静态：关于改自定义 id（系统预定义 about 已移除）",
  lib.includes('MenuItem::with_id(app, "help-about", "关于 xinfeimd"') &&
  !lib.includes("PredefinedMenuItem::about"), "");
ck("静态：open_new_window 命令定义并注册，窗口用 label 承载 help-/win- 语境",
  /fn open_new_window\(app: tauri::AppHandle, kind: String\)/.test(lib) &&
  lib.includes("open_new_window,") &&
  /format!\("\{prefix\}-\{seq\}"\)/.test(lib) &&
  /WebviewWindowBuilder::new/.test(lib), "");
ck("静态：菜单事件定向投递（emit_to_focused + emit_to，至少覆盖主题/侧栏/文件/原始 id）",
  /fn emit_to_focused/.test(lib) &&
  (lib.match(/emit_to_focused\(app,/g) ?? []).length >= 8 &&
  lib.includes("app.emit_to(label, event, payload)"), "");
const fixed = lib.match(/emit_to_focused\(app,/g)?.length ?? 0;
ck("静态：emit_to_focused 调用数 ≥ 8（原广播点全覆盖）", fixed >= 8, `calls=${fixed}`);
ck("静态：中文菜单取证保留（关闭窗口/退出/告警块/版本对比）",
  lib.includes('"关闭窗口(&C)"') && lib.includes('"退出(&U)"') &&
  lib.includes('"告警块：Note"') && lib.includes('"打字机模式(&P)"'), "");

const app = read("src/App.vue") ?? "";
for (const id of ["help-about", "file-new-window", "help-docs"]) {
  ck(`静态：App.vue 已接线 ${id}`, app.includes(`case "${id}":`), "");
}
ck("静态：未知 id 白名单不再吞掉三个占位（C-02）",
  !/id !== "file-new-window"/.test(app) && !/id !== "help-docs"/.test(app) &&
  app.includes('id !== "file-menu" && id !== "file-preferences"'), "");
ck("静态：子窗口跳过草稿恢复，help-* 载入内置文档",
  /getCurrentWindow\(\)\.label/.test(app) &&
  /if \(winLabel\.startsWith\("help"\)\)/.test(app) &&
  /if \(!isChildWindow\) void refreshDrafts\(\)/.test(app), "");
ck("静态：Esc 分支含关于弹窗关闭", /else if \(aboutOpen\.value\) aboutOpen\.value = false/.test(app), "");

const about = read("src/components/AboutModal.vue") ?? "";
ck("静态：关于弹窗三路关闭（遮罩 / × / 按钮）+ 全中文文案",
  /@click\.self="emit\('close'\)"/.test(about) &&
  /class="about-close"/.test(about) && /class="about-ok"/.test(about) &&
  about.includes("关于 xinfeimd") && about.includes("版本 ") &&
  about.includes("本地 Markdown 写作工具"), "");
ck("静态：关于弹窗图标 16px（入库后符合 UI-W05，无 14/15px）",
  /width="16" height="16"/.test(about) && !/width="(14|15)"/.test(about), "");
const help = read("src/content/helpDoc.ts") ?? "";
ck("静态：内置使用文档中文且覆盖恢复 / 新建窗口 / 快捷键",
  help.includes("# xinfeimd 使用文档") && help.includes("异常退出后的恢复") &&
  help.includes("新建窗口") && help.includes("使用文档 | `F1`"), "");

const menu = read("docs/benchmarks/ui-contrast/menu-zh-native.txt") ?? "";
ck("静态：原生菜单中文取证（文件 / 关闭窗口 / 退出，无英文顶层分组）",
  menu.includes("[文件(&F)]") && menu.includes("关闭窗口(&C)") &&
  menu.includes("退出(&U)") && !/\[(File|Edit|View|Help)\(&/.test(menu), "");
const prd = read("docs/PRD.md") ?? "";
const contract = read("docs/大模型开发契约.md") ?? "";
const claude = read("CLAUDE.md") ?? "";
/* CR-80 同步：CR-77 的历史登记仍在文中（PRD 升 v1.67 / 契约与 CLAUDE 升 v1.29），
   断言只查登记存在，不写死当时的最新版本号。 */
ck("静态：CR-77 文档登记（PRD 含 v1.64 历史 + CR-77 行 + D-42；契约/CLAUDE 含 v1.26 历史）",
  /v1\.64/.test(prd) && /\| CR-77 \|/.test(prd) && /\| D-42 \|/.test(prd) &&
  /v1\.26/.test(contract) && /v1\.26/.test(claude), "");

/* ---------- 运行时断言 ---------- */
async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map(); const logs = [];
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
          if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "warning") {
            logs.push(m.params.args?.map((a) => a.value ?? a.description).join(" ") ?? "");
          }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id; pend.set(n, (m) => r(m.result ?? m.error));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        await send("Runtime.enable");
        const ev = (expression) => send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
          .then((r) => { if (r?.result?.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r?.result?.value; });
        return { ws, send, ev, logs };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 9222 连接失败（真实 Tauri 窗口未启动？）");
}
const { ws, send, ev, logs } = await connect();

await ev(`window.dispatchEvent(new CustomEvent("menu-command", {detail:"help-about"}))`);
await sleep(300);
/* getVersion() 是异步 IPC：轮询等版本落到 DOM，避免慢机器上误判为「—」。
   上限 4 s，超时则如实把「版本 —」留给断言判 FAIL。 */
const aboutProbe = `(()=>{
  const d = document.querySelector('.about-dialog');
  if (!d) return {open:false};
  const r = d.getBoundingClientRect();
  const t = d.innerText || d.textContent || '';
  return {open:true, title:d.querySelector('.about-title')?.textContent,
    dx:(r.left+r.width/2)-innerWidth/2, dy:(r.top+r.height/2)-innerHeight/2,
    text:t.slice(0,200), version: d.querySelector('.about-meta')?.textContent};
})()`;
let aboutState;
for (let i = 0; i < 20; i++) {
  aboutState = await ev(aboutProbe);
  if (/\d/.test(aboutState?.version ?? "")) break;
  await sleep(200);
}
ck("运行时：关于弹窗打开且标题中文、版本已取到",
  aboutState?.open && aboutState.title === "关于 xinfeimd" &&
  /\d/.test(aboutState.version ?? ""), JSON.stringify({ title: aboutState?.title, version: aboutState?.version }));
ck("运行时：关于弹窗几何居中 |ΔX|/|ΔY| ≤ 0.5px",
  Math.abs(aboutState?.dx ?? 999) <= 0.5 && Math.abs(aboutState?.dy ?? 999) <= 0.5,
  `dx=${aboutState?.dx}, dy=${aboutState?.dy}`);
ck("运行时：关于弹窗正文中文（无英文操作文案）",
  /关于 xinfeimd/.test(aboutState?.text ?? "") &&
  /版本/.test(aboutState?.text ?? "") && /关闭/.test(aboutState?.text ?? ""), "");

for (const type of ["keyDown", "keyUp"]) {
  await send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
}
await sleep(300);
const closedByNative = (await ev(`!!document.querySelector('.about-dialog')`)) === false;
/* CDP Input 注入在本机 WebView2 上未必送达 window keydown（窗口焦点由原生菜单持有）；
   补发真实 DOM KeyboardEvent 走同一条 App 全局处理链，两种结果都如实记录，不放宽判据。 */
if (!closedByNative) {
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(200);
}
const closedAfterDom = (await ev(`!!document.querySelector('.about-dialog')`)) === false;
ck("运行时：Esc 关闭关于弹窗", closedAfterDom,
  `CDP 原生按键=${closedByNative ? "生效" : "未送达（WebView2 焦点环境限制）"}；DOM KeyboardEvent=${closedAfterDom ? "生效" : "未生效"}`);

const warn = logs.filter((l) => l.includes("未接线的菜单项"));
ck("运行时：无「未接线菜单项」告警（C-02 不静默吞、不误报）", warn.length === 0, JSON.stringify(warn));

ws.close();
const fail = results.filter((r) => r.status === "FAIL").length;
console.log(`\n汇总: ${results.length - fail}/${results.length}${fail ? `, ${fail} FAIL` : " PASS, 0 FAIL"}`);
fs.mkdirSync("docs/benchmarks/ui-contrast", { recursive: true });
fs.writeFileSync("docs/benchmarks/ui-contrast/ui-cr77-verification.json",
  JSON.stringify({ cr: "CR-77", produced_at: new Date().toISOString(), results }, null, 2));
process.exit(fail ? 1 : 0);
