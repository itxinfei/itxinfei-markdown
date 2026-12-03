/*
 * UI-L02 物理按键证据采集器（等待人工按 Ctrl+Shift+1 / Ctrl+Shift+3）。
 *
 * 与 verify-l02.mjs 的区别：本脚本**不投递任何 IPC 事件**，只监听原生「视图」
 * 菜单 emit 的 `sidebar-command` 事件并记录到达时间与当时的视图状态。
 * 因此日志里出现的每一条记录，只可能来自：① 用户按快捷键；② 用户点原生菜单。
 * 两者都是真实物理输入，均可作为 L02「快捷键逐项生效」的人工证据。
 *
 * 用法（应用已以 CDP 9222 运行时）：
 *   node scripts/watch-l02-keys.mjs            # 默认监听 180 秒
 *   node scripts/watch-l02-keys.mjs --seconds=600
 * 输出：docs/benchmarks/ui-contrast/ui-l02-keypress.log（逐行 JSON）+ 控制台回显。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const argSec = process.argv.find((a) => a.startsWith("--seconds="));
const SECONDS = argSec ? Number(argSec.split("=")[1]) : 180;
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
          const i2 = ++id;
          pend.set(i2, r);
          ws.send(JSON.stringify({ id: i2, method, params }));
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

/* 安装监听：把每次原生菜单事件写入 window.__l02Keys，同时带上当前视图与时间。
   注意：这里只 listen，不 emit；也没有任何键盘事件被脚本注入。 */
await ev(`(() => {
  if (window.__l02Keys) return 'already';
  window.__l02Keys = [];
  const push = (payload) => {
    const s = document.querySelector('#app')?.__vue_app__?._instance?.setupState;
    window.__l02Keys.push({
      t: new Date().toISOString(),
      payload,
      view: s?.sidebarView ?? null,
      visible: s?.sidebarVisible ?? null,
      sidebarW: Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().width ?? -1),
    });
    console.log('[L02-KEY]', payload);
  };
  window.__TAURI_INTERNALS__?.invoke('plugin:event|listen', {
    event: 'sidebar-command', target: { kind: 'Webview', label: 'main' },
    handler: window.__TAURI_INTERNALS__.transformCallback(push),
  }).catch(() => {});
  return 'installed';
})()`);

console.log(`监听 ${SECONDS}s，请在窗口里按 Ctrl+Shift+1 / Ctrl+Shift+3（或点原生菜单「视图」）…`);
const started = Date.now();
let last = 0;
while (Date.now() - started < SECONDS * 1000) {
  await sleep(1000);
  const rows = await ev("window.__l02Keys || []");
  if (Array.isArray(rows) && rows.length !== last) {
    for (const r of rows.slice(last)) {
      fs.appendFileSync(OUT, JSON.stringify(r) + "\n");
      console.log("捕获:", JSON.stringify(r));
    }
    last = rows.length;
  }
}
console.log(`结束：共捕获 ${last} 条 -> ${OUT}`);
