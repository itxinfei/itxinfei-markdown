/*
 * UI-K05 验证：用户 CSS / 平台预设只作用于编辑区，不污染 chrome。
 * 反证：* { color: red } 注入 + default/github/gitee 三预设，chrome 像素差 0、红像素 0。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-k05-verification.json";
const SHOTS = {
  red: "ui-k05-red-injection.png",
  github: "ui-k05-github.png",
  gitee: "ui-k05-gitee.png",
};
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-k05.mjs";
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, ...Object.values(SHOTS), "k05-scope-isolation.md"],
  });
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
        const events = { exceptions: [], consoleErrors: [] };
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
          if (m.method === "Runtime.exceptionThrown") events.exceptions.push(m.params?.exceptionDetails?.text || "unknown");
          if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
            events.consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
          }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id;
          pend.set(n, (m) => r(m));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = async (expression) => {
          const msg = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          const payload = msg?.result;
          if (payload?.exceptionDetails) throw new Error("eval: " + JSON.stringify(payload.exceptionDetails).slice(0, 300));
          return payload?.result?.value;
        };
        await send("Runtime.enable");
        return { ws, send, ev, events };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { ev, send, events, ws } = await connect();
const fullShot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  if (!r?.result?.data) throw new Error("截图失败");
  fs.writeFileSync(`docs/benchmarks/ui-contrast/${name}`, Buffer.from(r.result.data, "base64"));
};
const clipShot = async (clip) => {
  /* DPR=2 时 scale:0.5，截图回到 1x，宽度正好等于 CSS 像素，避免把编辑区裁进 chrome 统计。 */
  const r = await send("Page.captureScreenshot", { format: "png", clip: { ...clip, scale: 0.5 } });
  if (!r?.result?.data) throw new Error("clip 截图失败");
  return r.result.data;
};
const pixelStats = async (b64) => ev(`(async () => {
  const img = new Image();
  img.src = 'data:image/png;base64,${b64}';
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height).data;
  let red = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 200 && data[i + 1] < 80 && data[i + 2] < 80 && data[i + 3] > 0) red += 1;
  }
  return { width: img.width, height: img.height, red };
})()`);
const pixelDiff = async (a, b) => ev(`(async () => {
  const load = async (src) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, img.width, img.height);
  };
  const a = await load(${JSON.stringify(a)});
  const b = await load(${JSON.stringify(b)});
  if (a.width !== b.width || a.height !== b.height) return { diff: -1, width: [a.width, b.width] };
  let diff = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (Math.abs(a.data[i] - b.data[i]) > 8
      || Math.abs(a.data[i + 1] - b.data[i + 1]) > 8
      || Math.abs(a.data[i + 2] - b.data[i + 2]) > 8) diff += 1;
  }
  return { diff, width: a.width, height: a.height };
})()`);

const TOP = { x: 0, y: 0, width: 1200, height: 32 };
const SIDEBAR = { x: 0, y: 0, width: 375, height: 780 };
let sidebarClip = { ...SIDEBAR };
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 2, mobile: false });
await send("Page.reload", { ignoreCache: true });
await sleep(3500);
await ev(`(async () => {
  for (let i = 0; i < 80; i += 1) {
    const s = document.querySelector('#app')?.__vue_app__?._instance?.setupState;
    if (document.querySelector('.ProseMirror') && s?.documentManager) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);
await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  s.documentManager.openPath('E:\\\\docs\\\\scope-a.md', '# Scope A\\n\\nEditor text');
  await new Promise((r) => setTimeout(r, 250));
  s.documentManager.openPath('E:\\\\docs\\\\scope-b.md', '# Scope B\\n\\nSecond doc');
  await new Promise((r) => setTimeout(r, 550));
  return true;
})()`);

/* 1. 基线：2 文档、默认预设、无用户 CSS；记录 top chrome + sidebar 像素。 */
const layout = await ev(`(() => {
  const side = document.querySelector('.sidebar')?.getBoundingClientRect();
  return { sidebarRight: side ? Math.round(side.right) : 270 };
})()`);
sidebarClip = { ...SIDEBAR, width: layout.sidebarRight };
const baseTop = await clipShot(TOP);
const baseSide = await clipShot(sidebarClip);
const base = await ev(`(() => {
  const style = document.querySelector('#xinfeimd-scoped-editor-css')?.textContent ?? '';
  return { preset: localStorage.getItem('xinfeimd-css-preset') || 'default', style, tabs: document.querySelectorAll('.doc-tab').length };
})()`);

