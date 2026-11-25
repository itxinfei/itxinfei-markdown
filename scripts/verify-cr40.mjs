/*
 * CR-40 编辑体验批验证（真实 Tauri 桌面窗口 CDP）
 * 口径：
 *  - T-025 智能粘贴：剪贴板 text/html（h1+段落+strong）粘贴后按 schema 解析为
 *    标题节点与加粗标记，而非纯文本插入；
 *  - T-021/T-024 默认复制=富文本：剪贴板同时含 text/html（语义 HTML 无主题样式）与 text/plain；
 *  - T-026 选区语义：Ctrl+L 选行 / Ctrl+D 选词 / Ctrl+E 选样式范围 / Ctrl+Shift+D 删词
 *    （快捷键走前端全局监听，CDP Input.dispatchKeyEvent 可触发；命令经 window
 *    CustomEvent「menu-command」直发，同 CR-30 自动化口径）。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import path from "path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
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

const MOD = 2;       // CDP modifiers：Ctrl=2
const SHIFT = 8;     // CDP modifiers：Shift=8（4 是 Meta，勿混）
async function key(mod, shift, keyName, vk) {
  const m = (mod ? MOD : 0) | (shift ? SHIFT : 0);
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: m, key: keyName, windowsVirtualKeyCode: vk });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: m, key: keyName, windowsVirtualKeyCode: vk });
  await new Promise(r => setTimeout(r, 120));
}
const arrowLeft = () => key(false, false, "ArrowLeft", 37);
async function menu(id) {
  await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:${JSON.stringify(id)}}))`);
  await new Promise(r => setTimeout(r, 250));
}
const docText = () => ctx.ev(`document.querySelector('.ProseMirror')?.textContent ?? ''`);
const selText = () => ctx.ev(`(()=>{const s=window.getSelection();return s?s.toString():''})()`);

try {
  ctx = await connect();
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','1');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));
  // WebView2 剪贴板读写需授权；reload 后要重新授权（CR-34 结论）
  await ctx.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });

  // 编辑器聚焦并清空
  await ctx.ev(`document.querySelector('.ProseMirror')?.focus()`);
  await menu("edit-select-all");
  await menu("edit-delete");
  await new Promise(r => setTimeout(r, 200));

  // 1. 输入底文，测 Ctrl+D 选词（光标在词内）
  await ctx.send("Input.insertText", { text: "one two three" });
  await new Promise(r => setTimeout(r, 200));
  await arrowLeft(); // 光标进入 three 内部
  await key(true, false, "d", 68);
  const word = await selText();
  ck("Ctrl+D 选词=three", word === "three", `sel=${JSON.stringify(word)}`);

  // 2. Ctrl+L 选行
  await key(true, false, "l", 76);
  const line = await selText();
  ck("Ctrl+L 选行=整段", line === "one two three", `sel=${JSON.stringify(line)}`);

  // 3. Ctrl+Shift+D 删词（整行选区后 ArrowLeft 塌缩到行首，删掉行首的 one）
  await arrowLeft();
  await key(true, true, "d", 68);
  await new Promise(r => setTimeout(r, 200));
  const afterDel = await docText();
  ck("Ctrl+Shift+D 删词", afterDel === " two three", `doc=${JSON.stringify(afterDel)}`);

  // 4. T-025 智能粘贴：HTML 剪贴板 → 标题节点 + strong 标记
  await ctx.evAwait(`(async()=>{
    const item = new ClipboardItem({
      'text/plain': new Blob(['fallback'], {type:'text/plain'}),
      'text/html': new Blob(['<h1>大标题</h1><p>段落 <strong>加粗</strong> 结尾</p>'], {type:'text/html'}),
    });
    await navigator.clipboard.write([item]);
    return true;
  })()`);
  await menu("edit-paste");
  await new Promise(r => setTimeout(r, 400));
  const pasted = await ctx.ev(`(()=>{const ed=document.querySelector('.ProseMirror');if(!ed)return null;const h=ed.querySelector('h1');const s=ed.querySelector('strong');return {h1:h?.textContent, strong:s?.textContent, text:ed.textContent}})()`);
  ck("智能粘贴 HTML→标题+加粗", pasted?.h1 === "大标题" && pasted?.strong === "加粗", JSON.stringify(pasted));

  // 5. Ctrl+E 选样式范围：光标移进「加粗」二字内（末尾起 4 次 ArrowLeft）
  for (let i = 0; i < 4; i++) await arrowLeft();
  await key(true, false, "e", 69);
  const markSel = await selText();
  ck("Ctrl+E 选样式范围=加粗", markSel === "加粗", `sel=${JSON.stringify(markSel)}`);

  // 6. T-021/T-024 默认复制=富文本（text/html + text/plain，无主题样式）
  await menu("edit-select-all");
  await menu("edit-copy");
  await new Promise(r => setTimeout(r, 300));
  const clip = await ctx.evAwait(`(async()=>{
    const items = await navigator.clipboard.read();
    const out = {};
    for (const it of items) {
      if (it.types.includes('text/html')) out.html = await (await it.getType('text/html')).text();
      if (it.types.includes('text/plain')) out.plain = await (await it.getType('text/plain')).text();
    }
    return out;
  })()`);
  ck("复制含 text/html+text/plain", !!clip?.html && !!clip?.plain,
    `html=${String(clip?.html || "").slice(0, 80)} plain=${String(clip?.plain || "").slice(0, 40)}`);
  ck("text/html 为语义 HTML 且含 strong", String(clip?.html || "").includes("<strong>") && !String(clip?.html || "").includes("<style"), String(clip?.html || "").slice(0, 120));

  // 7. 源码静态断言：菜单两项与前端快捷键接线
  const libRs = fs.readFileSync("src-tauri/src/lib.rs", "utf8");
  const appVue = fs.readFileSync("src/App.vue", "utf8");
  ck("菜单含选择样式范围/删除当前词", libRs.includes("edit-select-mark-range") && libRs.includes("edit-delete-word"));
  ck("前端快捷键 Ctrl+E→样式范围、Ctrl+Shift+D→删词", appVue.includes("selectMarkRange") && appVue.includes("deleteWordAtCursor"));

  // 截图
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr40.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-40", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr40-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-40 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
