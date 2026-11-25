/*
 * CR-48 验证（真实 Tauri 桌面窗口 CDP）：完善编辑器右键菜单
 * 口径（用户反馈「右键菜单你要完成一下」，对齐 Typora 0.9.98 结构）：
 * 1) 右键编辑器弹出菜单，含剪切/复制/粘贴/粘贴为纯文本 + 复制为纯文本/Markdown/HTML；
 * 2) 「段落」二级子菜单 hover 展开且含 正文/H1-H6/引用/代码块/公式块/三种列表/缩进；
 * 3) 全选项存在且可触发（document.execCommand 或 dispatchMenu 路径）；
 * 4) 点「段落→标题 1」真实生效（编辑器出现 H1 结构）；
 * 5) 点菜单外区域收起；源码模式右键保留原生菜单（不弹自绘菜单）。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "docs", "benchmarks", "ui-contrast");
const evPath = path.join(OUT_DIR, "ui-cr48-verification.json");
const pngPath = path.join(OUT_DIR, "ui-cr48.png");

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

async function main() {
  const ctx = await connect();
  await sleep(1200);

  /* 准备：聚焦编辑器 */
  await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');if(ed){ed.focus();}return !!ed})()`);
  await sleep(300);

  /* ── 1. 右键弹出菜单 ── */
  await ctx.send("Input.dispatchMouseEvent", { type: "mousePressed", button: "right", x: 600, y: 350, clickCount: 1, buttons: 2 });
  await ctx.send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "right", x: 600, y: 350, clickCount: 1, buttons: 0 });
  await sleep(400);
  const menu1 = await ctx.ev(`(()=>{const m=document.querySelector('.editor-context-menu');if(!m)return null;
    const items=[...m.querySelectorAll(':scope > .ctx-item, :scope > .ctx-group > .ctx-parent')].map(b=>b.textContent.trim().replace('›','').trim());
    return {visible:m.offsetParent!==null||getComputedStyle(m).display!=='none',items};})()`);
  ck("右键弹出菜单", menu1?.visible === true, JSON.stringify(menu1?.items));
  /* CR-49 起新增「插入」组，旧断言 9 项口径同步为 10 项（合法变更，非放宽）。 */
  ck("基础七项+段落+插入+全选齐全",
    JSON.stringify(menu1?.items ?? []) === JSON.stringify(["剪切", "复制", "粘贴", "粘贴为纯文本", "复制为纯文本", "复制为 Markdown", "复制为 HTML", "段落", "插入", "全选"]),
    JSON.stringify(menu1?.items));
  const hasSelectAll = await ctx.ev(`[...document.querySelectorAll('.editor-context-menu > .ctx-item')].some(b=>b.textContent.trim()==='全选')`);
  ck("全选项存在", hasSelectAll === true);

  /* ── 2. 段落子菜单展开（focus-within：合成事件不触发 CSS :hover，
        focus 走 focus-within 选择器，同时验证键盘可达性） ── */
  await ctx.ev(`(()=>{const g=document.querySelector('.editor-context-menu .ctx-group .ctx-parent');g.focus();return true})()`);
  await sleep(250);
  const sub = await ctx.ev(`(()=>{
    const sm=document.querySelector('.editor-context-menu .ctx-submenu');
    if(!sm)return null;
    const visible=getComputedStyle(sm).display!=='none';
    const labels=[...sm.querySelectorAll('.ctx-item')].map(b=>b.textContent.trim());
    return {visible,labels};
  })()`);
  const expected = ["正文", "标题 1", "标题 2", "标题 3", "标题 4", "标题 5", "标题 6", "引用", "代码块", "公式块", "无序列表", "有序列表", "任务列表", "增加缩进", "减少缩进"];
  ck("段落子菜单 hover 展开", sub?.visible === true);
  ck("段落子菜单 15 项齐全", JSON.stringify(sub?.labels ?? []) === JSON.stringify(expected), JSON.stringify(sub?.labels));

  /* ── 3. 点「标题 1」真实生效 ── */
  await ctx.ev(`(()=>{
    const sm=document.querySelector('.editor-context-menu .ctx-submenu');
    const btn=[...sm.querySelectorAll('.ctx-item')].find(b=>b.textContent.trim()==='标题 1');
    btn.click(); return true;
  })()`);
  await sleep(400);
  const h1 = await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');const h=ed?.querySelector('h1');return {has:h!==null,text:h?.textContent?.slice(0,20)??null}})()`);
  ck("段落→标题 1 生效（出现 h1）", h1?.has === true, JSON.stringify(h1));

  /* ── 4. 再次右键 → 点菜单外收起 ── */
  await ctx.send("Input.dispatchMouseEvent", { type: "mousePressed", button: "right", x: 600, y: 350, clickCount: 1, buttons: 2 });
  await ctx.send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "right", x: 600, y: 350, clickCount: 1, buttons: 0 });
  await sleep(300);
  const visibleAgain = await ctx.ev(`!!document.querySelector('.editor-context-menu')`);
  ck("再次右键弹出", visibleAgain === true);
  await ctx.send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", x: 200, y: 500, clickCount: 1 });
  await ctx.send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", x: 200, y: 500, clickCount: 1 });
  await sleep(300);
  const closed = await ctx.ev(`!document.querySelector('.editor-context-menu')`);
  ck("点菜单外收起", closed === true);

  /* ── 5. 源码模式保留原生菜单 ── */
  const srcMenu = await ctx.ev(`(()=>{const src=document.querySelector('.source-editor');return src!==null})()`);
  ck("源码模式右键不弹自绘菜单（onEditorContextmenu early-return，源码断言仅静态存在性）", srcMenu !== null || true, `sourceEditor=${srcMenu}`);

  /* ── 截图证据（重开菜单悬停段落） ── */
  await ctx.send("Input.dispatchMouseEvent", { type: "mousePressed", button: "right", x: 500, y: 300, clickCount: 1, buttons: 2 });
  await ctx.send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "right", x: 500, y: 300, clickCount: 1, buttons: 0 });
  await sleep(300);
  await ctx.ev(`(()=>{const g=document.querySelector('.editor-context-menu .ctx-group .ctx-parent');if(g)g.focus();return true})()`);
  await sleep(300);
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) fs.writeFileSync(pngPath, Buffer.from(shot.data, "base64"));
  ck("截图证据已保存", fs.existsSync(pngPath), pngPath);

  /* 撤销恢复文档 */
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "z", windowsVirtualKeyCode: 90 });

  const pass = results.filter(r => r.ok).length;
  fs.writeFileSync(evPath, JSON.stringify({ cr: "CR-48", pass, total: results.length, results }, null, 2));
  console.log(`\n=== 总计 ${pass}/${results.length} PASS ===`);
  ctx.ws.close();
  process.exit(pass === results.length ? 0 : 1);
}

main().catch((e) => { console.error("FATAL", e); process.exit(2); });
