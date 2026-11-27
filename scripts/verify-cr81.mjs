/*
 * CR-81 验证：P0 三项（公式渲染 / 重新打开入菜单 / 菜单勾选态）。
 * 真实 Tauri 桌面窗口（CDP :9222），非浏览器预览。
 * 原生菜单文字与勾选态不在 DOM 内，由 scripts/dump-menu-state.ps1 取，证据见
 * docs/evidence/cr81-p0-menus-math.md。
 */
import fs from "node:fs";

const OUT = "docs/benchmarks/ui-contrast/ui-cr81-verification.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-cr81-math.png";
const NOW = new Date().toISOString();
const ENV = "Tauri 2 桌面窗口 Windows WebView2, CDP :9222, dev";
const CMD = "node scripts/verify-cr81.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: ["ui-cr81-verification.json", "ui-cr81-math.png", "cr81-p0-menus-math.md"],
  });

async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id; pend.set(n, (m) => r(m));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = (expression) => send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
          .then((r) => {
            const payload = r?.result;
            if (payload?.exceptionDetails) throw new Error("eval: " + JSON.stringify(payload.exceptionDetails).slice(0, 300));
            return payload?.result?.value;
          });
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 9222 连接失败");
}

const ctx = await connect();
const { ev, send } = ctx;

/* 归位：浅色、侧栏展开、源码模式关闭、新建空文档。 */
await ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','true')`);
const inSource = await ev(`!!document.querySelector('.source-editor')`);
if (inSource) {
  await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
  await sleep(400);
}
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-new'}))`);
await sleep(500);

const DOC = [
  "# 公式渲染",
  "",
  "行内公式 $x^2 + y^2 = z^2$ 应渲染。",
  "",
  "$$E = mc^2$$",
  "",
  "```math",
  "\\int_0^1 x^2 dx = \\frac{1}{3}",
  "```",
  "",
  "普通 **粗体** 与 `code $not$` 不应渲染。",
  "",
].join("\n");

await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
await sleep(400);
await ev(`(()=>{const ta=document.querySelector('.source-editor');ta.value=${JSON.stringify(DOC)};ta.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
await sleep(300);
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
await sleep(900);

const render = await ev(`(()=>{
  const inline=[...document.querySelectorAll('.math-widget.math-inline')];
  const block=[...document.querySelectorAll('.math-widget.math-block')];
  return {
    inline: inline.length, block: block.length,
    katexInline: document.querySelectorAll('.math-inline .katex').length,
    katexBlock: document.querySelectorAll('.math-block .katex').length,
    hidden: document.querySelectorAll('.math-source-hidden').length,
    hiddenDisplay: (()=>{const h=document.querySelector('.math-source-hidden');return h?getComputedStyle(h).display:null})(),
    inlineText: inline.map((e) => e.textContent.trim()),
    blockText: block.map((e) => e.textContent.trim()),
    codeSpanRendered: document.querySelectorAll('.ProseMirror code .katex').length
  }
})()`);

/* 点公式 → 选中源码进入编辑：该条装饰撤掉，其余保留。 */
const click = await ev(`(()=>{
  const w=document.querySelector('.math-widget.math-inline');if(!w)return false;
  w.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,view:window}));return true
})()`);
await sleep(500);
const afterClick = await ev(`({
  widgetInline: document.querySelectorAll('.math-widget.math-inline').length,
  hidden: document.querySelectorAll('.math-source-hidden').length
})`);

/* RT：进出源码模式后原文必须一字不差（装饰层不碰磁盘内容）。 */
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
await sleep(500);
const sourceVisible = await ev(`!!document.querySelector('.source-editor')`);
const rtRaw = await ev(`document.querySelector('.source-editor')?.value ?? ''`);
const rtText = typeof rtRaw === "string" ? rtRaw : "";
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
await sleep(800);

/* 重新打开已关闭文件：空窗口应给状态栏提示（菜单项路径与 Ctrl+Shift+T 共用入口）。 */
await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-reopen'}))`);
await sleep(400);
const reopenNotice = await ev(`document.querySelector('.status-note')?.textContent || ''`);

/* 截图前把光标移出公式（点击公式会临时露出源码，这是设计行为）；末尾再确认
   行内/块级都回到渲染态，避免用「源码态」截图冒充渲染态。 */
await ev(`(()=>{const pm=document.querySelector('.ProseMirror');pm.focus();
  pm.dispatchEvent(new KeyboardEvent('keydown',{key:'End',ctrlKey:true,bubbles:true,cancelable:true}));return true})()`);
await sleep(500);
const finalRender = await ev(`({
  inline: document.querySelectorAll('.math-widget.math-inline .katex').length,
  block: document.querySelectorAll('.math-widget.math-block .katex').length
})`);

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot?.result?.data) fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

const mathOk = render &&
  render.inline === 1 && render.block === 2 &&
  render.katexInline === 1 && render.katexBlock === 2 &&
  render.hidden === 3 && render.hiddenDisplay === "none" &&
  render.codeSpanRendered === 0;
rec("CR-81-MATH", mathOk ? "pass" : "fail",
  `行内=${render?.inline}（KaTeX ${render?.katexInline}）；块级=${render?.block}（KaTeX ${render?.katexBlock}）；源码折叠=${render?.hidden}/${render?.hiddenDisplay}；行内代码内公式渲染=${render?.codeSpanRendered}；文本=${JSON.stringify(render?.inlineText)}|${JSON.stringify(render?.blockText)}`,
  "行内 1 + 块级 2 全部出现 KaTeX DOM；行内代码里的 $ 不渲染；折叠源码 display:none");

const clickOk = click && afterClick?.widgetInline === 0 && afterClick?.hidden === 2;
rec("CR-81-MATH-EDIT", clickOk ? "pass" : "fail",
  `点击行内公式=${click}；点击后行内组件=${afterClick?.widgetInline}；折叠源码 3→${afterClick?.hidden}`,
  "点击公式后光标进入源码范围、该条装饰撤掉（其余两条保持不变）");

const rtOk = rtText.includes("$x^2 + y^2 = z^2$") && rtText.includes("$$E = mc^2$$") && rtText.includes("```math");
rec("CR-81-RT", rtOk ? "pass" : "fail",
  `源码模式可见=${sourceVisible}；往返文本含行内=${rtText.includes("$x^2 + y^2 = z^2$")}、块级=${rtText.includes("$$E = mc^2$$")}、math 围栏=${rtText.includes("```math")}；长度=${rtText.length}`,
  "装饰只在视图层，源码模式往返三类公式语法原样保留");

const reopenOk = /无最近关闭文件|已重新打开/.test(reopenNotice);
rec("CR-81-REOPEN", reopenOk ? "pass" : "fail",
  `dispatchMenu('file-reopen') 后状态栏=${JSON.stringify(reopenNotice)}`,
  "空窗口给「无最近关闭文件」提示；有关闭栈时走 reopenLast（原生菜单项与 Ctrl+Shift+T 共用该入口）");

fs.mkdirSync("docs/benchmarks/ui-contrast", { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ meta: { cr: "CR-81", environment: ENV, command: CMD, produced_at: NOW }, records }, null, 2));
console.log(JSON.stringify({ render, afterClick, reopenNotice, finalRender, verdicts: records.map((r) => `${r.requirement_id}:${r.verdict}`) }, null, 2));
ctx.ws.close();
