/*
 * CR-115 验证：菜单精简 + 状态栏默认显示（真机）
 * 1) 状态栏默认 opacity = 1，且显示字数/编码等信息；
 * 2) 打开「自动隐藏」偏好后 opacity = 0，关掉后恢复 1（即时生效）；
 * 3) 原生菜单：7 个顶层；文件/编辑/段落/视图各有一个归并子菜单；
 *    叶子项总数 ≤ 90（精简前 99）。
 * 用法：先启动应用（WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'），
 *       再 node scripts/verify-cr115-menus-status.mjs
 */
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/ui-contrast/ui-cr115-verify.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr115-menus-status.png";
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

/* ---------- 原生菜单统计 ---------- */
let menuText = "";
try {
  menuText = execFileSync(
    "pwsh",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/dump-native-menu.ps1"],
    { encoding: "utf8" }
  );
} catch (error) {
  throw new Error(`读取原生菜单失败：${error.message}`);
}
const menuLines = menuText
  .split(/\r?\n/)
  .filter((line) => line.trim() && !/^PID=/.test(line) && !/^NO_/.test(line))
  .map((line) => ({ indent: (line.match(/^ */) || [""])[0].length, text: line.trim() }));
const topLevel = menuLines.filter((l) => l.indent === 0).length;
const isSep = (t) => t === "----" || t.includes("[分隔线]");
const parents = [];
const leaves = [];
for (let i = 0; i < menuLines.length; i += 1) {
  const cur = menuLines[i];
  if (cur.indent === 0 || isSep(cur.text)) continue;
  const next = menuLines[i + 1];
  const hasChild = next && next.indent > cur.indent;
  if (hasChild) parents.push(cur.text.replace(/\s+\[.*$/, ""));
  else leaves.push(cur.text);
}
const leafCount = leaves.length;
const submenuNames = parents;

const { ev, send } = await connect();
const ready = await ev(`(async () => {
  for (let i = 0; i < 100; i += 1) {
    if (document.querySelector('.status-bar')?.innerText) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);
if (!ready) throw new Error("应用未就绪");

const statusDefault = await ev(`(() => {
  const sb = document.querySelector('.status-bar');
  return { opacity: getComputedStyle(sb).opacity, text: sb.innerText, cls: document.querySelector('.app').className };
})()`);

/* 开启自动隐藏 -> 应为 0；再关闭 -> 应回到 1 */
const afterOn = await ev(`(async () => {
  localStorage.setItem('xinfeimd-statusbar-autohide', '1');
  window.dispatchEvent(new CustomEvent('xinfeimd:statusbar-change'));
  await new Promise((r) => setTimeout(r, 300));
  return getComputedStyle(document.querySelector('.status-bar')).opacity;
})()`);
const afterOff = await ev(`(async () => {
  localStorage.removeItem('xinfeimd-statusbar-autohide');
  window.dispatchEvent(new CustomEvent('xinfeimd:statusbar-change'));
  await new Promise((r) => setTimeout(r, 300));
  return getComputedStyle(document.querySelector('.status-bar')).opacity;
})()`);

const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

const records = [
  { id: "CR115-01", desc: "状态栏默认可见", measured: statusDefault.opacity, threshold: "1", pass: statusDefault.opacity === "1" },
  { id: "CR115-02", desc: "状态栏显示字数与行列", measured: statusDefault.text.slice(0, 40).replace(/\n/g, " "), threshold: "含「词」与「光标」", pass: /词/.test(statusDefault.text) && /光标/.test(statusDefault.text) },
  { id: "CR115-03", desc: "自动隐藏开关即时生效", measured: `${afterOn}->${afterOff}`, threshold: "0 -> 1", pass: afterOn === "0" && afterOff === "1" },
  { id: "CR115-04", desc: "原生菜单仍为 7 个顶层", measured: topLevel, threshold: "7", pass: topLevel === 7 },
  { id: "CR115-05", desc: "叶子菜单项精简到 90 以内", measured: leafCount, threshold: "<= 90", pass: leafCount <= 90 },
  { id: "CR115-06", desc: "四组归并子菜单存在", measured: submenuNames.join("/"), threshold: "含 打开/选择/告警块/缩放", pass: ["打开(&O)", "选择(&S)", "告警块(&A)", "缩放(&Z)"].every((n) => submenuNames.includes(n)) },
];

const pass = records.filter((r) => r.pass).length;
const result = {
  schema: "xinfeimd.ui-verification/1",
  produced_at: new Date().toISOString(),
  producer: "ci",
  cr: "CR-115",
  records,
  summary: `${pass}/${records.length}`,
  verdict: pass === records.length ? "PASS" : "FAIL",
  menu: { topLevel, leafCount, submenuNames },
  evidence: [SHOT],
};
fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
for (const r of records) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.id} ${r.desc}  实测=${r.measured} 阈值=${r.threshold}`);
console.log(`汇总 ${pass}/${records.length} -> ${OUT}`);
process.exit(pass === records.length ? 0 : 1);
