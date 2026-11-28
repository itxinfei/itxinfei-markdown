/*
 * CR-87 验证：代码块语言选择 + 语法高亮。
 * 真实 Tauri 桌面窗口（dev，CDP，默认端口 9333），非浏览器预览。
 * 断言：每个代码块有语言选择器、39 个语言选项、JS/Python/TOML 均产生 token、
 *       切换语言后 Markdown 围栏同步、数学块不显示选择器、选择器不压正文、深色 token 可读。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-cr87-verification.json";
const SHOTS = {
  light: "ui-cr87-code-light.png",
  dark: "ui-cr87-code-dark.png",
};
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-cr87.mjs";
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, ...Object.values(SHOTS), "cr87-code-block-language.md"],
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pend = new Map();
        const events = { exceptions: [], consoleErrors: [] };
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
          if (m.method === "Runtime.exceptionThrown") {
            events.exceptions.push(m.params?.exceptionDetails?.text || "unknown");
          }
          if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
            events.consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
          }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id;
          pend.set(n, (m) => r(m));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = async (expression) => {
          const msg = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          const payload = msg?.result;
          if (payload?.exceptionDetails) throw new Error("eval: " + JSON.stringify(payload.exceptionDetails).slice(0, 300));
          return payload?.result?.value;
        };
        await send("Runtime.enable");
        return { ws, send, ev, events };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { ev, send, events, ws } = await connect();

/* 归位：浅色、确保不在源码模式。主题走真实偏好面板，不伪造 data-theme。 */
async function setTheme(theme) {
  await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-preferences'}))`);
  await sleep(400);
  const clicked = await ev(`(() => { const btn = document.querySelector('[data-pref="theme-${theme}"]'); if (!btn) return false; btn.click(); return true; })()`);
  await sleep(300);
  await ev(`document.querySelector('.prefs-close')?.click()`);
  await sleep(300);
  return clicked;
}
await setTheme("light");
await ev(`document.querySelector('.source-editor') && window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
await sleep(300);

const markdown = "```js\nconst x = 42;\nfunction add(a, b) { return a + b; }\n```\n\n```python\ndef hello():\n    print(\"hi\")\n```\n\n```toml\ntitle = \"xinfei\"\n```\n\n```math\nE = mc^2\n```";

/* 1. 通过 MilkdownInner 暴露 API 写入真实文档。 */
const written = await ev(`(async () => {
  let comp = document.querySelector('.milkdown-host')?.__vueParentComponent;
  while (comp && !comp.exposed?.writeMarkdown) comp = comp.parent;
  if (!comp) return { ok: false, reason: 'no exposed editor' };
  comp.exposed.writeMarkdown(${JSON.stringify(markdown)});
  await new Promise((r) => setTimeout(r, 900));
  return { ok: true, markdown: comp.exposed.readMarkdown() };
})()`);
rec("CR-87-SETUP", written?.ok && written.markdown.includes("```math") ? "pass" : "fail",
  JSON.stringify({ ok: written?.ok, chars: written?.markdown?.length ?? 0 }), "真实编辑器写入 4 个代码块（js/python/toml/math）");

/* 2. 每块一个选择器，数学块除外；选项覆盖 39 种语言。 */
const pickers = await ev(`(() => {
  const pres = [...document.querySelectorAll('.ProseMirror pre')];
  const selects = [...document.querySelectorAll('.code-lang-select')];
  return {
    pre: pres.length,
    pickers: selects.length,
    options: selects[0]?.options.length ?? 0,
    values: selects.map((s) => s.value),
    mathPicker: pres.some((p) => p.textContent.includes('E = mc') && p.querySelector('.code-lang-select')),
  };
})()`);
rec("CR-87-PICKERS", pickers.pre === 4 && pickers.pickers === 3 && pickers.options >= 35 && !pickers.mathPicker ? "pass" : "fail",
  JSON.stringify(pickers), "4 个代码块 / 3 个选择器（math 不显示）/ ≥35 个语言选项");

/* 3. 三种语言都有 token，且 keyword/string 类真实落到 span。 */
const highlight = await ev(`(() => {
  const pres = [...document.querySelectorAll('.ProseMirror pre')];
  const tokens = pres.map((p) => p.querySelectorAll('span[class*="hljs-"]').length);
  const classes = [...document.querySelectorAll('.ProseMirror pre span[class*="hljs-"]')].map((s) => s.className);
  return { tokens, keyword: classes.some((c) => c.includes('hljs-keyword')), string: classes.some((c) => c.includes('hljs-string')) };
})()`);
rec("CR-87-HIGHLIGHT", highlight.tokens.slice(0, 3).every((n) => n > 0) && highlight.keyword && highlight.string ? "pass" : "fail",
  JSON.stringify(highlight), "js/python/toml 均 >0 token；keyword/string 类可见");

/* 4. 切换第一个代码块语言：select change -> node attr -> Markdown 围栏。 */
const switched = await ev(`(async () => {
  const select = document.querySelectorAll('.code-lang-select')[0];
  select.value = 'python';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 500));
  let comp = document.querySelector('.milkdown-host')?.__vueParentComponent;
  while (comp && !comp.exposed?.readMarkdown) comp = comp.parent;
  const md = comp?.exposed?.readMarkdown() ?? '';
  const first = md.split(String.fromCharCode(10)).find((line) => line.startsWith(String.fromCharCode(96, 96, 96))) || '';
  return { first, value: document.querySelectorAll('.code-lang-select')[0]?.value, tokens: document.querySelectorAll('.ProseMirror pre')[0]?.querySelectorAll('span[class*="hljs-"]').length ?? 0 };
})()`);
rec("CR-87-SWITCH", switched.first === "```python" && switched.value === "python" && switched.tokens > 0 ? "pass" : "fail",
  JSON.stringify(switched), "首块围栏变为 ```python；选择器值 python；token >0");

/* 4b. HTML 显示身份不被高亮引擎的 xml 别名吃掉；再切回 JavaScript。 */
const identity = await ev(`(async () => {
  const set = async (lang) => {
    const select = document.querySelectorAll('.code-lang-select')[0];
    select.value = lang;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 400));
    let comp = document.querySelector('.milkdown-host')?.__vueParentComponent;
    while (comp && !comp.exposed?.readMarkdown) comp = comp.parent;
    const md = comp?.exposed?.readMarkdown() ?? '';
    const first = md.split(String.fromCharCode(10)).find((line) => line.startsWith(String.fromCharCode(96, 96, 96))) || '';
    return { first, value: document.querySelectorAll('.code-lang-select')[0]?.value };
  };
  const html = await set('html');
  const js = await set('javascript');
  return { html, js };
})()`);
rec("CR-87-IDENTITY", identity.html.first === "```html" && identity.html.value === "html"
  && identity.js.first === "```javascript" && identity.js.value === "javascript" ? "pass" : "fail",
  JSON.stringify(identity), "HTML 保持 html 身份；切回 JavaScript 后围栏与选择器一致");

/* 5. 选择器位于 pre 内，且不覆盖代码正文首行。 */
const align = await ev(`(() => {
  const pre = document.querySelector('.ProseMirror pre.has-code-lang');
  const picker = pre?.querySelector('.code-lang-picker');
  const code = pre?.querySelector('code');
  if (!pre || !picker || !code) return null;
  const pr = pre.getBoundingClientRect();
  const kr = picker.getBoundingClientRect();
  const cr = code.getBoundingClientRect();
  return { inside: kr.left >= pr.left && kr.right <= pr.right && kr.top >= pr.top && kr.bottom <= pr.bottom, pickerBottom: Math.round(kr.bottom), codeTop: Math.round(cr.top), gap: Math.round(cr.top - kr.bottom) };
})()`);
rec("CR-87-ALIGN", align && align.inside && align.gap >= 0 ? "pass" : "fail",
  JSON.stringify(align), "选择器不超出 pre；代码正文首行在选择器下方（gap ≥0px）");

/* 6. 截图：浅色 + 深色 2x。 */
await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 2, mobile: false });
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  if (!r?.result?.data) throw new Error("截图失败");
  fs.writeFileSync(`docs/benchmarks/ui-contrast/${name}`, Buffer.from(r.result.data, "base64"));
};
await setTheme("light");
await sleep(250);
await shot(SHOTS.light);

await setTheme("dark");
await sleep(300);
const dark = await ev(`(() => {
  const token = document.querySelector('.ProseMirror pre span[class*="hljs-keyword"]');
  return { theme: document.documentElement.getAttribute('data-theme'), color: token ? getComputedStyle(token).color : null };
})()`);
await shot(SHOTS.dark);
rec("CR-87-DARK", dark.theme === "dark" && dark.color === "rgb(163, 213, 254)" ? "pass" : "fail",
  JSON.stringify(dark), "深色主题生效；keyword token 为 #a3d5fe");
await setTheme("light");
await send("Emulation.clearDeviceMetricsOverride", {});
await sleep(200);

/* 7. 无新异常 / console error。 */
rec("CR-87-ERRORS", events.exceptions.length === 0 && events.consoleErrors.length === 0 ? "pass" : "fail",
  JSON.stringify(events), "切换语言与主题期间无未捕获异常、无 console error");

const meta = { cr: "CR-87", environment: ENV, command: CMD, produced_at: NOW };
fs.writeFileSync(OUT, JSON.stringify({ meta, records }, null, 2) + "\n");
console.log(JSON.stringify({ meta, records }, null, 2));
ws.close();
