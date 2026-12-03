// 一次性探针：release 构建下校验懒加载弹窗（生产包不暴露 __vue_app__._instance，改用真实点击）
import fs from "node:fs";

const PORT = 9222;
const OUT = "docs/benchmarks/memory/cr113-release-lazy.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i += 1) {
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
  throw new Error("CDP 连接失败");
}

const { ev, send } = await connect();
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 1, mobile: false });

const masksOf = `({
  prefs: !!document.querySelector('.prefs-mask'),
  stats: !!document.querySelector('.stats-mask'),
  clone: !!document.querySelector('.clone-mask'),
  template: !!document.querySelector('.template-mask'),
  panel: !!document.querySelector('.panel-mask'),
  about: !!document.querySelector('.about-mask'),
})`;

const ready = await ev(`(async () => {
  for (let i = 0; i < 80; i += 1) {
    if (document.querySelector('.milkdown') || document.querySelector('.ProseMirror')) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);
if (!ready) throw new Error("应用未就绪");

const idle = await ev(masksOf);
const jsChunksBefore = await ev(`performance.getEntriesByType('resource').filter(r => r.name.endsWith('.js')).length`);

const clicked = await ev(`(() => {
  const b = [...document.querySelectorAll('.footer-entry')].find((x) => x.textContent.trim() === '设置');
  if (!b) return false;
  b.click();
  return true;
})()`);
await sleep(1500);
const afterPrefs = await ev(masksOf);
const jsChunksAfter = await ev(`performance.getEntriesByType('resource').filter(r => r.name.endsWith('.js')).length`);

const result = {
  schema: "xinfeimd.ui-probe/1",
  produced_at: new Date().toISOString(),
  build: "release (tauri build --no-bundle)",
  idle_no_modal_mounted: Object.values(idle).every((v) => v === false),
  idle_masks: idle,
  settings_clicked: clicked,
  prefs_open_after_click: afterPrefs.prefs,
  js_chunks_before: jsChunksBefore,
  js_chunks_after: jsChunksAfter,
  heap_mb: await ev(`performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null`),
  nodes: await ev(`document.getElementsByTagName('*').length`),
};
const pass = result.idle_no_modal_mounted && result.settings_clicked && result.prefs_open_after_click;
result.verdict = pass ? "PASS" : "FAIL";
fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 1));
process.exit(pass ? 0 : 1);
