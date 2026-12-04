/*
 * CR-114 验证：界面去噪与排版对齐（真机 CDP）
 * 1) 默认态不出现拼写/中文检查波浪线（.spell-error = 0）；
 * 2) 表格只有横线：单元格左右边框宽 0，表头下边线 2px；
 * 3) 代码块语言选择器默认不可见（opacity 0）、代码块顶部留白 8px（不再 32px）；
 * 4) 侧栏/正文/样式表仍正常（无控制台异常时节点数 > 100）。
 * 用法：先启动应用（WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'），
 *       再 node scripts/verify-cr114-clean-ui.mjs
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/ui-contrast/ui-cr114-clean-ui.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr114-after.png";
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

const { ev, send } = await connect();
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 1, mobile: false });

const ready = await ev(`(async () => {
  for (let i = 0; i < 100; i += 1) {
    if (document.querySelector('.ProseMirror')) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);
if (!ready) throw new Error("应用未就绪");

const m = await ev(`(() => {
  const cs = (el, p) => (el ? getComputedStyle(el)[p] : null);
  const td = document.querySelector('.ProseMirror td');
  const th = document.querySelector('.ProseMirror th');
  const pre = document.querySelector('.ProseMirror pre');
  const picker = document.querySelector('.code-lang-picker');
  return {
    spellErrors: document.querySelectorAll('.spell-error').length,
    tdBorderLeft: cs(td, 'borderLeftWidth'),
    tdBorderRight: cs(td, 'borderRightWidth'),
    tdBorderBottom: cs(td, 'borderBottomWidth'),
    thBorderBottom: cs(th, 'borderBottomWidth'),
    prePaddingTop: cs(pre, 'paddingTop'),
    preHeight: pre ? Math.round(pre.getBoundingClientRect().height * 10) / 10 : null,
    pickerOpacity: cs(picker, 'opacity'),
    nodes: document.getElementsByTagName('*').length,
    spellPref: localStorage.getItem('xinfeimd-spellcheck'),
    cnPref: localStorage.getItem('xinfeimd-cncheck'),
  };
})()`);

const records = [
  { id: "CR114-01", desc: "默认态无拼写波浪线", measured: m.spellErrors, threshold: "= 0", pass: m.spellErrors === 0 },
  { id: "CR114-02", desc: "表格无竖线", measured: `${m.tdBorderLeft}/${m.tdBorderRight}`, threshold: "0px / 0px", pass: m.tdBorderLeft === "0px" && m.tdBorderRight === "0px" },
  { id: "CR114-03", desc: "表格只用横线分层（末行无下边线）", measured: `td=${m.tdBorderBottom} th=${m.thBorderBottom}`, threshold: "td 1px 或 0px(末行) / th 2px", pass: (m.tdBorderBottom === "1px" || m.tdBorderBottom === "0px") && m.thBorderBottom === "2px" },
  { id: "CR114-04", desc: "代码块无 32px 常驻头部", measured: m.prePaddingTop, threshold: "8px", pass: m.prePaddingTop === "8px" },
  { id: "CR114-05", desc: "语言选择器默认隐藏", measured: m.pickerOpacity, threshold: "0", pass: m.pickerOpacity === "0" || m.pickerOpacity === null },
  { id: "CR114-06", desc: "正文与侧栏正常渲染", measured: m.nodes, threshold: "> 100", pass: m.nodes > 100 },
];

const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

const pass = records.filter((r) => r.pass).length;
const result = {
  schema: "xinfeimd.ui-verification/1",
  produced_at: new Date().toISOString(),
  producer: "ci",
  cr: "CR-114",
  records,
  summary: `${pass}/${records.length}`,
  verdict: pass === records.length ? "PASS" : "FAIL",
  measurements: m,
  evidence: [SHOT],
};
fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + "\n");
for (const r of records) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.id} ${r.desc}  实测=${r.measured} 阈值=${r.threshold}`);
console.log(`汇总 ${pass}/${records.length} -> ${OUT}`);
process.exit(pass === records.length ? 0 : 1);
