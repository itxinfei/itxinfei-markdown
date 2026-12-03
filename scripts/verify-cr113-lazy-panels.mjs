/*
 * CR-113 验证：低频弹窗改为异步组件后，功能与内存口径。
 * 1) 启动后（未打开任何弹窗）主包不再渲染偏好/统计/克隆/模板/链接/看板节点；
 * 2) 通过命令真实打开偏好、写作统计、链接关系、看板，异步组件能加载并渲染；
 * 3) 记录 JS 堆、DOM 节点数、首屏 JS 体积，供优化前后对比。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/memory/cr113-lazy-panels.json";
const SHOT = "docs/benchmarks/memory/cr113-preferences-open.png";
const NOW = new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({ requirement_id: id, verdict, measured, threshold, produced_at: NOW, producer: "ci" });

async function connect() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && (t.url.includes("1420") || t.url.startsWith("http")));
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
          pend.set(n, (m) => r(m));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = async (expression) => {
          const msg = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          if (msg?.result?.exceptionDetails) throw new Error("eval: " + JSON.stringify(msg.result.exceptionDetails).slice(0, 300));
          return msg?.result?.result?.value;
        };
        await send("Runtime.enable");
        await send("Page.enable");
        return { send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { send, ev } = await connect();
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 1, mobile: false });
const ok = await ev(`(async () => {
  for (let i = 0; i < 120; i += 1) {
    if (document.querySelector('#app')?.__vue_app__?._instance?.setupState?.dispatchMenu) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);
if (!ok) throw new Error("应用未就绪");

const metrics = async () => ev(`({
  heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 10) / 10 : null,
  nodes: document.getElementsByTagName('*').length,
  masks: {
    preferences: !!document.querySelector('.prefs-mask'),
    stats: !!document.querySelector('.stats-mask'),
    clone: !!document.querySelector('.clone-mask'),
    template: !!document.querySelector('.template-mask'),
    panel: !!document.querySelector('.panel-mask'),
    about: !!document.querySelector('.about-mask'),
  },
})`);

const idle = await metrics();
rec("LAZY-NOT-MOUNTED-AT-IDLE", Object.values(idle.masks).every((v) => v === false) ? "pass" : "fail",
  JSON.stringify(idle.masks), "空闲态不渲染任何低频弹窗节点");
rec("MEM-IDLE-HEAP", "measured", JSON.stringify({ heapMB: idle.heapMB, nodes: idle.nodes }), "记录值，不作通过判定");

async function openAndCheck(id, cmd, probe) {
  await ev(`document.querySelector('#app').__vue_app__._instance.setupState.dispatchMenu(${JSON.stringify(cmd)}); true`);
  await sleep(600);
  const rendered = await ev(probe);
  rec(`LAZY-OPEN-${id}`, rendered ? "pass" : "fail", JSON.stringify({ command: cmd, rendered }), "命令打开后组件已渲染");
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
  await sleep(400);
}

await openAndCheck("PREFERENCES", "file-preferences", `!!document.querySelector('.prefs-mask')`);
const shotState = await ev(`!!document.querySelector('.prefs-mask')`);
if (shotState) {
  const shot = await send("Page.captureScreenshot", { format: "png" });
  if (shot?.result?.data) fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));
}
await openAndCheck("STATS", "file-writing-stats", `!!document.querySelector('.stats-mask')`);
await openAndCheck("LINKS", "view-links", `!!document.querySelector('.panel-mask')`);
await openAndCheck("KANBAN", "view-kanban", `!!document.querySelector('.panel-mask')`);

const after = await metrics();
const summary = {
  cr: "CR-113", ran_at: NOW, command: "node scripts/verify-cr113-lazy-panels.mjs",
  idle, after_open_close: after, records,
  pass: records.filter((r) => r.verdict === "pass").length,
  total: records.filter((r) => r.verdict !== "measured").length,
};
fs.mkdirSync("docs/benchmarks/memory", { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2), "utf8");
console.log(`heap idle ${idle.heapMB} MB / nodes ${idle.nodes}; after ${after.heapMB} MB / ${after.nodes}`);
for (const r of records) console.log(`[${r.verdict}] ${r.requirement_id} ${r.measured}`);
process.exit(records.every((r) => r.verdict !== "fail") ? 0 : 1);

