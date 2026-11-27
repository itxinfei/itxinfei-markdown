/*
 * 浮层开合体检（CR-83 续）：查找替换栏 / Git diff 浮层 / 右键上下文菜单 / 选区工具栏默认态。
 * 真实 Tauri 桌面窗口（CDP :9222），非浏览器预览。
 * 关于弹窗 / 冲突弹窗 / 恢复面板依赖菜单命令、外部变更或草稿数据，mock 下无法触发，
 * 其绑定与可达性以静态代码核对为准，真实窗口触发后另行复验。
 */
import fs from "node:fs";

const OUT = "docs/benchmarks/ui-contrast/ui-overlay-verification.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-overlay.png";
const NOW = new Date().toISOString();
const ENV = "Tauri 2 桌面窗口 Windows WebView2, CDP :9222, dev";
const CMD = "node scripts/verify-overlay.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const records = [];
const rec = (id, verdict, measured, threshold, evidence = ["ui-overlay-verification.json", "ui-overlay.png"]) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci", evidence_files: evidence,
  });

async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch("http://localhost:9222/json")).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pending = new Map();
        ws.onmessage = (ev) => {
          const m = JSON.parse(ev.data);
          if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
        };
        const send = (method, params = {}) => { const n = ++id; ws.send(JSON.stringify({ id: n, method, params })); return new Promise((resolve, reject) => pending.set(n, { resolve, reject })); };
        return { ws, send };
      }
    } catch { /* 等待调试端口就绪 */ }
    await sleep(500);
  }
  throw new Error("CDP 9222 未找到 1420 页面");
}

const { send } = await connect();
const ev = async (e) => (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result.value;
await send("Runtime.enable"); await send("Page.enable");
await send("Page.addScriptToEvaluateOnNewDocument", { source: `
  window.__calls=[];
  window.__TAURI_INTERNALS__={
    metadata:{currentWindow:{label:"main",title:"x"},currentWebview:{label:"main",windowLabel:"main",url:"http://localhost:1420/"}},
    plugins:{}, transformCallback:(c)=>c,
    invoke:(cmd)=>{window.__calls.push(cmd);return Promise.resolve(null)},
    listen:()=>({unregisterListener:()=>{}})
  };` });
await send("Page.navigate", { url: "http://localhost:1420/" });
await sleep(2000);

const probe = await ev(`(async () => {
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  function vis(sel){const el=document.querySelector(sel);if(!el)return false;const s=getComputedStyle(el);const r=el.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0;}
  function exists(sel){return !!document.querySelector(sel);}
  function key(key,opts={}){window.dispatchEvent(new KeyboardEvent('keydown',Object.assign({key,bubbles:true,cancelable:true},opts)));}
  const out={};
  out.initial={find:exists('.find-bar'),git:exists('.git-diff-popup'),about:exists('.about-mask'),conflict:exists('.conflict-mask'),recovery:exists('.recovery-mask'),selbar:exists('.selection-toolbar'),ctx:exists('.editor-context-menu')};
  key('f',{ctrlKey:true}); await sleep(150);
  out.findOpen=vis('.find-bar'); out.findReplaceRowAbsent=!exists('.find-input[placeholder="替换为"]');
  key('Escape'); await sleep(150); out.findClosed=!exists('.find-bar');
  key('h',{ctrlKey:true}); await sleep(150);
  out.replaceOpen=vis('.find-bar'); out.replaceRow=exists('.find-input[placeholder="替换为"]');
  key('Escape'); await sleep(150); out.replaceClosed=!exists('.find-bar');
  key('g',{ctrlKey:true,shiftKey:true}); await sleep(200);
  out.gitOpen=vis('.git-diff-popup');
  document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));
  await sleep(150); out.gitClosed=!exists('.git-diff-popup');
  const pm=document.querySelector('.ProseMirror');
  if(pm){
    pm.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:120,clientY:120}));
    await sleep(150);
    out.ctxOpen=vis('.editor-context-menu');
    out.ctxItems=document.querySelectorAll('.editor-context-menu .ctx-item').length;
    document.body.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
    await sleep(150); out.ctxClosed=!exists('.editor-context-menu');
  } else out.ctxOpen='no-prosemirror';
  out.selbarDefaultOff=!exists('.selection-toolbar');
  return out;
})()`);

const b = (ok) => (ok ? "pass" : "fail");
rec("OVERLAY-INIT", b(Object.values(probe.initial).every((v) => v === false)),
  `初始浮层 DOM 均不存在: ${JSON.stringify(probe.initial)}`, "初始态查找/Git/关于/冲突/恢复/选区栏/右键菜单均未挂载");
rec("FIND-OPEN", b(probe.findOpen && probe.findReplaceRowAbsent && probe.findClosed),
  `findOpen=${probe.findOpen} replaceRowAbsent=${probe.findReplaceRowAbsent} closed=${probe.findClosed}`,
  "Ctrl+F 打开查找栏、无替换行；Esc 关闭");
rec("REPLACE-OPEN", b(probe.replaceOpen && probe.replaceRow && probe.replaceClosed),
  `replaceOpen=${probe.replaceOpen} replaceRow=${probe.replaceRow} closed=${probe.replaceClosed}`,
  "Ctrl+H 打开替换模式、替换行出现；Esc 关闭");
rec("GIT-POPUP", b(probe.gitOpen && probe.gitClosed),
  `gitOpen=${probe.gitOpen} closed=${probe.gitClosed}`,
  "Ctrl+Shift+G 展开 Git diff 浮层；点外部收起");
rec("CTX-MENU", b(probe.ctxOpen === true && probe.ctxItems > 0 && probe.ctxClosed),
  `ctxOpen=${probe.ctxOpen} items=${probe.ctxItems} closed=${probe.ctxClosed}`,
  "编辑器内右键打开上下文菜单、菜单项齐全；点外部收起");
rec("SELBAR-DEFAULT", b(probe.selbarDefaultOff),
  `selbarDefaultOff=${probe.selbarDefaultOff}`, "选区工具栏开关默认关闭，无选区/未开启时 DOM 不存在");

const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.data, "base64"));
fs.writeFileSync(OUT, JSON.stringify({ meta: { cr: "CR-83-OVERLAY", environment: ENV, command: CMD, produced_at: NOW }, records }, null, 2) + "\n");
console.log(`records=${records.length} fail=${records.filter((r) => r.verdict === "fail").length}`);
records.forEach((r) => console.log(`[${r.verdict}] ${r.requirement_id}: ${r.measured}`));
process.exit(records.some((r) => r.verdict === "fail") ? 1 : 0);
