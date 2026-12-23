/*
 * UI-F02 六态矩阵证据（半自动）：7 类控件 × 默认/hover/active/focus/disabled/选中。
 * 只采集真实 Tauri 窗口的计算样式与截图，不做通过裁决；F02 仍须人工目检签字。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const DIR = "docs/benchmarks/ui-f02";
const JSON_OUT = "docs/benchmarks/ui-contrast/ui-f02-verification.json";
const MATRIX = "ui-f02-six-state-matrix.png";
const CONTEXT = "ui-f02-prefs-context.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/capture-f02.mjs";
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
          if (payload?.exceptionDetails) throw new Error("eval: " + (payload.exceptionDetails.exception?.description || JSON.stringify(payload.exceptionDetails)).slice(0, 500));
          return payload?.result?.value;
        };
        await send("Runtime.enable");
        await send("DOM.enable");
        await send("CSS.enable");
        return { ws, send, ev, events };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { ev, send, events, ws } = await connect();
const mouseAway = () => send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1195, y: 8, buttons: 0 });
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
  s.documentManager.openPath('E:\\\\docs\\\\state-a.md', '# State A\\n\\nAlpha');
  await new Promise((r) => setTimeout(r, 250));
  s.documentManager.openPath('E:\\\\docs\\\\state-b.md', '# State B\\n\\nBeta');
  await new Promise((r) => setTimeout(r, 500));
  localStorage.setItem('xinfeimd-css-preset', 'default');
  localStorage.removeItem('xinfeimd-user-css');
  window.dispatchEvent(new CustomEvent('xinfeimd:editor-css-change'));
  return true;
})()`);
await sleep(300);

const TARGET_ATTR = "data-f02-target";
const states = ["default", "hover", "active", "focus", "disabled", "selected"];

async function markTarget(expr) {
  const ok = await ev(`(() => {
    for (const el of document.querySelectorAll('[${TARGET_ATTR}]')) el.removeAttribute('${TARGET_ATTR}');
    const el = ${expr};
    if (!el) return false;
    el.setAttribute('${TARGET_ATTR}', '1');
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    return true;
  })()`);
  if (!ok) throw new Error("target not found: " + expr);
  await sleep(150);
  const doc = await send("DOM.getDocument", { depth: 1 });
  const q = await send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: `[${TARGET_ATTR}="1"]` });
  if (!q?.result?.nodeId) throw new Error("node not found");
  return q.result.nodeId;
}

async function styleOf() {
  return ev(`(() => {
    const el = document.querySelector('[${TARGET_ATTR}]');
    if (!el) return null;
    const c = getComputedStyle(el);
    const knob = el.querySelector('.prefs-knob');
    const kc = knob ? getComputedStyle(knob) : null;
    return {
      color: c.color,
      background: c.backgroundColor,
      borderColor: c.borderColor,
      fontWeight: c.fontWeight,
      outlineStyle: c.outlineStyle,
      outlineWidth: c.outlineWidth,
      outlineColor: c.outlineColor,
      opacity: c.opacity,
      knobBackground: kc ? kc.backgroundColor : null,
      knobTransform: kc ? getComputedStyle(knob, '::after').transform : null,
    };
  })()`);
}

async function capture(expr, state, opts = {}) {
  const nodeId = await markTarget(expr);
  await mouseAway();
  await ev(`document.activeElement?.blur?.()`);
  let forced = [];
  if (state === "hover") forced = ["hover"];
  if (state === "active") forced = ["active"];
  if (state === "focus") forced = ["focus", "focus-visible"];
  await send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: forced });
  let disabledSet = false;
  if (state === "disabled" && opts.disabledAttr !== false) {
    await send("DOM.setAttributeValue", { nodeId, name: "disabled", value: "disabled" });
    disabledSet = true;
  }
  if (state === "selected" && opts.selectText) {
    await ev(`(() => { const el = document.querySelector('[${TARGET_ATTR}]'); el.focus(); el.setSelectionRange(0, Math.min(4, el.value.length)); return el.value.slice(0, 4); })()`);
  }
  await sleep(220);
  const style = await styleOf();
  const rect = await ev(`document.querySelector('[${TARGET_ATTR}]').getBoundingClientRect().toJSON()`);
  const clip = {
    x: Math.max(0, rect.left - 10),
    y: Math.max(0, rect.top - 8),
    width: Math.min(1200 - Math.max(0, rect.left - 10), rect.width + 20),
    height: Math.min(780 - Math.max(0, rect.top - 8), rect.height + 16),
    scale: 2,
  };
  const shot = await send("Page.captureScreenshot", { format: "png", clip });
  if (!shot?.result?.data) throw new Error("截图失败 " + state);
  const b64 = shot.result.data;
  const png = pathSafe(`${opts.slug}-${state}.png`);
  fs.writeFileSync(`${DIR}/${png}`, Buffer.from(b64, "base64"));
  if (disabledSet) {
    await send("DOM.removeAttribute", { nodeId, name: "disabled" });
  }
  await send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
  return { state, png, style, rect, b64 };
}

function pathSafe(s) {
  return s.replace(/[^a-zA-Z0-9_-]/g, "-");
}

fs.mkdirSync(DIR, { recursive: true });
const rows = [];

/* 行 1：侧栏分段标签（大纲默认、文件选中）。 */
rows.push({
  name: "侧栏分段标签",
  slug: "seg-tab",
  states: [
    await capture(`document.querySelectorAll('.seg-tab')[1]`, "default", { slug: "seg-tab" }),
    await capture(`document.querySelectorAll('.seg-tab')[1]`, "hover", { slug: "seg-tab" }),
    await capture(`document.querySelectorAll('.seg-tab')[1]`, "active", { slug: "seg-tab" }),
    await capture(`document.querySelectorAll('.seg-tab')[1]`, "focus", { slug: "seg-tab" }),
    await capture(`document.querySelectorAll('.seg-tab')[1]`, "disabled", { slug: "seg-tab" }),
    await capture(`document.querySelectorAll('.seg-tab')[0]`, "selected", { slug: "seg-tab" }),
  ],
});

