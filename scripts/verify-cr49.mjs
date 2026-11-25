/*
 * CR-49 验证（真实 Tauri 桌面窗口 CDP + 磁盘断言 + 源码静态断言）：
 * 右键菜单补「插入」组——图片、表格、链接（用户反馈，对齐 Typora 0.9.98 右键结构）。
 * 口径：
 * 1) 右键菜单 10 顶层项（原 7 项剪贴板簇 + 段落 + 插入 + 全选）；
 * 2) 「插入」二级子菜单 hover/focus-within 展开且含 图片/表格/链接 3 项；
 * 3) 点「表格」真实插入 3×3 表格（1 表头 + 2 内容行，gfm 节点装配）；
 * 4) 点「链接」给选区套 link 标记（复用 fmt-link 口径，href=https://）；
 * 5) 图片：经隐藏 file input 注入 File（DataTransfer）走 change 真实链路——
 *    save_image_file 落盘 assets/ + 插入 image 节点相对路径（复用 CR-43 后端）；
 * 6) 源码模式 Markdown 含表格/链接/图片语法；静态接线断言；截图证据。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "docs", "benchmarks", "ui-contrast");
const evPath = path.join(OUT_DIR, "ui-cr49-verification.json");
const pngPath = path.join(OUT_DIR, "ui-cr49.png");
const FIXTURE_ROOT = "e:\\MyCode\\xinfeimd\\docs\\benchmarks\\tree-fixture";
const ASSETS_DIR = path.join(ROOT, "docs", "benchmarks", "tree-fixture", "assets");
const PNG_1PX_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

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

async function openMenu(ctx, x = 500, y = 350) {
  await ctx.send("Input.dispatchMouseEvent", { type: "mousePressed", button: "right", x, y, clickCount: 1, buttons: 2 });
  await ctx.send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "right", x, y, clickCount: 1, buttons: 0 });
  await sleep(400);
}

async function main() {
  const ctx = await connect();

  /* 准备：浅色主题 + 侧栏可见，重载后打开 fixture 文档（保证 docDir 非空）。
     夹具会被自动保存回写，必须先重置为固定基线，避免多次运行互相污染。 */
  fs.writeFileSync(path.join(FIXTURE_ROOT, "paste-doc.md"), "# 粘贴图片演示\n\n在此段落下粘贴截图。\n", "utf8");
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  const ctx2 = await connect();
  await sleep(2500);
  await ctx2.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(FIXTURE_ROOT)}}))`);
  await sleep(800);
  await ctx2.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('paste-doc.md'));if(e)e.click();return !!e})()`);
  await sleep(900);
  await ctx2.ev(`(()=>{const ed=document.querySelector('.ProseMirror');if(ed)ed.focus();return !!ed})()`);
  await sleep(300);

  /* 清理 assets 残留 */
  fs.rmSync(ASSETS_DIR, { recursive: true, force: true });

  /* ── 1. 右键菜单 10 顶层项 ── */
  await openMenu(ctx2);
  const menu1 = await ctx2.ev(`(()=>{const m=document.querySelector('.editor-context-menu');if(!m)return null;
    const items=[...m.querySelectorAll(':scope > .ctx-item, :scope > .ctx-group > .ctx-parent')].map(b=>b.textContent.trim().replace('›','').trim());
    return {visible:m.offsetParent!==null||getComputedStyle(m).display!=='none',items};})()`);
  ck("右键弹出菜单", menu1?.visible === true, JSON.stringify(menu1?.items));
  ck("顶层 10 项齐全（7 剪贴板簇+段落+插入+全选）",
    JSON.stringify(menu1?.items ?? []) === JSON.stringify(["剪切", "复制", "粘贴", "粘贴为纯文本", "复制为纯文本", "复制为 Markdown", "复制为 HTML", "段落", "插入", "全选"]),
    JSON.stringify(menu1?.items));

  /* ── 2. 插入子菜单展开（focus-within 通道，第二个 ctx-group；合成事件
        不触发 CSS :hover，聚焦父项按钮走 focus-within，同 CR-48 口径） ── */
  await ctx2.ev(`(()=>{const g=document.querySelectorAll('.editor-context-menu .ctx-group')[1];g.querySelector('.ctx-parent').focus();return true})()`);
  await sleep(250);
  const sub = await ctx2.ev(`(()=>{
    const g=document.querySelectorAll('.editor-context-menu .ctx-group')[1];
    const sm=g?.querySelector('.ctx-submenu');
    if(!sm)return null;
    const visible=getComputedStyle(sm).display!=='none';
    const labels=[...sm.querySelectorAll('.ctx-item')].map(b=>b.textContent.trim());
    return {visible,labels};
  })()`);
  ck("插入子菜单 focus-within 展开", sub?.visible === true);
  ck("插入子菜单 3 项（图片/表格/链接）",
    JSON.stringify(sub?.labels ?? []) === JSON.stringify(["图片", "表格", "链接"]),
    JSON.stringify(sub?.labels));

  /* ── 3. 点「表格」真实插入 3×3 ── */
  await ctx2.ev(`(()=>{
    const g=document.querySelectorAll('.editor-context-menu .ctx-group')[1];
    const btn=[...g.querySelectorAll('.ctx-submenu .ctx-item')].find(b=>b.textContent.trim()==='表格');
    btn.click(); return true;
  })()`);
  await sleep(500);
  const table = await ctx2.ev(`(()=>{
    const tables=document.querySelectorAll('.ProseMirror table');
    if(!tables.length)return null;
    const t=tables[tables.length-1];
    const rows=Array.from(t.querySelectorAll('tr'));
    return {count:tables.length,rows:rows.length,per:rows.map(r=>Array.from(r.children).map(c=>c.tagName)),th:t.querySelectorAll('th').length};
  })()`);
  ck("插入表格真实生效（出现 table）", table !== null && table.count >= 1, JSON.stringify(table));
  ck("表格 3 行 × 3 列（表头行 3 th + 2 内容行 3 td）",
    table?.rows === 3 && JSON.stringify(table?.per) === JSON.stringify([["TH", "TH", "TH"], ["TD", "TD", "TD"], ["TD", "TD", "TD"]]),
    JSON.stringify(table));
  ck("表头行 3 个 th", table?.th === 3, JSON.stringify(table?.th));

  /* ── 4. 点「链接」给选区套 link 标记（先定位光标到文首词） ── */
  await openMenu(ctx2);
  await ctx2.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'edit-goto-start'}))`);
  await sleep(150);
  await ctx2.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'edit-select-word'}))`);
  await sleep(150);
  await ctx2.ev(`(()=>{
    const g=document.querySelectorAll('.editor-context-menu .ctx-group')[1];
    const btn=[...g.querySelectorAll('.ctx-submenu .ctx-item')].find(b=>b.textContent.trim()==='链接');
    btn.click(); return true;
  })()`);
  await sleep(400);
  const link = await ctx2.ev(`(()=>{
    const a=document.querySelector('.ProseMirror a[href]');
    return a?{href:a.getAttribute('href'),text:a.textContent.slice(0,12)}:null;
  })()`);
  ck("插入链接生效（选区套 a[href=https://]）", link?.href === "https://", JSON.stringify(link));

  /* ── 5. 图片：注入 File 走 change 真实链路（落盘 + 插入节点） ── */
  const injected = await ctx2.ev(`(()=>{
    const bin=atob(${JSON.stringify(PNG_1PX_BASE64)});
    const bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
    const file=new File([bytes],"insert.png",{type:"image/png"});
    const dt=new DataTransfer();dt.items.add(file);
    const input=document.querySelector('.hidden-image-input');
    if(!input)return {input:false};
    input.files=dt.files;
    input.dispatchEvent(new Event('change'));
    return {input:true,name:input.files.length};
  })()`);
  ck("隐藏 file input 存在且接受注入", injected?.input === true, JSON.stringify(injected));
  await sleep(1500);
  const files = fs.existsSync(ASSETS_DIR) ? fs.readdirSync(ASSETS_DIR) : [];
  ck("图片已落盘 assets/image-*.png", files.length === 1 && files[0].startsWith("image-") && files[0].endsWith(".png"), JSON.stringify(files));
  if (files[0]) {
    const size = fs.statSync(path.join(ASSETS_DIR, files[0])).size;
    ck("落盘字节非空（PNG 1x1≈92B）", size > 50, `size=${size}`);
  }
  const img = await ctx2.ev(`(()=>{
    const im=[...document.querySelectorAll('.ProseMirror img')].find(i=>i.getAttribute('alt')==='insert.png');
    return im?{src:im.getAttribute('src'),alt:im.getAttribute('alt')}:null;
  })()`);
  ck("编辑器插入 image 节点（相对链接，alt=insert.png）", img !== null && String(img?.src || "").includes("assets/"), JSON.stringify(img));

  /* ── 6. 源码模式 Markdown 断言（表格/链接/图片三语法） ── */
  await ctx2.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await sleep(500);
  const src = await ctx2.ev(`document.querySelector('.source-editor')?.value ?? ''`);
  ck("Markdown 含插入的表格分隔行", src.includes("| :- | :- | :- |"), src.includes("| :- | :- | :- |") ? "ok" : src.slice(-200));
  ck("Markdown 含 https:// 链接", src.includes("https://"), "ok");
  ck(`Markdown 含图片引用 assets/${files[0] ?? "?"}`, Boolean(files[0]) && src.includes(`assets/${files[0]}`), src.slice(-120));
  await ctx2.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await sleep(400);

  /* ── 7. 静态接线断言 ── */
  const appSrc = fs.readFileSync(path.join(ROOT, "src", "App.vue"), "utf8");
  const cmdsSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useEditorCommands.ts"), "utf8");
  const uploadSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useImageUpload.ts"), "utf8");
  ck("App.vue 接线：insert-image/insert-table/insert-link + 统一图片入口 + 状态栏提示（CR-52 同步）",
    appSrc.includes('"insert-image"') && appSrc.includes('"insert-table"') && appSrc.includes('"insert-link"') &&
    appSrc.includes("insertImageBlob(") && uploadSrc.includes('invoke<string>("save_image_file"') &&
    appSrc.includes("showNotice(`插入图片失败"),
    "ok");
  ck("useEditorCommands：insertTable 装配 gfm 表格节点（table_header_row）且缺节点防御",
    cmdsSrc.includes("insertTable") && cmdsSrc.includes("table_header_row") && cmdsSrc.includes("if (!tableType || !headerRowType || !rowType || !headerCellType || !cellType) return;"),
    "ok");

  /* ── 截图证据（重开菜单展开插入子菜单） ── */
  await openMenu(ctx2, 480, 330);
  await ctx2.ev(`(()=>{const g=document.querySelectorAll('.editor-context-menu .ctx-group')[1];if(g)g.querySelector('.ctx-parent').focus();return true})()`);
  await sleep(300);
  const shot = await ctx2.send("Page.captureScreenshot", { format: "png" });
  if (shot?.data) fs.writeFileSync(pngPath, Buffer.from(shot.data, "base64"));
  ck("截图证据已保存", fs.existsSync(pngPath), pngPath);

  /* 清理测试产物并恢复初始状态，防污染后续回归脚本 */
  fs.rmSync(ASSETS_DIR, { recursive: true, force: true });
  await ctx2.ev(`location.reload()`);

  const pass = results.filter(r => r.ok).length;
  fs.writeFileSync(evPath, JSON.stringify({ cr: "CR-49", pass, total: results.length, results }, null, 2));
  console.log(`\n=== 总计 ${pass}/${results.length} PASS ===`);
  ctx2.ws.close();
  process.exit(pass === results.length ? 0 : 1);
}

main().catch((e) => { console.error("FATAL", e); process.exit(2); });
