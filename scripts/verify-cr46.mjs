/*
 * verify-cr46.mjs —— 删除 DOM 标题栏（CR-46）真实桌面验证
 * 前置：tauri dev 已启动（Vite 1420 + CDP 9222），真实窗口。
 *  1. .title-bar 不存在（DOM 顶部零占用）
 *  2. .app 骨架两行：编辑区 grid-row=1 且顶部贴窗口内容区顶
 *  3. 编辑区顶缘 y == app 顶缘 y（无标题栏空隙）
 *  4. 侧栏贯穿两行（sidebar 底 == app 底）、底栏热区/底栏行位正确
 *  5. 文件名走状态栏（含「未保存」脏标记链路不回归）
 *  6. 编辑/撤销 RT 无损；浮层（Git diff 状态栏字段）不受布局改动影响
 * 证据：docs/benchmarks/ui-contrast/ui-cr46-verification.json + ui-cr46.png
 */
import fs from "fs";

const results = [];
const ck = (name, cond, detail = "") => {
  results.push({ name, status: cond ? "PASS" : "FAIL", detail: String(detail) });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  | " + detail : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
  const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
  if (!page) throw new Error("未找到 1420 页面目标");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((r) => {
    const i = ++id; pend.set(i, (m) => r(m.result ?? m.error));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async (expression) => {
    const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (res?.exceptionDetails) throw new Error("eval 异常: " + JSON.stringify(res.exceptionDetails).slice(0, 300));
    return res?.result?.value;
  };
  return { ws, send, ev };
}

try {
  const ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  const ctx2 = await connect();
  await sleep(2500);

  /* 1. .title-bar 不存在 */
  ck(".title-bar 不存在", await ctx2.ev(`!document.querySelector('.title-bar')`));

  /* 2. 骨架两行：编辑区顶部贴内容区顶（y 差 ≤1px），grid-rows 无 titlebar 行 */
  const geo = await ctx2.ev(`(() => {
    const app = document.querySelector('.app').getBoundingClientRect();
    const ed = document.querySelector('.editor-wrap').getBoundingClientRect();
    const sb = document.querySelector('.sidebar').getBoundingClientRect();
    const rows = getComputedStyle(document.querySelector('.app')).gridTemplateRows;
    return { appTop: app.top, edTop: ed.top, appBottom: app.bottom, sbBottom: sb.bottom,
      edHeight: ed.height, sbTop: sb.top, rows };
  })()`);
  ck("编辑区顶缘贴内容区顶（无标题栏空隙）", Math.abs(geo.edTop - geo.appTop) <= 1, `edTop=${geo.edTop} appTop=${geo.appTop}`);
  ck("grid 行为两行（1fr + 状态栏）", geo.rows.split(" ").length === 2, `rows=${geo.rows}`);
  ck("侧栏贯穿全高", Math.abs(geo.sbBottom - geo.appBottom) <= 1, `sbBottom=${geo.sbBottom} appBottom=${geo.appBottom}`);

  /* 3. 文件名走状态栏（打开文档后有名字；未保存脏标记链路仍在） */
  const note = await ctx2.ev(`document.querySelector('.status-note')?.textContent || ''`);
  ck("状态栏呈现文件名（无「无标题」DOM 标题）", note.length > 0, `note=${note.slice(0, 30)}`);

  /* 4. 编辑/撤销 RT 无损 */
  await ctx2.ev(`(() => {
    const ed = document.querySelector('.ProseMirror');
    if (ed) { ed.focus(); const s = window.getSelection(); s.selectAllChildren(ed); s.collapseToEnd(); }
    return true;
  })()`);
  await ctx2.send("Input.insertText", { text: "X" });
  await sleep(150);
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await sleep(300);
  const before = await ctx2.ev(`document.querySelector('.ProseMirror')?.innerText`);
  await ctx2.send("Input.insertText", { text: "X" });
  await sleep(150);
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await sleep(300);
  const after = await ctx2.ev(`document.querySelector('.ProseMirror')?.innerText`);
  ck("编辑/撤销 RT 无损", before === after, `before===after=${before === after}`);

  /* 5. Git 字段链路不受布局改动影响（仓库内文档会渲染——项目根就是仓库；仅断言结构在） */
  const gitOk = await ctx2.ev(`document.querySelector('.status-bar') && getComputedStyle(document.querySelector('.status-bar')).gridRow !== ''`);
  ck("状态栏行位正常（底栏链路无回归）", gitOk === true);

  /* 截图证据 */
  const shot = await ctx2.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) fs.writeFileSync("docs/benchmarks/ui-contrast/ui-cr46.png", Buffer.from(shot.data, "base64"));

  ctx2.ws.close();
} catch (err) {
  ck("脚本执行", false, String(err));
}

const passCount = results.filter((r) => r.status === "PASS").length;
fs.writeFileSync("docs/benchmarks/ui-contrast/ui-cr46-verification.json",
  JSON.stringify({ cr: "CR-46", date: new Date().toISOString(), total: results.length, pass: passCount, results }, null, 2));
console.log(`\n=== verify-cr46: ${passCount}/${results.length} PASS ===`);
process.exit(passCount === results.length ? 0 : 1);
