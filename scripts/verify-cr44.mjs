/*
 * CR-44 Git diff 视图验证（真实 Tauri 桌面窗口 CDP + 真实磁盘 git fixture）
 * 口径（docs/GitDiff功能设计.md v1.3 简约稿；CR-45 起呈收归状态栏浮层，断言同步）：
 * 1) 侧栏回归文件/大纲两 tab（无 Git 标签）；
 * 2) diff 三种行样式（del 淡红底 / add 淡绿底 / context 无底色）+ 轻提示；
 * 3) 未保存修改（编辑器内存文本）参与 diff（防抖 1s）；
 * 4) 未跟踪文件整篇新增；
 * 5) 非 Git 仓库空态不报错；
 * 6) menu-command 与 Ctrl+Shift+G 两条路径均可打开 Git diff 浮层；
 * 7) diff 面板打开下编辑/撤销 RT 无损。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_JSON = "docs/benchmarks/ui-contrast/ui-cr44-verification.json";
const OUT_PNG = "docs/benchmarks/ui-contrast/ui-cr44.png";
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
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`无法连接 CDP :${PORT}`);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const git = (cwd, args) => execFileSync("git", ["-c", "user.name=verify", "-c", "user.email=verify@local", ...args], { cwd, encoding: "utf8" });

/* ---- fixture：真实磁盘临时 git 仓库 ---- */
const BASE = "# 标题\n\n第一段。\n第二段。\n第三段。\n";
const MODIFIED = "# 标题\n\n第一段。\n第二段改了。\n新增的段落。\n第三段。\n";
const UNTRACKED = "# 未跟踪\n\n全新内容 A。\n全新内容 B。\n";
const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-cr44-"));
fs.writeFileSync(path.join(fixtureRoot, "diff-doc.md"), BASE, "utf8");
git(fixtureRoot, ["init", "-q"]);
git(fixtureRoot, ["add", "."]);
git(fixtureRoot, ["commit", "-q", "-m", "baseline"]);
fs.writeFileSync(path.join(fixtureRoot, "diff-doc.md"), MODIFIED, "utf8");
fs.writeFileSync(path.join(fixtureRoot, "untracked.md"), UNTRACKED, "utf8");
const plainDir = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-cr44-plain-"));
fs.writeFileSync(path.join(plainDir, "plain-doc.md"), "# 普通目录\n", "utf8");

