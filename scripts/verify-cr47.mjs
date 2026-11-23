/*
 * CR-47 验证（真实 Tauri 桌面窗口 CDP + 原生窗口标题读取）
 * 口径（用户反馈）：
 * 1) 原生标题栏显示文件名（未保存加 * 前缀），不再是固定应用名；
 * 2) 侧栏「文件/大纲」tab 文字为正文黑（--fg-primary），选中不再是蓝色 --fg-selected。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "docs", "benchmarks", "ui-contrast");
const evPath = path.join(OUT_DIR, "ui-cr47-verification.json");
const pngPath = path.join(OUT_DIR, "ui-cr47.png");

const results = [];
const ck = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
  const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
  if (!page) throw new Error("未找到 1420 页面 target");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((r) => {
    const i2 = ++id; pend.set(i2, (m) => r(m.result ?? m.error));
    ws.send(JSON.stringify({ id: i2, method, params }));
  });
  const ev = async (exp) =>
    (await send("Runtime.evaluate", { expression: exp, returnByValue: true }))?.result?.value;
  return { ws, send, ev };
}

/* 原生窗口标题只能从 Win32 侧读（CDP 看不到原生标题栏） */
function nativeTitle() {
  const out = execSync(
    `powershell -NoProfile -Command "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; (Get-Process | Where-Object { $_.ProcessName -like '*xinfeimd*' -and $_.MainWindowTitle } | Select-Object -First 1).MainWindowTitle"`,
    { encoding: "utf8" }
  ).trim();
  return out;
}

async function main() {
  const ctx = await connect();
  await sleep(1200);

  /* ── 1. 侧栏 tab 颜色：统一正文黑，选中无蓝 ── */
  const tabs = await ctx.ev(`(()=>{
    const els=[...document.querySelectorAll('.sidebar-tabs .seg-tab')];
    return els.map(e=>{const s=getComputedStyle(e);return {label:e.textContent.trim(),color:s.color,active:e.classList.contains('active')};});
  })()`);
  ck("两枚 tab 存在", tabs?.length === 2, JSON.stringify(tabs?.map(t => t.label)));
  const fgPrimary = await ctx.ev(`getComputedStyle(document.documentElement).getPropertyValue('--fg-primary').trim()`);
  const toRgb = (hex) => {
    const m = hex.match(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
    return m ? `rgb(${parseInt(m[1],16)}, ${parseInt(m[2],16)}, ${parseInt(m[3],16)})` : hex;
  };
  const black = toRgb(fgPrimary);
  ck("tab 文字为正文黑（--fg-primary）",
    tabs.every(t => t.color === black), `期望 ${black}，实际 ${tabs.map(t => t.color).join(",")}`);
  const blue = toRgb("#2b6ba8");
  ck("选中不再使用蓝色 --fg-selected",
    tabs.every(t => t.color !== blue), JSON.stringify(tabs.map(t => t.color)));

  /* 1b. 大纲面板激活项文字也是正文黑（用户：整个文件/大纲区域不要过度颜色） */
  const outlineActive = await ctx.ev(`(()=>{
    const el=document.querySelector('.outline-item.active');
    return el?{color:getComputedStyle(el).color,text:el.textContent.trim()}:null;
  })()`);
  ck("大纲激活项文字为正文黑", outlineActive?.color === black, JSON.stringify(outlineActive));

  /* ── 2. 原生标题栏 = 文件名 ── */
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-cr47-"));
  fs.writeFileSync(path.join(repo, "标题栏测试.md"), "# 标题\n\n正文。\n");
  execSync(`git -C "${repo}" init -q && git -C "${repo}" -c user.name=v -c user.email=v@l add . && git -C "${repo}" -c user.name=v -c user.email=v@l commit -qm b`);
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(repo)}}))`);
  await sleep(800);
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('标题栏测试.md'));if(e)e.click();return !!e})()`);
  await sleep(1200);
  const t1 = nativeTitle();
  ck("打开文档后原生标题栏=文件名", t1 === "标题栏测试.md", `title="${t1}"`);

  /* 2b. 未保存 → * 前缀 */
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');if(ed){ed.focus();const s=window.getSelection();s.selectAllChildren(ed);s.collapseToEnd();}return !!ed})()`);
  await ctx.send("Input.insertText", { text: "x" });
  await sleep(1200);
  const t2 = nativeTitle();
  ck("未保存时标题栏加 * 前缀", t2 === "* 标题栏测试.md", `title="${t2}"`);

  /* 2c. 撤销 → 文件名仍在标题（脏标记按内容变更语义保持，撤销回正仅验证文件名不丢） */
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await sleep(1200);
  const t3 = nativeTitle();
  ck("撤销后标题栏仍含文件名", t3.includes("标题栏测试.md"), `title="${t3}"`);

  /* ── 3. 截图证据 ── */
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) fs.writeFileSync(pngPath, Buffer.from(shot.data, "base64"));
  ck("截图证据已保存", fs.existsSync(pngPath), pngPath);

  /* 清理 fixture */
  try { fs.rmSync(repo, { recursive: true, force: true }); } catch { /* temp 允许残留 */ }

  const pass = results.filter(r => r.ok).length;
  fs.writeFileSync(evPath, JSON.stringify({ cr: "CR-47", pass, total: results.length, results }, null, 2));
  console.log(`\n=== 总计 ${pass}/${results.length} PASS ===`);
  ctx.ws.close();
  process.exit(pass === results.length ? 0 : 1);
}

main().catch((e) => { console.error("FATAL", e); process.exit(2); });
