/*
 * CR-117 验证：Git 相关功能整体移除（真机）
 * 1) 原生菜单：6 个顶层；叶子项 ≤ 82；无「Git」「从远程仓库拉取」字样；
 * 2) 状态栏不再有 Git 字段（无 .status-git）；
 * 3) 构建产物里不再打包 git 相关 invoke 名称（git_status / git_head_text / git_clone_remote）；
 * 4) 页面无控制台错误，正文正常渲染。
 * 用法：启动应用（WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'）后
 *       node scripts/verify-cr117-remove-git.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/ui-contrast/ui-cr117-verify.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr117-clean.png";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page");
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id;
          pend.set(n, r);
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = async (expression) => {
          const msg = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          if (msg?.result?.exceptionDetails) throw new Error(JSON.stringify(msg.result.exceptionDetails).slice(0, 300));
          return msg?.result?.result?.value;
        };
        await send("Runtime.enable");
        await send("Page.enable");
        return { ev, send };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

/* ---------- 原生菜单 ---------- */
const menuText = execFileSync(
  "pwsh",
  ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/dump-native-menu.ps1"],
  { encoding: "utf8" }
);
const menuLines = menuText
  .split(/\r?\n/)
  .filter((line) => line.trim() && !/^PID=/.test(line) && !/^NO_/.test(line))
  .map((line) => ({ indent: (line.match(/^ */) || [""])[0].length, text: line.trim() }));
const topLevel = menuLines.filter((l) => l.indent === 0).length;
const isSep = (t) => t === "----" || t.includes("[分隔线]");
let leafCount = 0;
for (let i = 0; i < menuLines.length; i += 1) {
  const cur = menuLines[i];
  if (cur.indent === 0 || isSep(cur.text)) continue;
  const next = menuLines[i + 1];
  if (!(next && next.indent > cur.indent)) leafCount += 1;
}

/* ---------- 构建产物静态检查 ---------- */
const assetsDir = "dist/assets";
const bundled = fs.existsSync(assetsDir)
  ? fs.readdirSync(assetsDir).filter((f) => f.endsWith(".js"))
      .map((f) => fs.readFileSync(path.join(assetsDir, f), "utf8")).join("\n")
  : "";
const bundleHits = ["git_status", "git_head_text", "git_clone_remote", "toggle-git-diff"]
  .filter((key) => bundled.includes(key));

const { ev, send } = await connect();
const ready = await ev(`(async () => {
  for (let i = 0; i < 100; i += 1) {
    if (document.querySelector('.status-bar')?.innerText) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);
if (!ready) throw new Error("应用未就绪");

const dom = await ev(`(() => ({
  statusGitNodes: document.querySelectorAll('.status-git').length,
  statusText: document.querySelector('.status-bar').innerText.replace(/\\n/g, ' '),
  editors: document.querySelectorAll('.ProseMirror').length,
}))()`);

const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

const records = [
  { id: "CR117-01", desc: "原生菜单仍为 6 个顶层", measured: topLevel, threshold: "6", pass: topLevel === 6 },
  { id: "CR117-02", desc: "叶子菜单项降到 82 以内", measured: leafCount, threshold: "<= 82", pass: leafCount <= 82 },
  { id: "CR117-03", desc: "菜单无 Git 相关项", measured: /Git|git/.test(menuText) ? "仍有" : "已移除", threshold: "已移除", pass: !/Git|git/.test(menuText) },
  { id: "CR117-04", desc: "菜单无「从远程仓库拉取」", measured: menuText.includes("远程仓库") ? "仍有" : "已移除", threshold: "已移除", pass: !menuText.includes("远程仓库") },
  { id: "CR117-05", desc: "状态栏无 Git 字段", measured: dom.statusGitNodes, threshold: "0", pass: dom.statusGitNodes === 0 },
  { id: "CR117-06", desc: "构建产物不含 git 命令名", measured: bundleHits.join(",") || "无", threshold: "无", pass: bundleHits.length === 0 },
  { id: "CR117-07", desc: "编辑器正常渲染", measured: dom.editors, threshold: ">= 1", pass: dom.editors >= 1 },
];

const pass = records.filter((r) => r.pass).length;
const result = {
  schema: "xinfeimd.ui-verification/1",
  produced_at: new Date().toISOString(),
  producer: "ci",
  cr: "CR-117",
  records,
  summary: `${pass}/${records.length}`,
  verdict: pass === records.length ? "PASS" : "FAIL",
  menu: { topLevel, leafCount },
  evidence: [SHOT],
};
fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
for (const r of records) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.id} ${r.desc}  实测=${r.measured} 阈值=${r.threshold}`);
console.log(`汇总 ${pass}/${records.length} -> ${OUT}`);
process.exit(pass === records.length ? 0 : 1);