try {
  let ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await sleep(2500);

  /* 1. 侧栏回归两 tab（CR-45：Git 移至状态栏浮层）+ 等宽 + 光学居中 */
  const tabs = await ctx.ev(`(()=>{
    const segs=[...document.querySelectorAll('.sidebar-tabs .seg-tab')];
    const widths=segs.map(s=>Math.round(s.getBoundingClientRect().width*10)/10);
    const labels=segs.map(s=>s.textContent.trim());
    const pad=segs.map(s=>{const r=s.getBoundingClientRect();const l=(s.querySelector('span')||s).getBoundingClientRect();return [Math.round((l.left-r.left)*10)/10, Math.round((r.right-l.right)*10)/10];});
    return {count:segs.length,labels,widths,pad};
  })()`);
  ck("侧栏两 tab [文件,大纲]（无 Git 标签）", tabs?.count === 2 && !tabs.labels.includes("Git"), `${tabs?.labels} 宽度 ${tabs?.widths}`);
  ck("两 tab 等宽（差 ≤1px）", tabs.widths.every(w => Math.abs(w - tabs.widths[0]) <= 1), `${tabs.widths}`);
  ck("光学居中（文本左右留白对称）", tabs.pad.every(p => Math.abs(p[0] - p[1]) <= 2), JSON.stringify(tabs.pad));

  /* 2. 打开 fixture 仓库文档，经 menu-command 打开 Git diff 浮层 */
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(fixtureRoot)}}))`);
  await sleep(800);
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('diff-doc.md'));if(e)e.click();return !!e})()`);
  await sleep(900);
  await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-git-diff'}))`);
  await sleep(1500);
  const popupUp = await ctx.ev(`!!document.querySelector('[data-git-diff-popup]')`);
  ck("menu-command 打开 Git diff 浮层", popupUp);

  /* 3. diff 三种行样式 + 轻提示 */
  const diff = await ctx.ev(`(()=>{
    const rows=[...document.querySelectorAll('[data-git-diff] .diff-row')];
    const bg=t=>{const el=document.querySelector(\`[data-git-diff] .diff-row.\${t}\`);return el?getComputedStyle(el).backgroundColor:null};
    const hint=document.querySelector('[data-git-diff] .diff-hint')?.textContent?.trim();
    return {total:rows.length, delCount:rows.filter(r=>r.classList.contains('is-del')).length,
      addCount:rows.filter(r=>r.classList.contains('is-add')).length, ctxCount:rows.filter(r=>r.classList.contains('is-context')).length,
      delBg:bg('is-del'), addBg:bg('is-add'), ctxBg:bg('is-context'), hint,
      addSample: rows.find(r=>r.classList.contains('is-add')&&r.textContent.includes('新增的段落'))?.textContent ?? null,
      delSample: rows.find(r=>r.classList.contains('is-del')&&r.textContent.includes('第二段改了'))?.textContent ?? null};
  })()`);
  ck("diff 行存在（del/add/context）", diff.total > 0 && diff.delCount > 0 && diff.addCount > 0 && diff.ctxCount > 0,
    `del=${diff.delCount} add=${diff.addCount} ctx=${diff.ctxCount}`);
  const nums = s => s ? (s.match(/[\d.]+/g) || []).map(Number) : [];
  /* color-mix 在 Chromium 解析为 color(srgb r g b / a)：前三个为色相分量，第四个为 alpha */
  const cDel = nums(diff.delBg), cAdd = nums(diff.addBg);
  const dom = (n, i) => n.length >= 3 && n[i] === Math.max(n[0], n[1], n[2]);
  ck("删除行淡红底（红分量占优且半透明）", dom(cDel, 0) && cDel.length >= 4 && cDel[3] < 1, diff.delBg);
  ck("新增行淡绿底（绿分量占优且半透明）", dom(cAdd, 1) && cAdd.length >= 4 && cAdd[3] < 1, diff.addBg);
  ck("上下文行无底色", diff.ctxBg === "rgba(0, 0, 0, 0)", diff.ctxBg);
  ck("轻提示文案", diff.hint === "对比上次提交 · 含未保存修改", diff.hint);
  /* del 行显示旧文本（第二段。被替换），add 行显示新文本 */
  const delOld = await ctx.ev(`[...document.querySelectorAll('[data-git-diff] .diff-row.is-del')].map(r=>r.textContent.trim())`);
  ck("修改内容出现在对应行", !!diff.addSample && delOld.includes("第二段。"), `del 行=${JSON.stringify(delOld)} add="${diff.addSample}"`);

  /* 4. 未保存修改参与 diff（内存文本，防抖 1s） */
  const innerBefore = await ctx.ev(`document.querySelector('.ProseMirror')?.innerText`);
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');if(ed){ed.focus();const s=window.getSelection();s.selectAllChildren(ed);s.collapseToEnd();}return !!ed})()`);
  await sleep(150);
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx.send("Input.insertText", { text: "x" });
  await sleep(2200);
  const typed = await ctx.ev(`(()=>{
    const rows=[...document.querySelectorAll('[data-git-diff] .diff-row')];
    return {hasX: rows.some(r=>r.classList.contains('is-add')&&r.textContent.trim().endsWith('x')),
      inner: document.querySelector('.ProseMirror')?.innerText,
      rowTotal: rows.length};
  })()`);
  ck("未保存修改反映到 diff（防抖 1s）", typed.inner !== innerBefore && typed.hasX,
    `键入生效=${typed.inner !== innerBefore} add行含x=${typed.hasX} 行数=${typed.rowTotal}`);

  /* 5. 撤销恢复 + RT 无损 */
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "z", code: "KeyZ", windowsVirtualKeyCode: 90 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "z", code: "KeyZ", windowsVirtualKeyCode: 90 });
  await sleep(700);
  const innerAfter = await ctx.ev(`document.querySelector('.ProseMirror')?.innerText`);
  ck("撤销后 RT 无损（内容回到键入前）", innerAfter === innerBefore, `一致=${innerAfter === innerBefore}`);

  /* 6. 未跟踪文件整篇新增（无 del 行） */
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('untracked.md'));if(e)e.click();return !!e})()`);
  await sleep(2200);
  const unt = await ctx.ev(`(()=>{
    const rows=[...document.querySelectorAll('[data-git-diff] .diff-row')];
    return {total:rows.length, del:rows.filter(r=>r.classList.contains('is-del')).length,
      add:rows.filter(r=>r.classList.contains('is-add')).length,
      hasA: rows.some(r=>r.textContent.includes('全新内容 A'))};
  })()`);
  ck("未跟踪文件整篇新增", unt.total > 0 && unt.del === 0 && unt.add === unt.total && unt.hasA,
    `total=${unt.total} del=${unt.del} add=${unt.add}`);

  /* 7. 非 Git 仓库空态 */
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(plainDir)}}))`);
  await sleep(800);
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('plain-doc.md'));if(e)e.click();return !!e})()`);
  await sleep(1800);
  const empty = await ctx.ev(`document.querySelector('[data-git-diff] .diff-empty')?.textContent?.trim()`);
  ck("非 Git 仓库空态（不报错）", empty === "当前文件夹不是 Git 仓库", `empty="${empty}"`);

  /* 8. Ctrl+Shift+G 键盘路径（modifiers: Ctrl=2 + Shift=8 = 10）打开浮层 */
  await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-git-diff'}))`);
  await sleep(400);
  await ctx.ev(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
  await sleep(300); /* 先关掉（点外部收起），保证快捷键从关闭态开 */
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 10, key: "g", code: "KeyG", windowsVirtualKeyCode: 71 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 10, key: "g", code: "KeyG", windowsVirtualKeyCode: 71 });
  await sleep(600);
  const hotkeyUp = await ctx.ev(`!!document.querySelector('[data-git-diff-popup]')`);
  ck("Ctrl+Shift+G 打开 Git diff 浮层", hotkeyUp);

  /* 截图证据 */
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(fixtureRoot)}}))`);
  await sleep(600);
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('diff-doc.md'));if(e)e.click();return !!e})()`);
  await sleep(1800);
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) { fs.writeFileSync(OUT_PNG, Buffer.from(shot.data, "base64")); console.log("screenshot ->", OUT_PNG); }
} catch (e) {
  console.error("验证脚本异常:", e.message);
  fail += 1;
} finally {
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
  fs.rmSync(plainDir, { recursive: true, force: true });
}

fs.writeFileSync(OUT_JSON, JSON.stringify({
  generated_at: new Date().toISOString(),
  purpose: "CR-44 Git diff 视图验证（v1.3 简约稿）",
  summary: { pass, fail, skip }, results,
}, null, 2), "utf8");
console.log(`\n总计 PASS=${pass} FAIL=${fail} SKIP=${skip} -> ${OUT_JSON}`);
process.exit(fail === 0 ? 0 : 1);
