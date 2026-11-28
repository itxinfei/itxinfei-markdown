/*
 * UI-F08 验证：拖拽插入线统一 1px --accent，无大色块/阴影，同一时刻高亮目标 ≤1。
 * 覆盖文件拖拽、图片拖入、表格列宽拖拽三类。真实 Tauri 窗口，CDP 9333。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-f08-verification.json";
const SHOTS = {
  file: "ui-f08-file-drag.png",
  image: "ui-f08-image-drag.png",
  table: "ui-f08-table-drag.png",
};
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-f08.mjs";
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, ...Object.values(SHOTS), "f08-drag-insert-line.md"],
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
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  if (!r?.result?.data) throw new Error("截图失败");
  fs.writeFileSync(`docs/benchmarks/ui-contrast/${name}`, Buffer.from(r.result.data, "base64"));
};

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
  s.documentManager.openPath('E:\\\\docs\\\\drop.md', '# Drop target\\n\\nFirst paragraph.\\n\\nSecond paragraph.\\n');
  await new Promise((r) => setTimeout(r, 700));
  return true;
})()`);

const target = await ev(`(() => {
  const p = [...document.querySelectorAll('.ProseMirror p')].find((el) => el.textContent.includes('Second'));
  const r = p.getBoundingClientRect();
  return { x: r.left + 100, y: r.top + 4 };
})()`);

/* 1. 文件拖拽：1px 全宽线、无阴影、目标 1 个。 */
const fileLine = await ev(`(() => {
  const dt = new DataTransfer();
  dt.items.add(new File(['# Dropped\\n\\nfrom file'], 'dropped.md', { type: 'text/markdown' }));
  const p = [...document.querySelectorAll('.ProseMirror p')].find((el) => el.textContent.includes('Second'));
  p.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: ${target.x}, clientY: ${target.y} }));
  const lines = [...document.querySelectorAll('.drop-insert-line')];
  const line = lines[0];
  const c = line ? getComputedStyle(line) : null;
  return {
    count: lines.length,
    height: c?.height ?? null,
    width: c?.width ?? null,
    background: c?.backgroundColor ?? null,
    shadow: c?.boxShadow ?? null,
    visible: c?.display ?? null,
    contentWidth: Math.round(document.querySelector('.ProseMirror').getBoundingClientRect().width - 60),
    blocks: document.querySelectorAll('.drop-insert-block, .drop-highlight, .drag-overlay').length,
  };
})()`);
rec("F08-FILE", fileLine.count === 1 && fileLine.height === "1px" && fileLine.shadow === "none"
  && fileLine.visible === "block" && fileLine.blocks === 0 ? "pass" : "fail",
  JSON.stringify(fileLine), "文件拖拽只出现 1 条 1px 线、无阴影、无大色块");
await shot(SHOTS.file);

/* 2. 图片拖入：同一条线，不新增第二种高亮。 */
const imageLine = await ev(`(() => {
  document.querySelector('.drop-insert-line').style.display = 'none';
  const dt = new DataTransfer();
  dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], 'dragged.png', { type: 'image/png' }));
  const p = [...document.querySelectorAll('.ProseMirror p')].find((el) => el.textContent.includes('Second'));
  p.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: ${target.x}, clientY: ${target.y} }));
  const lines = [...document.querySelectorAll('.drop-insert-line')];
  const c = lines[0] ? getComputedStyle(lines[0]) : null;
  return {
    count: lines.length,
    height: c?.height ?? null,
    background: c?.backgroundColor ?? null,
    shadow: c?.boxShadow ?? null,
    blocks: document.querySelectorAll('.drop-insert-block, .drop-highlight, .drag-overlay').length,
  };
})()`);
rec("F08-IMAGE", imageLine.count === 1 && imageLine.height === "1px" && imageLine.blocks === 0 ? "pass" : "fail",
  JSON.stringify(imageLine), "图片拖入复用同一条 1px 线，无第二种高亮");
await shot(SHOTS.image);

