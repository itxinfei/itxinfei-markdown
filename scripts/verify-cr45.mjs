/*
 * verify-cr45.mjs —— Git diff 状态栏常驻 + 浮层（CR-45）真实桌面验证
 * 前置：tauri dev 已启动（Vite 1420 + CDP 9222），真实窗口。
 * fixture：临时 git 仓库（真实磁盘）+ 临时非仓库目录（同 verify-cr44 模式）。
 *  1. 非仓库目录文档 → Git 字段不渲染（零占用）
 *  2. 仓库内基线文档 → 字段渲染「Git」淡色（无改动）
 *  3. 未保存修改 → 防抖 1s 后 +N -M
 *  4. 点字段展开浮层（diff 行红/绿、字段 active）；再点收起；点外部收起
 *  5. Ctrl+Shift+G 开关浮层
 *  6. 编辑/撤销 RT 无损
 *  7. 源码断言：侧栏已无 Git 标签（浮层唯一呈现）
 * 证据：docs/benchmarks/ui-contrast/ui-cr45-verification.json + ui-cr45.png
 */
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const results = [];
const ck = (name, cond, detail = "") => {
  results.push({ name, status: cond ? "PASS" : "FAIL", detail: String(detail) });
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? "  | " + detail : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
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

function git(cwd, args) {
  return execFileSync("git", ["-c", "core.quotepath=false", ...args], { cwd, encoding: "utf8" });
}

/* ---------- fixture：git 仓库 + 非仓库两个临时目录 ---------- */
const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-cr45-"));
const plainDir = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-cr45-plain-"));
/* 文件放根目录：文件树子目录默认折叠，根级行可直接点击（同 verify-cr44） */
fs.writeFileSync(path.join(fixtureRoot, "cr45.md"), "# 标题\n\n第一段。\n第二段。\n第三段。\n", "utf8");
fs.writeFileSync(path.join(plainDir, "plain-doc.md"), "# 非仓库文档\n\n这个目录不是 Git 仓库。\n", "utf8");
git(fixtureRoot, ["init", "-q", "."]);
git(fixtureRoot, ["-c", "user.name=v", "-c", "user.email=v@l", "add", "."]);
git(fixtureRoot, ["-c", "user.name=v", "-c", "user.email=v@l", "commit", "-qm", "baseline"]);
console.log("fixture 仓库:", fixtureRoot, " 非仓库:", plainDir);

async function openDoc(ctx, root, fileName) {
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(root)}}))`);
  await sleep(800);
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith(${JSON.stringify(fileName)}));if(e)e.click();return !!e})()`);
  await sleep(1200);
}

