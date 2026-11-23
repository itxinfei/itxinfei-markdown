/*
 * CR-35 缩放快捷键验证（T-054，真实 Tauri 桌面窗口 CDP）
 * 口径：Ctrl+Shift+0/= / - 与无 Shift 变体缩放、实际大小复位；
 *       Ctrl+滚轮缩放可经偏好开关关闭；缩放状态持久化（reload 后保持）。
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

/* 通过前端键盘兜底路径触发缩放（Shift 变形：+= → "+"，-= → "_"）。 */
async function keyCombo(mod, shift, key, vk) {
  const modifiers = (mod ? 2 : 0) | (shift ? 4 : 0);
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers, key, windowsVirtualKeyCode: vk });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key, windowsVirtualKeyCode: vk });
}

const zoomNow = () => ctx.ev(`(()=>{const w=document.querySelector('.editor-wrap');return w?parseFloat(getComputedStyle(w).zoom||w.style.zoom||'1'):null})()`);

try {
  ctx = await connect();
  await ctx.ev(`localStorage.removeItem('xinfeimd-zoom');localStorage.removeItem('xinfeimd-ctrl-wheel-zoom');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));

  // 1. Ctrl+Shift+= 放大（event.key 为 "+"）
  await ctx.ev(`document.querySelector('.ProseMirror')?.focus()`);
  await keyCombo(true, true, "+", 187);
  await new Promise(r => setTimeout(r, 300));
  const z1 = await zoomNow();
  ck("Ctrl+Shift+= 放大到 1.1", z1 === 1.1, `zoom=${z1}`);

  // 2. Ctrl+Shift+- 缩小（event.key 为 "_"）
  await keyCombo(true, true, "_", 189);
  await new Promise(r => setTimeout(r, 300));
  const z2 = await zoomNow();
  ck("Ctrl+Shift+- 缩小回 1", z2 === 1, `zoom=${z2}`);

  // 3. Ctrl+Shift+0 实际大小（先放大两档再复位）
  await keyCombo(true, true, "+", 187);
  await keyCombo(true, true, "+", 187);
  await new Promise(r => setTimeout(r, 200));
  const z3 = await zoomNow();
  await keyCombo(true, true, "0", 48);
  await new Promise(r => setTimeout(r, 300));
  const z4 = await zoomNow();
  ck("Ctrl+Shift+0 复位实际大小", z3 === 1.2 && z4 === 1, `before=${z3} after=${z4}`);

  // 4. 无 Shift 变体兜底（Ctrl+= 放大 / Ctrl+- 缩小，阻止 WebView2 默认页面缩放）
  await keyCombo(true, false, "=", 187);
  await new Promise(r => setTimeout(r, 300));
  const z5 = await zoomNow();
  ck("Ctrl+= 放大兜底", z5 === 1.1, `zoom=${z5}`);

  // 5. 持久化：reload 后缩放保持
  const stored = await ctx.ev(`localStorage.getItem('xinfeimd-zoom')`);
  await ctx.ev(`location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await new Promise(r => setTimeout(r, 2000));
  const z6 = await zoomNow();
  ck("缩放状态持久化（reload 后 1.1）", stored === "1.1" && z6 === 1.1, `stored=${stored} zoom=${z6}`);

  // 6. Ctrl+滚轮缩放 + 偏好开关关闭
  await ctx.ev(`window.dispatchEvent(new WheelEvent('wheel',{deltaY:-120,ctrlKey:true,bubbles:true,cancelable:true}))`);
  await new Promise(r => setTimeout(r, 300));
  const z7 = await zoomNow();
  ck("Ctrl+滚轮放大", z7 === 1.2, `zoom=${z7}`);
  await ctx.ev(`localStorage.setItem('xinfeimd-ctrl-wheel-zoom','0')`);
  await ctx.ev(`window.dispatchEvent(new WheelEvent('wheel',{deltaY:-120,ctrlKey:true,bubbles:true,cancelable:true}))`);
  await new Promise(r => setTimeout(r, 300));
  const z8 = await zoomNow();
  ck("偏好开关关闭后 Ctrl+滚轮不缩放", z8 === 1.2, `zoom=${z8}`);
  await ctx.ev(`localStorage.removeItem('xinfeimd-ctrl-wheel-zoom')`);

  // 7. 复位收尾
  await ctx.ev(`(()=>{const w=document.querySelector('.editor-wrap');return w?parseFloat(getComputedStyle(w).zoom||w.style.zoom||'1'):null})()`);
  await keyCombo(true, true, "0", 48);
  await new Promise(r => setTimeout(r, 300));
  const z9 = await zoomNow();
  ck("复位回 100%", z9 === 1, `zoom=${z9}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr35.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-35", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr35-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-35 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
