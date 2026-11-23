/*
 * CR-37 导出增强验证（T-014 / T-017，真实 Tauri 桌面窗口 CDP）
 * 口径：① 覆盖上次导出——预置上次路径后经自动化事件触发，文件真实落盘、
 *       内容为独立 HTML（含正文文本、无 Markdown 标记）；② 覆盖后 last-export
 *       路径保持；③ 偏好面板默认导出目录两组切换落盘；④ 原生菜单源码含导出项。
 *       （弹对话框的「导出为 HTML」首跑路径无法自动化，与 CR-30 同口径不在脚本内覆盖。）
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import path from "path";
import { resolve } from "path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
const ROOT = resolve("docs/benchmarks/tree-fixture");
const OUT_HTML = resolve("docs/benchmarks/tree-fixture/export-out.html");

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
  for (let i = 0; i < 120; i++) {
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
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`无法连接 CDP :${PORT}`);
}

try {
  fs.rmSync(OUT_HTML, { force: true });
  ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-last-export',${JSON.stringify(OUT_HTML)});localStorage.removeItem('xinfeimd-export-dir');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));

  // 1. 打开长文档夹具（含标题与加粗标记，便于断言 HTML 内容）
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(ROOT)}}))`);
  await new Promise(r => setTimeout(r, 800));
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('long-doc.md'));if(!e)return false;e.click();return true})()`);
  await new Promise(r => setTimeout(r, 800));

  // 2. T-014：覆盖上次导出——无对话框直接落盘
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:export',{detail:'overwrite'}))`);
  await new Promise(r => setTimeout(r, 1200));
  const exists = fs.existsSync(OUT_HTML);
  ck("覆盖导出真实落盘", exists === true, `path=${OUT_HTML}`);
  if (exists) {
    const html = fs.readFileSync(OUT_HTML, "utf8");
    ck("独立 HTML 结构完整", html.includes("<!DOCTYPE html>") && html.includes("</html>"),
      `len=${html.length}`);
    ck("正文内容已渲染且无 Markdown 标记",
      html.includes("长文档滚动验证") && !html.includes("**") && !html.includes("## "),
      `hasTitle=${html.includes("长文档滚动验证")}`);
  }
  const stored = await ctx.ev(`localStorage.getItem('xinfeimd-last-export')`);
  ck("上次导出路径保持", stored === OUT_HTML, `stored=${stored}`);

  // 3. 编辑内容后再次覆盖：磁盘内容同步更新（覆盖语义验证）
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');ed.focus();return true})()`);
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "a", windowsVirtualKeyCode: 65 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "a", windowsVirtualKeyCode: 65 });
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');document.execCommand('insertText',false,'# 覆盖导出内容校验');return true})()`);
  await new Promise(r => setTimeout(r, 400));
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:export',{detail:'overwrite'}))`);
  await new Promise(r => setTimeout(r, 1200));
  const html2 = fs.existsSync(OUT_HTML) ? fs.readFileSync(OUT_HTML, "utf8") : "";
  ck("编辑后覆盖导出内容同步", html2.includes("覆盖导出内容校验"), `len=${html2.length}`);

  // 4. T-017：偏好面板默认导出目录两组切换落盘
  await ctx.ev(`[...document.querySelectorAll('.footer-entry')].find(b=>b.title.includes('偏好设置'))?.click()`);
  await new Promise(r => setTimeout(r, 400));
  await ctx.ev(`[...document.querySelectorAll('.prefs-option')].find(b=>b.textContent.trim()==='文档同目录')?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const modeSame = await ctx.ev(`localStorage.getItem('xinfeimd-export-dir')`);
  await ctx.ev(`[...document.querySelectorAll('.prefs-option')].find(b=>b.textContent.trim()==='上次导出目录')?.click()`);
  await new Promise(r => setTimeout(r, 200));
  const modeLast = await ctx.ev(`localStorage.getItem('xinfeimd-export-dir')`);
  ck("默认导出目录偏好落盘", modeSame === "same" && modeLast === "last",
    `same=${modeSame} last=${modeLast}`);
  await ctx.ev(`[...document.querySelectorAll('.prefs-close')][0]?.click()`);
  await new Promise(r => setTimeout(r, 300));

  // 5. 源码静态断言：原生菜单含导出子菜单两项
  const libRs = fs.readFileSync("src-tauri/src/lib.rs", "utf8");
  ck("原生菜单含导出 HTML 与覆盖导出项",
    libRs.includes('"file-export-html"') && libRs.includes('"file-export-overwrite"')
      && libRs.includes("导出为 HTML") && libRs.includes("用上次设置覆盖导出"));

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr37.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-37", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr37-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-37 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
