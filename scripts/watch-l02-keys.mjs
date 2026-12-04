/*
 * UI-L02 物理按键证据采集器（v2，轮询法）。
 *
 * v1 用 event listen 注册回调，实测捕获 0 条、无法区分「没按」与「监听没装上」。
 * v2 改为轮询可见状态：每 400ms 读一次 sidebarView / sidebarVisible / 侧栏宽度。
 * 脚本本身不投递任何 IPC、不注入键盘事件，因此任何一次状态跳变只可能来自：
 *   ① 用户按了 Ctrl+Shift+1/3/L；② 用户点了原生「视图」菜单；③ 用户点了侧栏标签。
 * 三者都是真实物理输入，日志里同时记录 document.hasFocus() 以便区分窗口是否在前台。
 *
 * 用法：node scripts/watch-l02-keys.mjs --seconds=600
 * 输出：docs/benchmarks/ui-contrast/ui-l02-keypress.log（每次跳变一行 JSON）
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const argSec = process.argv.find((a) => a.startsWith("--seconds="));
const SECONDS = argSec ? Number(argSec.split("=")[1]) : 600;
const OUT = path.join(process.cwd(), "docs", "benchmarks", "ui-contrast", "ui-l02-keypress.log");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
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
        const ev = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }))?.result?.result?.value;
        await send("Runtime.enable");
        return { ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 连接失败");
}

const { ev } = await connect();

const state = () => ev(`(() => {
  const s = document.querySelector('#app')?.__vue_app__?._instance?.setupState;
  const side = document.querySelector('.sidebar');
  return {
    t: new Date().toISOString(),
    view: s?.sidebarView ?? null,
    visible: s?.sidebarVisible ?? null,
    sidebarW: Math.round(side?.getBoundingClientRect().width ?? -1),
    focused: document.hasFocus(),
  };
})()`);

let prev = await state();
console.log(`监听 ${SECONDS}s（每 400ms 轮询）。当前状态:`, JSON.stringify(prev));
console.log("请现在到窗口里按 Ctrl+Shift+1 / Ctrl+Shift+3…");

const started = Date.now();
let hits = 0;
let focusSeen = 0;
while (Date.now() - started < SECONDS * 1000) {
  await sleep(400);
  let cur;
  try { cur = await state(); } catch { break; }
  if (!cur) break;
  if (cur.focused) focusSeen += 1;
  if (cur.view !== prev.view || cur.visible !== prev.visible || Math.abs(cur.sidebarW - prev.sidebarW) > 2) {
    const row = { ...cur, from: { view: prev.view, visible: prev.visible, sidebarW: prev.sidebarW } };
    fs.appendFileSync(OUT, JSON.stringify(row) + "\n");
    hits += 1;
    console.log("捕获跳变:", cur.view, "visible=" + cur.visible, "w=" + cur.sidebarW, "focused=" + cur.focused);
    prev = cur;
  }
}
console.log(`结束：捕获 ${hits} 次跳变；窗口处于前台采样 ${focusSeen} 次 -> ${OUT}`);
