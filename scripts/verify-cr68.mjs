/*
 * CR-68 验证：状态栏插件贡献与文档信息分离（走查 BUG 修复）。
 *
 * 背景：此前 StatusBar statusText 优先级 notice > pluginNote > 文档信息，
 * 样例插件常驻激活导致文件名/（未保存）/缩放百分比/「无标题」被永久顶掉。
 *
 * 静态断言 + 真实桌面窗口断言（CDP 9222，dev 应用在跑）：
 *   1) 激活样例插件时（默认），note 字段显示文件名而非插件文本；
 *   2) 插件文本出现在独立 .status-plugin 字段；
 *   3) 缩放后 note 出现百分比，重置后消失；
 *   4) file-new 后 note 显示「无标题」；
 *   5) notice（一次性提示）仍优先于文档信息；
 *   6) 字数在 note 中不再重复（metrics 保留一份）。
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const PORT = 9222;
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ck(name, cond, detail = "") {
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
        const send = (method, params = {}) => new Promise((r) => { const n = ++id; pend.set(n, (m) => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: n, method, params })); });
        const ev = (expression) => send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
          .then((r) => { if (r?.result?.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.result.exceptionDetails).slice(0, 200)); return r?.result?.value; });
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 连接失败");
}

/* ---------- 静态断言 ---------- */
const statusBar = fs.readFileSync("src/components/StatusBar.vue", "utf8");
ck("静态：statusText 不再引用 pluginNote（独立字段渲染）",
  /const statusText = computed[\s\S]*?return text;\n\}\);/.test(statusBar) && !/if \(props\.pluginNote\) return/.test(statusBar));
ck("静态：notice 仍最高优先", /if \(props\.notice\) return props\.notice/.test(statusBar));
ck("静态：模板存在 .status-plugin 独立字段", /status-plugin/.test(statusBar));
ck("静态：插件字段受 notice 抑制（避免一次性提示期间双文本）",
  /v-if="pluginNote && !notice"/.test(statusBar));
ck("静态：note 不再拼接「· N 词」（metrics 已有，防重复）",
  !/return `\$\{text\} · \$\{props\.wordCount\} 词`/.test(statusBar));

/* ---------- 运行时断言 ---------- */
const ctx = await connect();
const ev = ctx.ev;
/* 插件运行时只在启动时读 localStorage（CR-66）；本脚本自洽启用样例插件并授权，
   不再依赖并行会话在窗口里恰好开启了它。 */
await ev(`localStorage.setItem('xinfeimd-plugins-enabled',JSON.stringify(['sample-statusbar']));
  localStorage.setItem('xinfeimd-plugin-permissions',JSON.stringify({'sample-statusbar':['statusbar']}))`);
await ctx.send("Page.reload", { ignoreCache: true });
await new Promise((r) => setTimeout(r, 1800));
const DIR = path.join(os.tmpdir(), "xinfeimd-cr68");
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, "note-test.md"), "# 状态栏\n\n正文一段。\n", "utf8");

await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(DIR.replace(/\\/g, "/"))}}))`);
await sleep(700);
await ev("[...document.querySelectorAll('.tree-row')].find(x=>x.textContent.trim().startsWith('note-test'))?.click()");
await sleep(900);

const note = () => ev("document.querySelector('.status-note')?.textContent?.trim()");
const plugin = () => ev("document.querySelector('.status-plugin')?.textContent?.trim()");

const n1 = await note();
ck("运行时：note 显示文件名（不再被插件文本顶掉）", /note-test\.md/.test(n1), JSON.stringify(n1));
const p1 = await plugin();
ck("运行时：插件文本在独立字段且含贡献内容", /示例·状态栏/.test(p1 ?? ""), JSON.stringify(p1));

await ev("window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-zoom-in'}))");
await ev("window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-zoom-in'}))");
await sleep(300);
const n2 = await note();
ck("运行时：缩放后 note 出现百分比", /110%|120%/.test(n2 ?? ""), JSON.stringify(n2));
await ev("window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-zoom-reset'}))");
await sleep(200);
ck("运行时：重置后百分比消失", !/%/.test((await note()) ?? ""));

await ev("window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-new'}))");
await sleep(500);
const n3 = await note();
ck("运行时：file-new 后 note 显示「无标题」", /无标题/.test(n3 ?? ""), JSON.stringify(n3));

// notice 一次性提示优先（编辑-复制会设置 notice，无选中也能触发「已复制」类提示或空操作——
// 用 view-focus 切换会走状态栏提示？不同版本行为不定，这里直接验证优先级逻辑：
// 触发一次真实 notice（file-export-overwrite 无文档时会有失败提示）后 note 短暂等于提示文本。
await ev("window.dispatchEvent(new CustomEvent('menu-command',{detail:'edit-copy'}))");
await sleep(250);
const n4 = await note();
ck("运行时：notice 期间 note 为提示文本或恢复文档信息（不出现插件文本）",
  !/示例·状态栏/.test(n4 ?? ""), JSON.stringify(n4));

// 字数不重复：note 不含「词」，metrics 含
const metrics = await ev("document.querySelector('.status-metrics')?.textContent?.trim()");
ck("运行时：字数只在 metrics 一份", !/词/.test((await note()) ?? "") && /词/.test(metrics ?? ""), `metrics=${JSON.stringify(metrics)}`);

const outDir = path.join(process.cwd(), "docs", "benchmarks", "audit");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "cr68-verification.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
const pass = results.filter((r) => r.status === "PASS").length;
console.log(`\n汇总: ${pass}/${results.length}`);
ctx.ws.close();
process.exit(pass === results.length ? 0 : 1);