/* 3. dragleave 收起；真实 drop .md 后新建未保存标签。 */
const dropped = await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  const before = s.tabCount;
  const p = [...document.querySelectorAll('.ProseMirror p')].find((el) => el.textContent.includes('Second'));
  p.dispatchEvent(new DragEvent('dragleave', { bubbles: true, cancelable: true, relatedTarget: document.body }));
  const hidden = getComputedStyle(document.querySelector('.drop-insert-line')).display;
  const dt = new DataTransfer();
  dt.items.add(new File(['# Dropped\\n\\nfrom file'], 'dropped.md', { type: 'text/markdown' }));
  p.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: ${target.x}, clientY: ${target.y} }));
  await new Promise((r) => setTimeout(r, 1200));
  return {
    before,
    after: s.tabCount,
    hidden,
    activeName: s.fileName,
    doc: s.currentDoc.slice(0, 24),
    lineDisplay: getComputedStyle(document.querySelector('.drop-insert-line')).display,
  };
})()`);
rec("F08-DROP", dropped.after === dropped.before + 1 && dropped.activeName === "dropped.md"
  && dropped.doc.includes("# Dropped") && dropped.hidden === "none" && dropped.lineDisplay === "none" ? "pass" : "fail",
  JSON.stringify(dropped), "dragleave/drop 后线收起；拖入 .md 新建未保存标签并载入内容");

/* 4. 表格列宽：自绘唯一 1px 线，隐藏插件重复 handle，拖拽真实改变列宽。 */
await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  s.documentManager.openPath('E:\\\\docs\\\\table.md', '# Table\\n\\n| A | B | C |\\n| --- | --- | --- |\\n| 1 | 2 | 3 |\\n');
  await new Promise((r) => setTimeout(r, 700));
  return true;
})()`);
const cells = await ev(`(() => [...document.querySelectorAll('.ProseMirror th')].map((c) => { const r = c.getBoundingClientRect(); return { right: r.right, top: r.top, bottom: r.bottom, width: r.width }; }))()`);
const first = cells[0];
const midY = (first.top + first.bottom) / 2;
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: first.right - 1, y: midY, buttons: 0 });
await sleep(200);
const hover = await ev(`(() => {
  const lines = [...document.querySelectorAll('.table-resize-line')];
  const c = lines[0] ? getComputedStyle(lines[0]) : null;
  const handles = [...document.querySelectorAll('.column-resize-handle')].filter((el) => getComputedStyle(el).display !== 'none');
  return {
    count: lines.length,
    width: c?.width ?? null,
    background: c?.backgroundColor ?? null,
    shadow: c?.boxShadow ?? null,
    visiblePluginHandles: handles.length,
    cursor: document.querySelector('.ProseMirror')?.classList.contains('resize-cursor'),
  };
})()`);
rec("F08-TABLE", hover.count === 1 && hover.width === "1px" && hover.visiblePluginHandles === 0
  && hover.shadow === "none" && hover.cursor === true ? "pass" : "fail",
  JSON.stringify(hover), "表格拖拽只有 1 条 1px 线，插件重复 handle 全隐藏，光标 col-resize");
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: first.right - 1, y: midY, button: "left", buttons: 1, clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: first.right + 79, y: midY, button: "left", buttons: 1 });
await sleep(200);
const during = await ev(`(() => {
  const lines = [...document.querySelectorAll('.table-resize-line')];
  return {
    count: lines.length,
    cellWidths: [...document.querySelectorAll('.ProseMirror th')].map((c) => Math.round(c.getBoundingClientRect().width)),
    visiblePluginHandles: [...document.querySelectorAll('.column-resize-handle')].filter((el) => getComputedStyle(el).display !== 'none').length,
  };
})()`);
rec("F08-TABLE-DRAG", during.count === 1 && during.visiblePluginHandles === 0 && during.cellWidths[0] >= cells[0].width + 40 ? "pass" : "fail",
  JSON.stringify({ before: Math.round(cells[0].width), during }), "拖拽中仍只有 1 条线；首列实际加宽 ≥40px");
await shot(SHOTS.table);
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: first.right + 79, y: midY, button: "left", buttons: 0, clickCount: 1 });
await sleep(250);

rec("F08-ERRORS", events.exceptions.length === 0 && events.consoleErrors.length === 0 ? "pass" : "fail",
  JSON.stringify(events), "文件/图片/表格拖拽期间无未捕获异常与 console error");

await send("Emulation.clearDeviceMetricsOverride", {});
const meta = { cr: "UI-F08", environment: ENV, command: CMD, produced_at: NOW };
fs.writeFileSync(OUT, JSON.stringify({ meta, records }, null, 2) + "\n");
console.log(JSON.stringify({ meta, records }, null, 2));
ws.close();
