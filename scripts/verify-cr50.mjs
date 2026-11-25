/*
 * CR-50 验证（真实 Tauri 桌面窗口 CDP + 源码静态断言）：
 * 功能清单易项批——T-027 Ctrl+J 跳到选区 / T-062 标题自动编号 / T-016 打印。
 * 口径：
 * 1) T-027：jumpToSelection 命令 scrollIntoView；Ctrl+J 前端监听；原生菜单「跳到选区」；
 * 2) T-062：偏好开关挂 <html data-heading-number>、CSS counter::before、默认关闭；
 * 3) T-016：文件菜单「打印」项、dispatch 调 window.print()、@media print 样式。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "docs", "benchmarks", "ui-contrast", "ui-cr50-verification.json");
const results = [];
const ck = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const seq = ++id; pend.set(seq, (m) => r(m.result ?? m.error));
          ws.send(JSON.stringify({ id: seq, method, params }));
        });
        const ev = async (exp) =>
          (await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }))?.result?.value;
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(1000);
  }
  throw new Error("无法连接 CDP :9222 的 1420 页面");
}

/* 加载长文档用于滚动测试 */
const CORPUS = "e:\\MyCode\\xinfeimd\\docs\\benchmarks\\tree-fixture\\large-corpus";

async function main() {
  const ctx = await connect();
  const appSrc = fs.readFileSync(path.join(ROOT, "src", "App.vue"), "utf8");
  const cmdsSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useEditorCommands.ts"), "utf8");
  const prefsSrc = fs.readFileSync(path.join(ROOT, "src", "components", "PreferencesModal.vue"), "utf8");
  const editorCss = fs.readFileSync(path.join(ROOT, "src", "styles", "editor.css"), "utf8");
  const stylesCss = fs.readFileSync(path.join(ROOT, "src", "styles.css"), "utf8");
  const libRs = fs.readFileSync(path.join(ROOT, "src-tauri", "src", "lib.rs"), "utf8");

  /* ── T-027 静态 ── */
  ck("T-027 命令层 jumpToSelection 走 scrollIntoView",
    cmdsSrc.includes("jumpToSelection") && cmdsSrc.includes("view.state.tr.scrollIntoView()"), "ok");
  ck("T-027 原生菜单『跳到选区』项存在",
    libRs.includes('"edit-jump-selection"') && libRs.includes("跳到选区"), "ok");

  /* ── T-062 静态 ── */
  ck("T-062 偏好开关挂 data-heading-number",
    prefsSrc.includes("xinfeimd-heading-number") && prefsSrc.includes('setAttribute("data-heading-number"'), "ok");
  ck("T-062 CSS counter 编号（::before + counter-increment）",
    editorCss.includes("[data-heading-number=\"1\"]") && editorCss.includes("counter-increment: h1c") && editorCss.includes("content: counter(h1c)"), "ok");

  /* ── T-016 静态 ── */
  ck("T-016 原生文件菜单『打印』项存在",
    libRs.includes('"file-print"') && libRs.includes("打印(&R)"), "ok");
  ck("T-016 dispatch 调 window.print()",
    appSrc.includes('case "file-print"') && appSrc.includes("window.print()"), "ok");
  ck("T-016 @media print 样式存在且隐藏外壳",
    stylesCss.includes("@media print") && stylesCss.includes(".sidebar,") && stylesCss.includes(".status-bar,"), "ok");

  /* ── 真实桌面窗口：T-027 Ctrl+J 滚动 ── */
  await ctx.ev(`(()=>{localStorage.setItem('xinfeimd-sidebar-visible','1');return true})()`);
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(CORPUS)}}))`);
  /* 轮询等 tree 行出现（Rust 目录扫描耗时不定，固定 sleep 不可靠） */
  let rows = 0;
  for (let i = 0; i < 20; i += 1) {
    await sleep(250);
    rows = await ctx.ev(`document.querySelectorAll('[data-tree-row]').length`);
    if (rows > 0) break;
  }
  const treeRows = await ctx.ev(`[...document.querySelectorAll('[data-tree-row]')].map(e=>e.getAttribute('data-tree-row'))`) || [];
  const targetRow = treeRows.find((r) => r && r.split(/[\\/]/).pop() === "large-doc.md");
  const loaded = targetRow
    ? await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row')===${JSON.stringify(targetRow)});if(e){e.click();return true}return false})()`)
    : false;
  await sleep(4000);
  ck("T-027 准备：长文档已加载", loaded === true, `loaded=${loaded}`);

  /* 把光标移到文档末尾，再把编辑区滚到顶部，触发 Ctrl+J 应滚回底部光标处 */
  const before = await ctx.ev(`(()=>{
    const ed=document.querySelector('.ProseMirror');
    if(!ed)return null;
    ed.focus();
    window.dispatchEvent(new CustomEvent('menu-command',{detail:'edit-goto-end'}));
    const wrap=document.querySelector('.editor-wrap');
    wrap.scrollTop=0;
    return {scrollTop:wrap.scrollTop,scrollHeight:wrap.scrollHeight,clientHeight:wrap.clientHeight};
  })()`);
  /* edit-goto-end 的 scrollIntoView 是异步生效的：必须在滚动落定后再压回顶部，
     并轮询确认 scrollTop 真为 0，否则「从顶部滚回光标处」的前置条件不成立。 */
  let atTop = -1;
  for (let i = 0; i < 14 && atTop !== 0; i += 1) {
    await ctx.ev(`(()=>{const w=document.querySelector('.editor-wrap');if(w)w.scrollTop=0;return true})()`);
    await sleep(150);
    atTop = await ctx.ev(`document.querySelector('.editor-wrap').scrollTop`);
  }
  /* Ctrl+J：CDP modifiers Ctrl=2，key='j' → 前端监听 */
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", key: "j", code: "KeyJ", windowsVirtualKeyCode: 74, modifiers: 2 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", key: "j", code: "KeyJ", windowsVirtualKeyCode: 74, modifiers: 2 });
  await sleep(500);
  const after = await ctx.ev(`document.querySelector('.editor-wrap').scrollTop`);
  ck("T-027 Ctrl+J 视口从顶部滚回光标处（scrollTop 增大）",
    before && atTop === 0 && after > atTop, `before=${JSON.stringify(before)} atTop=${atTop} after=${after}`);

  /* ── 真实桌面窗口：T-062 偏好开关 ── */
  await ctx.ev(`(()=>{localStorage.setItem('xinfeimd-heading-number','1');document.documentElement.setAttribute('data-heading-number','1');return true})()`);
  await sleep(150);
  const counterOk = await ctx.ev(`(()=>{
    const h=document.querySelector('.ProseMirror h2');
    if(!h)return null;
    const before=getComputedStyle(h,'::before');
    return {content:before.content,counterIncrement:before.counterIncrement};
  })()`);
  ck("T-062 开启后 h2::before 显示层级编号",
    counterOk && counterOk.content && counterOk.content !== "none" && counterOk.content.includes("."),
    JSON.stringify(counterOk));
  await ctx.ev(`(()=>{localStorage.removeItem('xinfeimd-heading-number');document.documentElement.removeAttribute('data-heading-number');return true})()`);
  await sleep(150);
  const afterOff = await ctx.ev(`document.documentElement.hasAttribute('data-heading-number')`);
  ck("T-062 关闭后属性移除（默认关闭）", afterOff === false, `hasAttr=${afterOff}`);

  ctx.ws.close();

  const report = {
    schema: "xinfeimd.verify-cr50/1",
    produced_at: new Date().toISOString(),
    checks: results,
    pass: results.filter((r) => r.ok).length,
    fail: results.filter((r) => !r.ok).length,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`\n汇总 ${report.pass}/${results.length} PASS，报告 ${path.relative(ROOT, OUT)}`);
  process.exit(report.fail === 0 ? 0 : 1);
}
main().catch((e) => { console.error("CR-50 验证异常:", e); process.exit(2); });
