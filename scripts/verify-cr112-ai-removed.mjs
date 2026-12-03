/*
 * CR-112 验证：AI 能力域删除后的真实窗口状态。
 * 口径：
 *   1) 侧栏底部只剩「主页 / 设置」两个入口，无「AI」按钮；
 *   2) 页面内不存在 .ai-panel 节点（AiPanel 组件已删）；
 *   3) setupState.sidebarView 的取值域不含 'ai'；
 *   4) localStorage 残留 'ai' 时，重载后回退到 outline（不白屏、不进空视图）。
 * 真实 Tauri 桌面窗口（dev，CDP 9222 / TAURI_CDP_PORT 覆盖）。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/ui-contrast/ui-cr112-ai-removed.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr112-ai-removed.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-cr112-ai-removed.mjs";
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, SHOT],
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const ready = (ev) => ev(`(async () => {
  for (let i = 0; i < 120; i += 1) {
    const inst = document.querySelector('#app')?.__vue_app__?._instance?.setupState;
    if (inst && inst.documentManager && document.querySelector('.ProseMirror')) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);

console.log("step: connect");
const { send, ev } = await connect();
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 1, mobile: false });
if (!(await ready(ev))) throw new Error("应用未进入就绪态");

const probe = await ev(`(() => {
  const footer = [...document.querySelectorAll('.sidebar-footer .footer-entry')];
  const inst = document.querySelector('#app').__vue_app__._instance.setupState;
  return {
    footerCount: footer.length,
    footerLabels: footer.map((b) => (b.textContent || '').trim()),
    hasAiPanelNode: !!document.querySelector('.ai-panel'),
    hasAiFooterButton: footer.some((b) => /AI/.test(b.textContent || '')),
    sidebarView: inst.sidebarView,
  };
})()`);

rec("CR112-FOOTER-TWO-ENTRIES", probe.footerCount === 2 && !probe.hasAiFooterButton ? "pass" : "fail",
  JSON.stringify({ footerCount: probe.footerCount, labels: probe.footerLabels }),
  "侧栏底部 2 个入口，且不含 AI 按钮");
rec("CR112-NO-AI-DOM", probe.hasAiPanelNode ? "fail" : "pass",
  JSON.stringify({ aiPanelNode: probe.hasAiPanelNode }), "DOM 中不存在 .ai-panel");
rec("CR112-VIEW-NO-AI", !String(probe.sidebarView || "").includes("ai") ? "pass" : "fail",
  JSON.stringify({ sidebarView: probe.sidebarView }), "当前侧栏视图不属于 AI 视图");

const shot = await send("Page.captureScreenshot", { format: "png" });
if (!shot?.result?.data) throw new Error("截图失败");
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

console.log("step: stale 'ai' value fallback");
await ev(`localStorage.setItem('xinfeimd-sidebar-view','ai'); true`);
await send("Page.reload", { ignoreCache: true });
await sleep(1200);
if (!(await ready(ev))) throw new Error("重载后未就绪");
const after = await ev(`document.querySelector('#app').__vue_app__._instance.setupState.sidebarView`);
rec("CR112-STALE-AI-FALLBACK", after === "outline" ? "pass" : "fail",
  JSON.stringify({ stored: "ai", effective: after }), "残留 'ai' 值重载后回退 outline");

const summary = {
  cr: "CR-112",
  ran_at: NOW,
  environment: ENV,
  command: CMD,
  records,
  pass: records.filter((r) => r.verdict === "pass").length,
  total: records.length,
};
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2), "utf8");
console.log(`pass ${summary.pass}/${summary.total}`);
for (const r of records) console.log(`[${r.verdict}] ${r.requirement_id} ${r.measured}`);
process.exit(records.every((r) => r.verdict === "pass") ? 0 : 1);