/* 行 2：侧栏底部入口（主页默认、AI 选中）。 */
const footerDefault = await capture(`document.querySelectorAll('.footer-entry')[0]`, "default", { slug: "footer-entry" });
rows.push({
  name: "侧栏底部入口",
  slug: "footer-entry",
  states: [
    footerDefault,
    await capture(`document.querySelectorAll('.footer-entry')[0]`, "hover", { slug: "footer-entry" }),
    await capture(`document.querySelectorAll('.footer-entry')[0]`, "active", { slug: "footer-entry" }),
    await capture(`document.querySelectorAll('.footer-entry')[0]`, "focus", { slug: "footer-entry" }),
    await capture(`document.querySelectorAll('.footer-entry')[0]`, "disabled", { slug: "footer-entry" }),
    await (async () => {
      await ev(`document.querySelectorAll('.footer-entry')[2].click()`);
      await sleep(500);
      return capture(`document.querySelectorAll('.footer-entry')[2]`, "selected", { slug: "footer-entry" });
    })(),
  ],
});
await ev(`document.querySelectorAll('.seg-tab')[0].click()`);
await sleep(300);

/* 打开偏好设置。 */
await ev(`(async () => { const s=document.querySelector('#app').__vue_app__._instance.setupState; s.prefsOpen = true; await new Promise((r)=>setTimeout(r,450)); return !!document.querySelector('.prefs-dialog'); })()`);
const full = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(`docs/benchmarks/ui-contrast/${CONTEXT}`, Buffer.from(full.result.data, "base64"));

