/*
 * GitDiff 设计预验证（真实 Tauri 桌面窗口 CDP）——不做功能实现，只验设计假设
 * 1) Ctrl+Shift+G 在现有应用中无任何处理器（无冲突，可安全接管）
 * 2) 侧栏三标签布局探针（flex:1 1 0 三等分 + 光学居中可行性）
 * 3) 编辑/撤销 RT 无损基线（验收草案 #8 的前提证明）
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_JSON = "docs/benchmarks/ui-contrast/ui-cr44-design-verify.json";
const OUT_PNG = "docs/benchmarks/ui-contrast/ui-cr44-design-verify.png";
const ROOT = "e:\\MyCode\\xinfeimd\\docs\\benchmarks\\tree-fixture";
const results = [];
let pass = 0, fail = 0, skip = 0;

function ck(name, cond, detail = "") {
  if (cond === null) { skip += 1; results.push({ name, status: "SKIP", detail }); return; }
  if (cond) pass += 1; else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
  console.log(`${cond ? "PASS" : "FAIL"} ${name} :: ${detail}`);
}

async function connect() {
  for (let i = 0; i < 90; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find(t => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
        const send = (method, params = {}) => new Promise(r => { const i2 = ++id; pend.set(i2, m => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: i2, method, params })); });
        const ev = async (exp) => (await send("Runtime.evaluate", { expression: exp, returnByValue: true }))?.result?.value;
        const evAwait = async (exp) => (await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }))?.result?.value;
        return { ws, send, ev, evAwait };
      }
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`无法连接 CDP :${PORT}`);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

try {
  let ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await sleep(2500);

  // ---- 断言 0：现有标签结构（三标签探针的前提） ----
  const tabsInfo = await ctx.ev(`(()=>{
    const tabs = document.querySelector('.sidebar-tabs');
    if (!tabs) return { ok:false };
    const segs = [...tabs.querySelectorAll('.seg-tab')];
    return { ok:true, count:segs.length, labels:segs.map(s=>s.textContent.trim()),
      w:tabs.getBoundingClientRect().width,
      segW:segs.map(s=>Math.round(s.getBoundingClientRect().width*10)/10) };
  })()`);
  ck("现有侧栏标签结构", tabsInfo?.ok && tabsInfo.count === 2, `现有 ${tabsInfo?.count} 个标签 [${tabsInfo?.labels}] 头宽 ${tabsInfo?.w}px`);

  // ---- 断言 1：Ctrl+Shift+G 无冲突（modifiers: Ctrl=2 + Shift=8 = 10） ----
  const before = await ctx.ev(`JSON.stringify({
    active: document.querySelector('.seg-tab.is-active,[class*="active"]')?.textContent?.trim() || null,
    zoom: document.body.style.getPropertyValue('zoom') || getComputedStyle(document.body).zoom,
    panelCount: document.querySelectorAll('.git-diff-panel,[data-git-diff]').length
  })`);
  for (const type of ["keyDown", "keyUp"]) {
    await ctx.send("Input.dispatchKeyEvent", { type, modifiers: 10, key: "g", code: "KeyG", windowsVirtualKeyCode: 71, nativeVirtualKeyCode: 71 });
  }
  await sleep(600);
  const after = await ctx.ev(`JSON.stringify({
    active: document.querySelector('.seg-tab.is-active,[class*="active"]')?.textContent?.trim() || null,
    zoom: document.body.style.getPropertyValue('zoom') || getComputedStyle(document.body).zoom,
    panelCount: document.querySelectorAll('.git-diff-panel,[data-git-diff]').length
  })`);
  ck("Ctrl+Shift+G 无既有处理器（可安全接管）", before === after, `按键前后状态一致 ${before} vs ${after}`);

  // ---- 断言 2：三标签布局探针（克隆真实 .sidebar-tabs 加第三个标签，测后即删） ----
  const probe = await ctx.evAwait(`(async()=>{
    const tabs = document.querySelector('.sidebar-tabs');
    if (!tabs) return { ok:false, reason:'no .sidebar-tabs' };
    const parent = tabs.parentElement;
    const probe = tabs.cloneNode(true);
    probe.setAttribute('data-cr44-probe','1');
    const segs = probe.querySelectorAll('.seg-tab');
    const third = segs[1].cloneNode(true);
    third.textContent = 'Git';
    third.classList.remove('is-active');
    probe.appendChild(third);
    parent.style.position = 'relative';
    probe.style.position = 'absolute';
    probe.style.left = '0'; probe.style.top = '0'; probe.style.visibility = 'hidden';
    probe.style.width = tabs.getBoundingClientRect().width + 'px';
    tabs.insertAdjacentElement('afterend', probe);
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const ws = [...probe.querySelectorAll('.seg-tab')].map(s=>{
      const r = s.getBoundingClientRect();
      const label = s.querySelector('svg,span') || s;
      const lr = label.getBoundingClientRect();
      return Math.round(r.width*10)/10;
    });
    const header = probe.getBoundingClientRect();
    // 光学居中：标签文本在各自单元格内的左右留白差
    const paddings = [...probe.querySelectorAll('.seg-tab')].map(s=>{
      const r = s.getBoundingClientRect();
      const lr = (s.querySelector('span')||s).getBoundingClientRect();
      return { left: Math.round((lr.left-r.left)*10)/10, right: Math.round((r.right-lr.right)*10)/10 };
    });
    probe.remove();
    parent.style.position = '';
    return { ok:true, widths:ws, headerW:Math.round(header.width*10)/10, paddings };
  })()`);
  const wEqual = probe?.ok && Math.abs(probe.widths[0]-probe.widths[1])<=1 && Math.abs(probe.widths[1]-probe.widths[2])<=1;
  ck("三标签 flex:1 1 0 等宽", wEqual, `探针三标签宽度 [${probe?.widths}]px 头宽 ${probe?.headerW}px`);
  const optOk = probe?.ok && probe.paddings.every(p => Math.abs(p.left - p.right) <= 2);
  ck("光学居中（标签文本左右留白差 ≤2px）", optOk, `留白 ${JSON.stringify(probe?.paddings)}`);

  // ---- 断言 3：编辑/撤销 RT 无损基线（验收草案 #8 前提） ----
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(ROOT)}}))`);
  await sleep(800);
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('alert-doc.md'));if(e)e.click();return !!e})()`);
  await sleep(900);
  const mdBefore = await ctx.evAwait(`window.__xinfeimd_readMarkdown ? window.__xinfeimd_readMarkdown() : (document.querySelector('.ProseMirror')?.innerText || '')`);
  // 键入一个字符（先聚焦编辑器，再移到文末）
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');if(ed){ed.focus();const s=window.getSelection();s.selectAllChildren(ed);s.collapseToEnd();}return !!ed})()`);
  await sleep(200);
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx.send("Input.insertText", { text: "x" });
  await sleep(400);
  const mdTyped = await ctx.evAwait(`document.querySelector('.ProseMirror')?.innerText || ''`);
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "z", code: "KeyZ", windowsVirtualKeyCode: 90 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "z", code: "KeyZ", windowsVirtualKeyCode: 90 });
  await sleep(500);
  const mdAfter = await ctx.evAwait(`window.__xinfeimd_readMarkdown ? window.__xinfeimd_readMarkdown() : (document.querySelector('.ProseMirror')?.innerText || '')`);
  ck("键入生效（编辑通道可用）", typeof mdTyped === "string" && mdTyped !== mdBefore, `键入前后内容变化=${mdTyped !== mdBefore}`);
  const rtOk = mdBefore === mdAfter;
  ck("撤销后 RT 无损（基线）", rtOk, `撤销后与原文一致=${rtOk}`);

  // ---- 截图证据 ----
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) { fs.writeFileSync(OUT_PNG, Buffer.from(shot.data, "base64")); console.log("screenshot ->", OUT_PNG); }

  fs.writeFileSync(OUT_JSON, JSON.stringify({
    generated_at: new Date().toISOString(), purpose: "GitDiff 设计预验证（CR-44 前置，未实现）",
    summary: { pass, fail, skip }, results,
  }, null, 2), "utf8");
  console.log(`\n总计 PASS=${pass} FAIL=${fail} SKIP=${skip} -> ${OUT_JSON}`);
  process.exit(fail === 0 ? 0 : 1);
} catch (e) {
  console.error("验证脚本异常:", e.message);
  process.exit(2);
}