try {
  const ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');localStorage.removeItem('xinfeimd-sidebar-view');location.reload()`);
  ctx.ws.close();
  const ctx2 = await connect();
  await sleep(2500);

  /* 1. 非仓库文档 → Git 字段不渲染 */
  await openDoc(ctx2, plainDir, "plain-doc.md");
  await sleep(1600); /* 防抖 1s + git 判定 */
  const fieldA = await ctx2.ev(`document.querySelector('.status-git')?.textContent?.trim() ?? null`);
  ck("非仓库目录 Git 字段不渲染", fieldA === null, `field=${fieldA}`);

  /* 2. 仓库内基线文档（无改动）→ 字段渲染淡色 Git */
  await openDoc(ctx2, fixtureRoot, "cr45.md");
  await sleep(1600);
  const fieldB = await ctx2.ev(`(() => {
    const f = document.querySelector('.status-git');
    return f ? { text: f.textContent.trim(), hasChanges: f.classList.contains('has-changes') } : null;
  })()`);
  ck("仓库内文档 Git 字段常驻渲染（无改动淡色）", fieldB !== null && fieldB.hasChanges === false && fieldB.text === "Git", JSON.stringify(fieldB));

  /* 3. 未保存修改 → 防抖后 +N -M（改一行 + 追加一行，确保 del/add 行都在） */
  await ctx2.ev(`(() => {
    const ed = document.querySelector('.ProseMirror');
    if (ed) { ed.focus(); const s = window.getSelection(); s.selectAllChildren(ed); s.collapseToEnd(); }
    return !!ed;
  })()`);
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  /* 回到上一行（第三段。），整行选中替换 → 产生删除行 */
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 0, key: "ArrowUp", windowsVirtualKeyCode: 38 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 0, key: "ArrowUp", windowsVirtualKeyCode: 38 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 8, key: "Home", windowsVirtualKeyCode: 36 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 8, key: "Home", windowsVirtualKeyCode: 36 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 8, key: "End", windowsVirtualKeyCode: 35 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 8, key: "End", windowsVirtualKeyCode: 35 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 0, key: "Delete", windowsVirtualKeyCode: 46 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 0, key: "Delete", windowsVirtualKeyCode: 46 });
  await ctx2.send("Input.insertText", { text: "第三段改了。" });
  /* 再到文末追加新行 */
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx2.send("Input.insertText", { text: "\n新增一行内容。" });
  await sleep(2200);
  const fieldC = await ctx2.ev(`(() => {
    const f = document.querySelector('.status-git');
    return f ? { text: f.textContent.replace(/\\s+/g, " ").trim(), hasChanges: f.classList.contains('has-changes') } : null;
  })()`);
  ck("未保存修改防抖后统计 +N -M", fieldC && fieldC.hasChanges && /^\+\d+ -\d+$/.test(fieldC.text), JSON.stringify(fieldC));

  /* 4. 点字段展开浮层 → diff 行红/绿、字段 active */
  await ctx2.ev(`document.querySelector('.status-git').click()`);
  await sleep(600);
  const popupOpen = await ctx2.ev(`(() => {
    const p = document.querySelector('[data-git-diff-popup]');
    if (!p) return null;
    const rows = [...p.querySelectorAll('.diff-row')];
    const cs = (el) => getComputedStyle(el).backgroundColor;
    const ch = (s) => { const n = (s.match(/[\\d.]+/g) || []).map(Number); return n.length >= 3 ? n : null; };
    const dom = (c, i) => c && c[i] === Math.max(...c);
    const delRow = rows.find((r) => r.classList.contains('is-del'));
    const addRow = rows.find((r) => r.classList.contains('is-add'));
    return {
      visible: getComputedStyle(p).display !== 'none',
      delBg: delRow ? cs(delRow) : null,
      addBg: addRow ? cs(addRow) : null,
      delOk: dom(ch(delRow ? cs(delRow) : ''), 0),
      addOk: dom(ch(addRow ? cs(addRow) : ''), 1),
      delText: delRow ? delRow.textContent.slice(0, 12) : null,
      addText: addRow ? addRow.textContent.slice(0, 12) : null,
      fieldActive: document.querySelector('.status-git')?.classList.contains('active') ?? false,
    };
  })()`);
  ck("点字段展开浮层且字段高亮", popupOpen && popupOpen.visible && popupOpen.fieldActive, JSON.stringify(popupOpen));
  ck("浮层 diff 删除行淡红", popupOpen && popupOpen.delOk, `delBg=${popupOpen?.delBg} del="${popupOpen?.delText}"`);
  ck("浮层 diff 新增行淡绿", popupOpen && popupOpen.addOk, `addBg=${popupOpen?.addBg} add="${popupOpen?.addText}"`);

  /* 截图证据（浮层展开态） */
  const shot = await ctx2.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) fs.writeFileSync("docs/benchmarks/ui-contrast/ui-cr45.png", Buffer.from(shot.data, "base64"));

  /* 5. 点外部收起（对编辑器派发 pointerdown） */
  await ctx2.ev(`document.querySelector('.ProseMirror')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  await sleep(300);
  const popupClosed = await ctx2.ev(`!document.querySelector('[data-git-diff-popup]')`);
  ck("点浮层外部收起", popupClosed);

  /* 6. 字段 toggle 双向（开→关） */
  await ctx2.ev(`document.querySelector('.status-git').click()`);
  await sleep(300);
  const reopened = await ctx2.ev(`!!document.querySelector('[data-git-diff-popup]')`);
  await ctx2.ev(`document.querySelector('.status-git').click()`);
  await sleep(300);
  const reclosed = await ctx2.ev(`!document.querySelector('[data-git-diff-popup]')`);
  ck("字段点击 toggle 双向（开→关）", reopened && reclosed, `reopen=${reopened} reclose=${reclosed}`);

  /* 7. Ctrl+Shift+G 开关浮层（CDP modifiers：Ctrl=2 | Shift=8 → 10） */
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 10, key: "G", windowsVirtualKeyCode: 71 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 10, key: "G", windowsVirtualKeyCode: 71 });
  await sleep(400);
  const hotkeyOpened = await ctx2.ev(`!!document.querySelector('[data-git-diff-popup]')`);
  ck("Ctrl+Shift+G 打开浮层", hotkeyOpened);
  if (hotkeyOpened) {
    await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 10, key: "G", windowsVirtualKeyCode: 71 });
    await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 10, key: "G", windowsVirtualKeyCode: 71 });
    await sleep(300);
  }

  /* 8. 编辑/撤销 RT 无损 */
  await ctx2.ev(`(() => {
    const ed = document.querySelector('.ProseMirror');
    if (ed) { ed.focus(); const s = window.getSelection(); s.selectAllChildren(ed); s.collapseToEnd(); }
    return true;
  })()`);
  await ctx2.send("Input.insertText", { text: " 追加" });
  await sleep(200);
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await ctx2.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await sleep(500);
  const rt = await ctx2.ev(`document.querySelector('.ProseMirror')?.innerText?.includes('新增一行内容。') && !document.querySelector('.ProseMirror')?.innerText?.includes('追加')`);
  ck("编辑/撤销 RT 无损", rt === true, `undo 后仅保留原内容=${rt}`);

  /* 9. 源码断言：侧栏已无 Git 标签 */
  const src = await ctx2.ev(`fetch('/src/components/Sidebar.vue').then(r => r.text())`);
  ck("侧栏已无 Git 标签（浮层唯一呈现）", !src.includes("GitDiffPanel") && !src.includes("setSidebarView('git')"));

  ctx2.ws.close();
} catch (err) {
  ck("脚本执行", false, String(err));
}

const passCount = results.filter((r) => r.status === "PASS").length;
fs.writeFileSync("docs/benchmarks/ui-contrast/ui-cr45-verification.json",
  JSON.stringify({ cr: "CR-45", date: new Date().toISOString(), total: results.length, pass: passCount, results }, null, 2));
console.log(`\n=== verify-cr45: ${passCount}/${results.length} PASS ===`);
try { fs.rmSync(fixtureRoot, { recursive: true, force: true }); fs.rmSync(plainDir, { recursive: true, force: true }); } catch {}
process.exit(passCount === results.length ? 0 : 1);
