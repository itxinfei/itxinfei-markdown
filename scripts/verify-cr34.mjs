/*
 * CR-34 阶段 1 收尾验证（真实 Tauri 桌面窗口 CDP）
 * T-023：编辑器右键菜单含「复制为纯文本」等剪贴板簇；复制结果不带 Markdown 语法。
 * T-052：源码模式往返，.editor-wrap 滚动比例保持（|Δratio|≤0.03）。
 * 载体：长文档夹具 docs/benchmarks/tree-fixture/long-doc.md。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import path from "path";
import { resolve } from "path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
const ROOT = resolve("docs/benchmarks/tree-fixture");

const results = [];
let ctx = null;
let pass = 0;
let fail = 0;
let skip = 0;

function ck(name, cond, detail = "") {
  if (cond === null) { skip += 1; results.push({ name, status: "SKIP", detail }); return; }
  if (cond) pass += 1; else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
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
        const evAwait = async (exp) => {
          const m = await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true });
          if (m?.exceptionDetails) return `__ERROR__:${m.exceptionDetails.exception?.description ?? "unknown"}`;
          return m?.result?.value;
        };
        return { ws, send, ev, evAwait };
      }
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`无法连接 CDP :${PORT}`);
}

try {
  ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-sidebar-visible','0');localStorage.removeItem('xinfeimd-sidebar-view');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));
  // WebView2 需先授权剪贴板读取，自动化断言才能 readText（reload 后需重新授权）
  await ctx.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });

  /* ===== T-023 编辑器右键菜单 ===== */
  // 1. 在编辑器上派发右键 → 菜单出现
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');const r=ed.getBoundingClientRect();ed.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+300,clientY:r.top+120}));return true})()`);
  await new Promise(r => setTimeout(r, 300));
  const menu = await ctx.ev(`(()=>{const m=document.querySelector('.editor-context-menu');if(!m)return null;return {items:[...m.querySelectorAll('.ctx-item')].map(b=>b.textContent.trim()),visible:m.offsetWidth>0}})()`);
  ck("右键菜单出现", menu !== null && menu.visible === true, JSON.stringify(menu));
  /* CR-48 同步：菜单扩为 7 项剪贴板簇 + 段落子菜单 15 项 + 全选 = 24 项（querySelectorAll 含子菜单项） */
  ck("剪贴板簇 7 项齐全", menu !== null
    && ["剪切", "复制", "粘贴", "粘贴为纯文本", "复制为纯文本", "复制为 Markdown", "复制为 HTML"].every(t => menu.items.includes(t))
    && menu.items.includes("段落›") && menu.items.includes("全选") && menu.items.length === 24,
    JSON.stringify(menu?.items));

  // 2. 聚焦编辑器 → 全选 → 点「复制为纯文本」→ 剪贴板为无标记纯文本
  await ctx.ev(`document.querySelector('.ProseMirror')?.focus()`);
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "a", code: "KeyA", windowsVirtualKeyCode: 65 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "a", code: "KeyA", windowsVirtualKeyCode: 65 });
  await new Promise(r => setTimeout(r, 200));
  const clicked = await ctx.ev(`(()=>{const b=[...document.querySelectorAll('.editor-context-menu .ctx-item')].find(b=>b.textContent.trim()==='复制为纯文本');if(!b)return false;b.click();return true})()`);
  await new Promise(r => setTimeout(r, 400));
  const clip = await ctx.evAwait(`navigator.clipboard.readText()`);
  ck("「复制为纯文本」可点击且菜单关闭", clicked === true && (await ctx.ev(`!!document.querySelector('.editor-context-menu')`)) === false,
    `clicked=${clicked}`);
  ck("纯文本无 Markdown 标记", typeof clip === "string" && !clip.includes("**") && !clip.includes("# ")
    && clip.includes("Tauri 2 + Vue 3 + Milkdown"),
    `len=${clip?.length} head=${JSON.stringify(clip?.slice(0, 40))}`);

  // 3. 源码模式下右键保留 textarea 原生菜单（自定义菜单不出现）
  await ctx.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await new Promise(r => setTimeout(r, 400));
  await ctx.ev(`(()=>{const ta=document.querySelector('.source-editor');ta.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:300}));return true})()`);
  await new Promise(r => setTimeout(r, 300));
  const menuInSource = await ctx.ev(`!!document.querySelector('.editor-context-menu')`);
  ck("源码模式不弹自定义右键菜单", menuInSource === false, `found=${menuInSource}`);
  await ctx.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await new Promise(r => setTimeout(r, 400));

  /* ===== T-052 源码模式滚动位置 ===== */
  // 4. 打开长文档夹具
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(ROOT)}}))`);
  await new Promise(r => setTimeout(r, 800));
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('long-doc.md'));if(!e)return false;e.click();return true})()`);
  await new Promise(r => setTimeout(r, 800));
  // 侧栏此前收起，重新展开以便点击行（点击行在收起侧栏时元素不可见但仍可 click）；
  const scrollable = await ctx.ev(`(()=>{const w=document.querySelector('.editor-wrap');return {sh:w.scrollHeight,ch:w.clientHeight}})()`);
  ck("长文档可滚动（scrollHeight-clientHeight>300）", scrollable.sh - scrollable.ch > 300, JSON.stringify(scrollable));

  // 5. 先滚到 50%，再进入源码模式：滚动比例保持
  const ratioIn = await ctx.ev(`(()=>{const w=document.querySelector('.editor-wrap');const max=w.scrollHeight-w.clientHeight;w.scrollTop=0.5*max;return max>0?+(w.scrollTop/max).toFixed(4):0})()`);
  await new Promise(r => setTimeout(r, 300));
  await ctx.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await new Promise(r => setTimeout(r, 500));
  const ratioSrc = await ctx.ev(`(()=>{const w=document.querySelector('.editor-wrap');const max=w.scrollHeight-w.clientHeight;return max>0?+(w.scrollTop/max).toFixed(4):0})()`);
  ck("进入源码模式滚动比例保持", Math.abs(ratioSrc - ratioIn) <= 0.03, `before=${ratioIn} after=${ratioSrc}`);
  ck("源码 textarea 已挂载", (await ctx.ev(`!!document.querySelector('.source-editor')`)) === true);

  // 6. 退出源码模式：滚动比例回到原位
  await ctx.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await new Promise(r => setTimeout(r, 500));
  const ratioBack = await ctx.ev(`(()=>{const w=document.querySelector('.editor-wrap');const max=w.scrollHeight-w.clientHeight;return max>0?+(w.scrollTop/max).toFixed(4):0})()`);
  ck("退出源码模式滚动比例保持", Math.abs(ratioBack - ratioIn) <= 0.03, `before=${ratioIn} after=${ratioBack}`);

  // 截图
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr34.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-34", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr34-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-34 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