/* 行 3：设置导航项（编辑器默认、外观选中）。 */
rows.push({
  name: "设置导航项",
  slug: "prefs-nav",
  states: [
    await capture(`[...document.querySelectorAll('.prefs-nav-item')].find(e => e.textContent.trim() === '编辑')`, "default", { slug: "prefs-nav" }),
    await capture(`[...document.querySelectorAll('.prefs-nav-item')].find(e => e.textContent.trim() === '编辑')`, "hover", { slug: "prefs-nav" }),
    await capture(`[...document.querySelectorAll('.prefs-nav-item')].find(e => e.textContent.trim() === '编辑')`, "active", { slug: "prefs-nav" }),
    await capture(`[...document.querySelectorAll('.prefs-nav-item')].find(e => e.textContent.trim() === '编辑')`, "focus", { slug: "prefs-nav" }),
    await capture(`[...document.querySelectorAll('.prefs-nav-item')].find(e => e.textContent.trim() === '编辑')`, "disabled", { slug: "prefs-nav" }),
    await capture(`[...document.querySelectorAll('.prefs-nav-item')].find(e => e.textContent.trim() === '外观')`, "selected", { slug: "prefs-nav" }),
  ],
});

/* 行 4：设置单选块（GitHub 默认、默认选中）。 */
rows.push({
  name: "设置单选块",
  slug: "prefs-option",
  states: [
    await capture(`document.querySelector('.prefs-option[data-pref="css-github"]')`, "default", { slug: "prefs-option" }),
    await capture(`document.querySelector('.prefs-option[data-pref="css-github"]')`, "hover", { slug: "prefs-option" }),
    await capture(`document.querySelector('.prefs-option[data-pref="css-github"]')`, "active", { slug: "prefs-option" }),
    await capture(`document.querySelector('.prefs-option[data-pref="css-github"]')`, "focus", { slug: "prefs-option" }),
    await capture(`document.querySelector('.prefs-option[data-pref="css-github"]')`, "disabled", { slug: "prefs-option" }),
    await capture(`document.querySelector('.prefs-option[data-pref="css-default"]')`, "selected", { slug: "prefs-option" }),
  ],
});

/* 切到图片页：行 5 开关、行 6 输入框。 */
await ev(`[...document.querySelectorAll('.prefs-nav-item')].find(e => e.textContent.trim() === '图片与安全').click()`);
await sleep(350);
rows.push({
  name: "设置开关",
  slug: "prefs-switch",
  states: [
    await capture(`document.querySelector('.prefs-switch[data-pref="trust-embeds"]')`, "default", { slug: "prefs-switch" }),
    await capture(`document.querySelector('.prefs-switch[data-pref="trust-embeds"]')`, "hover", { slug: "prefs-switch" }),
    await capture(`document.querySelector('.prefs-switch[data-pref="trust-embeds"]')`, "active", { slug: "prefs-switch" }),
    await capture(`document.querySelector('.prefs-switch[data-pref="trust-embeds"]')`, "focus", { slug: "prefs-switch" }),
    await capture(`document.querySelector('.prefs-switch[data-pref="trust-embeds"]')`, "disabled", { slug: "prefs-switch" }),
    await (async () => {
      await ev(`document.querySelector('.prefs-switch[data-pref="trust-embeds"]').click()`);
      await sleep(250);
      return capture(`document.querySelector('.prefs-switch[data-pref="trust-embeds"]')`, "selected", { slug: "prefs-switch" });
    })(),
  ],
});
await ev(`document.querySelector('.prefs-switch[data-pref="trust-embeds"]').click()`);
await sleep(200);
rows.push({
  name: "设置输入框",
  slug: "prefs-input",
  states: [
    await capture(`document.querySelector('.prefs-input[data-pref="image-root"]')`, "default", { slug: "prefs-input" }),
    await capture(`document.querySelector('.prefs-input[data-pref="image-root"]')`, "hover", { slug: "prefs-input" }),
    await capture(`document.querySelector('.prefs-input[data-pref="image-root"]')`, "active", { slug: "prefs-input" }),
    await capture(`document.querySelector('.prefs-input[data-pref="image-root"]')`, "focus", { slug: "prefs-input" }),
    await capture(`document.querySelector('.prefs-input[data-pref="image-root"]')`, "disabled", { slug: "prefs-input" }),
    await capture(`document.querySelector('.prefs-input[data-pref="image-root"]')`, "selected", { slug: "prefs-input", selectText: true }),
  ],
});