/* 2. * { color:red } 注入：编辑区变红，chrome 红像素 0、像素差 0。 */
await ev(`(() => {
  localStorage.setItem('xinfeimd-css-preset', 'default');
  localStorage.setItem('xinfeimd-user-css', '* { color: red; }');
  window.dispatchEvent(new CustomEvent('xinfeimd:editor-css-change'));
  return true;
})()`);
await sleep(400);
const injected = await ev(`(() => {
  const style = document.querySelector('#xinfeimd-scoped-editor-css')?.textContent ?? '';
  const editor = document.querySelector('.editor-content .ProseMirror p') ?? document.querySelector('.ProseMirror p');
  const chrome = ['.sidebar', '.status-note', '.doc-tab.active'].map((sel) => {
    const el = document.querySelector(sel);
    return { sel, color: el ? getComputedStyle(el).color : null };
  });
  return { style, editorColor: editor ? getComputedStyle(editor).color : null, chrome };
})()`);
const redTop = await clipShot(TOP);
const redSide = await clipShot(sidebarClip);
const redTopStats = await pixelStats(redTop);
const redSideStats = await pixelStats(redSide);
const redTopDiff = await pixelDiff(baseTop, redTop);
const redSideDiff = await pixelDiff(baseSide, redSide);
await fullShot(SHOTS.red);
rec("K05-INJECT", injected.editorColor === "rgb(255, 0, 0)" && injected.style.includes(".editor-content *")
  && injected.style.includes("color: red !important") ? "pass" : "fail",
  JSON.stringify({ editorColor: injected.editorColor, scoped: injected.style.slice(0, 120), chrome: injected.chrome }),
  "用户 * { color:red } 重绑到 .editor-content *；编辑区文字变红");
rec("K05-RED-ZERO", redTopStats.red === 0 && redSideStats.red === 0 ? "pass" : "fail",
  JSON.stringify({ top: redTopStats, sidebar: redSideStats }), "chrome 顶栏/侧栏红色像素均为 0");
rec("K05-PIXEL-DIFF", redTopDiff.diff === 0 && redSideDiff.diff === 0 ? "pass" : "fail",
  JSON.stringify({ top: redTopDiff, sidebar: redSideDiff }), "注入前后 chrome 像素差 0");

/* 3. 清空用户 CSS，default/github/gitee 三预设：chrome 仍与基线差 0。 */
const presetResults = [];
for (const preset of ["default", "github", "gitee"]) {
  await ev(`(() => {
    localStorage.setItem('xinfeimd-css-preset', '${preset}');
    localStorage.removeItem('xinfeimd-user-css');
    window.dispatchEvent(new CustomEvent('xinfeimd:editor-css-change'));
    return true;
  })()`);
  await sleep(350);
  const top = await clipShot(TOP);
  const side = await clipShot(sidebarClip);
  const topDiff = await pixelDiff(baseTop, top);
  const sideDiff = await pixelDiff(baseSide, side);
  const style = await ev(`document.querySelector('#xinfeimd-scoped-editor-css')?.textContent ?? ''`);
  presetResults.push({ preset, topDiff, sideDiff, scoped: preset === "default" ? style.trim() === "" || style.includes(".editor-content") : style.includes(".editor-content"), unscopedRoot: /\n\s*(html|body)\s*\{/.test(style) });
  if (preset === "github") await fullShot(SHOTS.github);
  if (preset === "gitee") await fullShot(SHOTS.gitee);
}
rec("K05-PRESETS", presetResults.every((p) => p.topDiff.diff === 0 && p.sideDiff.diff === 0 && p.scoped && !p.unscopedRoot) ? "pass" : "fail",
  JSON.stringify(presetResults), "default/github/gitee 三预设 chrome 像素差 0；预设选择器全部 .editor-content 作用域");

rec("K05-ERRORS", events.exceptions.length === 0 && events.consoleErrors.length === 0 ? "pass" : "fail",
  JSON.stringify(events), "CSS 注入与预设切换期间无未捕获异常与 console error");

await send("Emulation.clearDeviceMetricsOverride", {});
const meta = { cr: "UI-K05", environment: ENV, command: CMD, produced_at: NOW };
fs.writeFileSync(OUT, JSON.stringify({ meta, records }, null, 2) + "\n");
console.log(JSON.stringify({ meta, records }, null, 2));
ws.close();
