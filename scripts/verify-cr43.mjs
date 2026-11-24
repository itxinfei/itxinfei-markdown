/*
 * CR-43 粘贴图片落盘验证（真实 Tauri 桌面窗口 CDP + 磁盘断言 + 源码静态断言）
 * 口径（MarkText/VNote 双源印证）：paste 事件携带图片时拦截，
 * 经后端 save_image_file 存「文档同目录/assets」，插入 image 节点相对链接。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import path from "path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
const ROOT = "e:\\MyCode\\xinfeimd\\docs\\benchmarks\\tree-fixture";
const ASSETS_DIR = "docs/benchmarks/tree-fixture/assets";
const PNG_1PX_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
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
        const evAwait = async (exp) => (await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }))?.result?.value;
        return { ws, send, ev, evAwait };
      }
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`无法连接 CDP :${PORT}`);
}

try {
  ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2500));

  // 测试前清理 assets 目录残留；夹具会被自动保存回写，先重置为固定基线
  fs.rmSync(ASSETS_DIR, { recursive: true, force: true });
  fs.writeFileSync(path.join(ROOT, "paste-doc.md"), "# 粘贴图片演示\n\n在此段落下粘贴截图。\n", "utf8");

  // 1. 打开 fixture 文档
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(ROOT)}}))`);
  await new Promise(r => setTimeout(r, 800));
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('paste-doc.md'));if(e)e.click();return !!e})()`);
  await new Promise(r => setTimeout(r, 900));

  // 2. 光标置于文末，模拟粘贴图片（DataTransfer + ClipboardEvent）
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "End", windowsVirtualKeyCode: 35 });
  const dispatched = await ctx.evAwait(`(async()=>{
    const bin = atob(${JSON.stringify(PNG_1PX_BASE64)});
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], "paste.png", { type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(file);
    const ed = document.querySelector('.ProseMirror');
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    ed.dispatchEvent(ev);
    return true;
  })()`);
  await new Promise(r => setTimeout(r, 1200));

  // 3. 磁盘断言：assets/image-*.png 存在
  const files = fs.existsSync(ASSETS_DIR) ? fs.readdirSync(ASSETS_DIR) : [];
  ck("图片已落盘 assets/image-*.png", files.length === 1 && files[0].startsWith("image-") && files[0].endsWith(".png"), JSON.stringify(files));
  if (files[0]) {
    const size = fs.statSync(path.join(ASSETS_DIR, files[0])).size;
    ck("落盘字节非空（PNG 1x1≈92B）", size > 50, `size=${size}`);
  }

  // 4. 编辑器断言：img 元素出现且 src 为相对路径
  const img = await ctx.ev(`(()=>{const im=document.querySelector('.ProseMirror img');return im?{src:im.getAttribute('src'),alt:im.getAttribute('alt')}:null})()`);
  ck("编辑器插入 image 节点（相对链接）", img !== null && String(img?.src || "").includes("assets/"), JSON.stringify(img));

  // 5. 源码模式：Markdown 文本为 ![alt](assets/...)（update:modelValue 链路已写入 currentDoc）
  await ctx.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await new Promise(r => setTimeout(r, 500));
  const src = await ctx.ev(`document.querySelector('.source-editor')?.value ?? ''`);
  ck("Markdown 含 ![...](assets/...) 引用", /!\[[^\]]*\]\(assets\//.test(src) && src.includes(`assets/${files[0]}`), src.slice(-120));
  await ctx.ev(`[...document.querySelectorAll('.status-tool')].find(b=>b.title.includes('源码模式'))?.click()`);
  await new Promise(r => setTimeout(r, 400));

  // 6. 未保存文档粘贴 → 错误提示路径（docDir 空）源码断言即可（UI 提示走 console.warn）
  const innerVue = fs.readFileSync("src/components/MilkdownInner.vue", "utf8");
  const libRs = fs.readFileSync("src-tauri/src/lib.rs", "utf8");
  const uploadComposable = fs.readFileSync("src/composables/useImageUpload.ts", "utf8");
  ck("paste 拦截与 handleImagePaste 接线（CR-52 收归统一入口）",
    innerVue.includes('i.type.startsWith("image/")') && innerVue.includes("insertImageBlob(") &&
    uploadComposable.includes('invoke<string>("save_image_file"'));
  ck("save_image_file 注册且文件名白名单", libRs.includes("fn save_image_file") && libRs.includes("save_image_file,") && libRs.includes('starts_with(\'.\')'));

  // 清理测试产物（磁盘断言已记录证据于 JSON）
  fs.rmSync(ASSETS_DIR, { recursive: true, force: true });

  // 截图
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr43.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-43", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr43-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-43 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