/* 切到导出页：新增 1 条，取第二条「下移」为可用按钮、第一条「上移」为真实 disabled。 */
await ev(`[...document.querySelectorAll('.prefs-nav-item')].find(e => e.textContent.trim() === '导出').click()`);
await sleep(350);
await ev(`document.querySelector('.prefs-add').click()`);
await sleep(400);
rows.push({
  name: "导出小按钮",
  slug: "export-mini",
  states: [
    await capture(`document.querySelectorAll('.export-mini')[1]`, "default", { slug: "export-mini" }),
    await capture(`document.querySelectorAll('.export-mini')[1]`, "hover", { slug: "export-mini" }),
    await capture(`document.querySelectorAll('.export-mini')[1]`, "active", { slug: "export-mini" }),
    await capture(`document.querySelectorAll('.export-mini')[1]`, "focus", { slug: "export-mini" }),
    await capture(`document.querySelectorAll('.export-mini')[0]`, "disabled", { slug: "export-mini" }),
    await (async () => {
      /* 选中态 = 自定义导出行被选中（真实 click 行，按钮边框随行态变化）。 */
      await ev(`document.querySelectorAll('.export-entry')[0].click()`);
      await sleep(220);
      return capture(`document.querySelectorAll('.export-mini')[1]`, "selected", { slug: "export-mini" });
    })(),
  ],
});

/* 计算样式判定义：与默认态一致则记“无视觉差异”，不做通过裁决。 */
function styleKey(s) {
  return JSON.stringify(s);
}
for (const row of rows) {
  const def = row.states[0].style;
  row.states = row.states.map((s) => {
    if (s.unsupported) return { ...s, defined: false, note: s.unsupported };
    if (s.state === "selected" || s.state === "default") return { ...s, defined: true };
    return { ...s, defined: styleKey(s.style) !== styleKey(def), note: styleKey(s.style) === styleKey(def) ? "与默认态无视觉差异" : "" };
  });
}

/* 组装矩阵：7 行 × 6 态。 */
const cellW = 430;
const cellH = 126;
const labelW = 230;
const headerH = 56;
const canvasW = labelW + cellW * 6;
const canvasH = headerH + cellH * rows.length;
await ev(`(() => {
  const c = document.createElement('canvas');
  c.width = ${canvasW}; c.height = ${canvasH};
  c.id = '__f02_matrix'; c.style.position = 'fixed'; c.style.left = '-9999px'; document.body.appendChild(c);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#d8d8d8'; ctx.lineWidth = 1;
  ctx.font = "600 15px 'Noto Sans SC', 'Noto Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif";
  ctx.fillStyle = '#333333';
  const labels = ['默认', 'hover', 'active', 'focus', 'disabled', '选中'];
  for (let col = 0; col < 6; col += 1) {
    ctx.fillText(labels[col], ${labelW} + col * ${cellW} + 14, 34);
    ctx.strokeStyle = '#d8d8d8';
    ctx.beginPath(); ctx.moveTo(${labelW} + col * ${cellW}, 0); ctx.lineTo(${labelW} + col * ${cellW}, c.height); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(0, ${headerH}); ctx.lineTo(c.width, ${headerH}); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(${labelW}, 0); ctx.lineTo(${labelW}, c.height); ctx.stroke();
  window.__f02ctx = ctx;
  return true;
})()`);

