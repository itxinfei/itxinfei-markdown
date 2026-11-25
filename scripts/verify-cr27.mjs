/* CR-27 Tauri 真实桌面窗口验证（WebView2 + CDP，非浏览器代理）
 * 前置：以 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 启动 pnpm tauri dev
 * 覆盖：T-022 复制为 Markdown/HTML、T-023 粘贴为纯文本、T-026 选区命令、T-027 跳转命令。
 * 输出 docs/benchmarks/ui-contrast/ui-cr27-verification.json + 截图
 */
import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../docs/benchmarks/ui-contrast/ui-cr27-verification.json");
const SHOT = join(dirname(OUT), "ui-cr27.png");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let targets;
for (let i = 0; i < 60; i += 1) {
  await sleep(300);
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); if (targets?.length) break; } catch {}
}
if (!targets?.length) { console.error(`未找到 Tauri 桌面窗口调试端口 ${PORT}`); process.exit(3); }
const page = targets.find((t) => t.type === "page" && /^(http|tauri|file)/.test(t.url || "")) || targets.find((t) => t.type === "page");
if (!page) { console.error("未找到页面 target"); process.exit(3); }
console.log(`连上真实桌面窗口: ${page.title} | ${page.url}`);

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, to) => { ws.onopen = r; setTimeout(() => to(new Error("CDP 超时")), 10000); });
let seq = 0; const pending = new Map(); const consoleErrors = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error")
    consoleErrors.push(m.params.args?.map((a) => a.value || a.description).join(" "));
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
const send = (method, params = {}) => { const id = ++seq; return new Promise((res, rej) => { pending.set(id, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id, method, params })); }); };
const ev = async (exp) => { const r = await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " :: " + JSON.stringify(r.result)); return r.result?.value; };
const key = async (keyName, code, vk, modifiers = 0) => { const base = { key: keyName, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers }; await send("Input.dispatchKeyEvent", { type: "keyDown", ...base }); await send("Input.dispatchKeyEvent", { type: "keyUp", ...base }); };
await send("Page.enable"); await send("Runtime.enable");
// 授予剪贴板读写权限，否则 CDP Eval 上下文 readText 被拒（环境限制，非代码缺陷）
try {
  await send("Browser.grantPermissions", { origin: page.url.replace(/\/$/, ""), permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
} catch (e) { console.log("权限授予跳过: " + e.message); }
for (let i = 0; i < 60; i += 1) { await sleep(250); if ((await ev("document.readyState")) === "complete") break; }
await sleep(2000);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name} :: ${detail}`); };

const setupProbe = await ev(`(()=>{
  const app=document.querySelector('#app')?.__vue_app__;
  let cmds=null, view=null;
  const walk=(c,d)=>{ if(!c||d>30)return;
    const s=c.setupState;
    if(s && !cmds && s.commands && typeof s.commands.selectLine==='function') cmds=s.commands;
    const f=s?.getView || c.exposed?.getView || c.exposeProxy?.getView;
    if(typeof f==='function'){try{const v=f();if(v&&v.state&&!view)view=v}catch{}}
    walk(c.subTree,d+1); if(c.component)walk(c.component,d+1);
    if(Array.isArray(c.children))for(const ch of c.children)walk(ch.component||ch,d+1);
  };
  walk(app?._instance,0);
  window.__cr27cmds=cmds; window.__cr27view=view;
  return { cmds: !!cmds, methods: cmds?Object.keys(cmds).filter(k=>/select|goto|copyAs|pasteAs/.test(k)):[], view: !!view };
})()`);
ck("拿到命令对象与编辑器 view", setupProbe.cmds && setupProbe.view, `methods=${JSON.stringify(setupProbe.methods)}`);

const docText = () => ev(`window.__cr27view ? window.__cr27view.state.doc.toString() : 'no-view'`);
const selText = () => ev(`(()=>{const s=window.__cr27view.state.selection;return window.__cr27view.state.doc.textBetween(s.from,s.to,'\\n')})()`);
const selPos = () => ev(`(()=>{const s=window.__cr27view.state.selection;return {from:s.from,to:s.to}})()`);

// 彻底清空：多次 Ctrl+A + Backspace，直到只剩一个空段落
await ev(`document.querySelector('.ProseMirror').focus()`);
for (let i = 0; i < 4; i += 1) { await key("a", "KeyA", 65, 2); await key("Backspace", "Backspace", 8); await sleep(120); }
await sleep(300);
const cleared = await docText();
ck("编辑器清空为单空段", cleared === "doc(paragraph)" || cleared === 'doc(paragraph(""))', `doc=${cleared.slice(0, 60)}`);

// 输入已知文本（单段）——先重新聚焦，确保 insertText 落到编辑器
await ev(`document.querySelector('.ProseMirror').focus()`);
await sleep(150);
await send("Input.insertText", { text: "alpha beta gamma" });
await sleep(400);
const t0 = await docText();
ck("测试文本输入成功", /alpha beta gamma/.test(t0), `doc=${t0.slice(0, 60)}`);

// ---- T-027：跳转命令（先把光标移开，再用命令跳首尾）----
await ev(`window.__cr27cmds.moveToDocEnd()`); await sleep(200);
const atEnd = await selPos();
const docSize = await ev(`window.__cr27view.state.doc.content.size`);
ck("T-027 跳到文档末尾", atEnd.from >= docSize - 3, `from=${atEnd.from} docSize=${docSize}`);
await ev(`window.__cr27cmds.moveToDocStart()`); await sleep(200);
const atStart = await selPos();
ck("T-027 跳到文档开头", atStart.from <= 1, `from=${atStart.from}`);

// ---- T-026：选词 / 选行 ----
// 光标在文档开头（pos 1），向右 2 格到 "alp|ha"，selectWord 应得 "alpha"
await key("ArrowRight", "ArrowRight", 39); await key("ArrowRight", "ArrowRight", 39); await sleep(150);
await ev(`window.__cr27cmds.selectWord()`); await sleep(200);
const wordText = await selText();
ck("T-026 选择当前词=alpha", wordText === "alpha", `text=${wordText}`);
await ev(`window.__cr27cmds.selectLine()`); await sleep(200);
const lineText = await selText();
ck("T-026 选择当前行=整段", /alpha beta gamma/.test(lineText), `text=${lineText}`);

// ---- T-027 键盘绑定：Ctrl+End / Ctrl+Home ----
await key("End", "End", 35, 2); await sleep(200);
const kbEnd = await selPos();
ck("Ctrl+End 键盘跳转生效", kbEnd.from >= docSize - 3, `from=${kbEnd.from}`);
await key("Home", "Home", 36, 2); await sleep(200);
const kbStart = await selPos();
ck("Ctrl+Home 键盘跳转生效", kbStart.from <= 1, `from=${kbStart.from}`);

// ---- T-023：粘贴为纯文本 ----
await ev(`(async()=>{ await navigator.clipboard.writeText('PASTED'); return 1 })()`);
await ev(`window.__cr27cmds.moveToDocEnd()`); await sleep(150);
const pasteResult = await ev(`(async()=>{try{await window.__cr27cmds.pasteAsPlainText();return 'ok'}catch(e){return 'ERR:'+e.message}})()`);
await sleep(300);
const afterPaste = await docText();
ck("T-023 粘贴为纯文本", pasteResult === "ok" && /PASTED/.test(afterPaste) && !/<b>/.test(afterPaste), `result=${pasteResult} tail=${afterPaste.slice(-40)}`);

// ---- T-022：复制为 Markdown / HTML ----
await ev(`window.__cr27cmds.selectAll()`); await sleep(150);
const cmMd = await ev(`(async()=>{try{await window.__cr27cmds.copyAsMarkdown();return await navigator.clipboard.readText()}catch(e){return 'ERR:'+e.message}})()`);
ck("T-022 复制为 Markdown 写入剪贴板", typeof cmMd === "string" && cmMd.length > 0 && !cmMd.startsWith("ERR:"), `len=${cmMd?.length} head=${String(cmMd).slice(0, 30)}`);
const cmHtml = await ev(`(async()=>{try{await window.__cr27cmds.copyAsHtml();return await navigator.clipboard.readText()}catch(e){return 'ERR:'+e.message}})()`);
ck("T-022 复制为 HTML 写入剪贴板", typeof cmHtml === "string" && cmHtml.length > 0 && !cmHtml.startsWith("ERR:"), `len=${cmHtml?.length} head=${String(cmHtml).slice(0, 40)}`);

const menuIpc = await ev(`(()=>typeof (window.__TAURI_INTERNALS__||{}).invoke==='function')()`);
ck("Tauri IPC 可用（原生菜单事件通道）", menuIpc, `invoke=${menuIpc}`);
ck("无 console.error", consoleErrors.length === 0, `errors=${JSON.stringify(consoleErrors).slice(0, 200)}`);

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.data) writeFileSync(SHOT, Buffer.from(shot.data, "base64"));
const passed = checks.filter((c) => c.ok).length;
const result = {
  meta: { cr: "CR-27", source: "Tauri 2 desktop window (WebView2) + CDP", note: "直连真实桌面窗口；命令经组件树取得，快捷键用真实键盘事件。", capturedAt: new Date().toISOString() },
  passed, total: checks.length, checks, consoleErrors,
};
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`\n=== CR-27 桌面窗口实测 ${passed}/${checks.length} PASS ===`);
try { ws.close(); } catch {}
process.exit(passed === checks.length ? 0 : 1);