for (let r = 0; r < rows.length; r += 1) {
  await ev(`(() => {
    const ctx = window.__f02ctx;
    const label = ${JSON.stringify(rows[r].name)};
    ctx.save();
    ctx.fillStyle = '#333333';
    ctx.font = "600 15px 'Noto Sans SC', 'Noto Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif";
    ctx.fillText(label, 16, ${headerH + r * cellH + 56});
    ctx.font = "12px 'Noto Sans SC', 'Noto Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif";
    ctx.fillStyle = '#777777';
    ctx.fillText(${JSON.stringify(rows[r].slug)}, 16, ${headerH + r * cellH + 78});
    ctx.beginPath(); ctx.moveTo(0, ${headerH + r * cellH}); ctx.lineTo(${canvasW}, ${headerH + r * cellH}); ctx.strokeStyle = '#e5e5e5'; ctx.stroke();
    ctx.restore();
    return true;
  })()`);
  for (let c = 0; c < 6; c += 1) {
    const state = rows[r].states[c];
    const cellLeft = labelW + c * cellW;
    const cellTop = headerH + r * cellH;
    if (state.b64) {
      await ev(`(async () => {
        const img = new Image();
        img.src = 'data:image/png;base64,${state.b64}';
        await img.decode();
        const ctx = window.__f02ctx;
        const maxW = ${cellW - 28}, maxH = ${cellH - 34};
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = img.width * scale, h = img.height * scale;
        ctx.drawImage(img, ${cellLeft + 14} + (maxW - w) / 2, ${cellTop + 8} + (maxH - h) / 2, w, h);
        return true;
      })()`);
    } else {
      await ev(`(() => {
        const ctx = window.__f02ctx;
        ctx.fillStyle = '#f4f4f4';
        ctx.fillRect(${cellLeft + 12}, ${cellTop + 8}, ${cellW - 24}, ${cellH - 34});
        ctx.fillStyle = '#999999';
        ctx.font = "13px 'Noto Sans SC', 'Noto Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif";
        ctx.fillText('无选中语义', ${cellLeft + 150}, ${cellTop + 56});
        return true;
      })()`);
    }
    await ev(`(() => {
      const ctx = window.__f02ctx;
      ctx.font = "12px 'Noto Sans SC', 'Noto Sans SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif";
      ctx.fillStyle = ${state.defined ? "'#2f7d46'" : "'#b42318'"};
      const text = ${state.defined ? JSON.stringify(state.state === "selected" ? "已定义" : "已定义") : JSON.stringify(state.note || "无视觉定义")};
      ctx.fillText(text, ${cellLeft + 14}, ${cellTop + cellH - 10});
      return true;
    })()`);
  }
}
const dataUrl = await ev(`document.getElementById('__f02_matrix').toDataURL('image/png')`);
fs.writeFileSync(`docs/benchmarks/ui-contrast/${MATRIX}`, Buffer.from(dataUrl.split(",")[1], "base64"));

const coverage = {
  controls: rows.length,
  cells: rows.length * 6,
  defined: rows.reduce((n, row) => n + row.states.filter((s) => s.defined).length, 0),
  per_control: rows.map((row) => ({
    name: row.name,
    states: Object.fromEntries(row.states.map((s) => [s.state, s.defined ? "defined" : "missing"])),
  })),
};
const record = {
  gate_id: "G-08",
  requirement_id: "UI-F02",
  verdict: coverage.defined === coverage.cells ? "machine-pass" : "fail",
  measured: JSON.stringify(coverage),
  threshold: "控件清单 × 6 态截图矩阵，覆盖率 100%；机器矩阵与人工目检分别留痕",
  environment: ENV,
  command: CMD,
  produced_at: NOW,
  producer: "ci",
  evidence_files: [
    JSON_OUT,
    `docs/benchmarks/ui-contrast/${MATRIX}`,
    `docs/benchmarks/ui-contrast/${CONTEXT}`,
    "f02-six-state-matrix.md",
  ],
  human_signature: null,
  rows: rows.map((r) => ({
    name: r.name,
    slug: r.slug,
    states: r.states.map((s) => ({ state: s.state, png: s.png ? `${DIR}/${s.png}` : null, defined: s.defined, note: s.note || "", style: s.style, rect: s.rect })),
  })),
};
fs.writeFileSync(JSON_OUT, JSON.stringify({ meta: { cr: "UI-F02", environment: ENV, command: CMD, produced_at: NOW }, records: [record] }, null, 2) + "\n");
console.log(JSON.stringify({ coverage, errors: events, out: JSON_OUT, matrix: MATRIX }, null, 2));
ws.close();
