/*
 * CR-96 F-21：系统拼写检查（WebView2 原生）+ 中文不参与 + 偏好即时开关。
 * 通过 CDP 截图回灌 canvas 统计红色波浪线像素，避免「只看属性不看结果」。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-cr96-spellcheck.json";
const SHOT_ON = "docs/benchmarks/ui-contrast/ui-cr96-spellcheck-on.png";
const SHOT_OFF = "docs/benchmarks/ui-contrast/ui-cr96-spellcheck-off.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-spellcheck.mjs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pending = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
        const ev = async (expression) => {
          const msg = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          if (msg?.result?.exceptionDetails) throw new Error(`eval: ${JSON.stringify(msg.result.exceptionDetails).slice(0, 500)}`);
          return msg?.result?.result?.value;
        };
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const base = path.join(os.tmpdir(), `xinfeimd-spell-${Date.now()}`);
fs.mkdirSync(base, { recursive: true });
const md = [
  "# Spell check",
  "",
  "This sentance has a speling eror.",
  "",
  "中文段落没有任何拼写检查标记。",
  "",
].join("\n");
fs.writeFileSync(path.join(base, "spell.md"), md, "utf8");

const { ws, send, ev } = await connect();
await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(base)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(base)});
  localStorage.removeItem('xinfeimd-spellcheck');
  localStorage.setItem('xinfeimd-theme', 'light');
  return true;
})()`);
await send("Page.reload", { ignoreCache: true });
await sleep(1200);
for (let i = 0; i < 60; i += 1) {
  if (await ev(`Boolean(window.__TAURI_INTERNALS__?.invoke)`)) break;
  await sleep(300);
}
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
await sleep(700);
for (let i = 0; i < 40; i += 1) {
  if (await ev(`Boolean([...document.querySelectorAll('.quick-open-item')].find(n => n.textContent.includes('spell.md')))`)) break;
  await sleep(300);
}
await ev(`[...document.querySelectorAll('.quick-open-item')].find(n => n.textContent.includes('spell.md'))?.click()`);
await sleep(900);

const paragraphs = await ev(`(() => {
  const view = document.querySelector('.ProseMirror');
  const nodes = [...view.querySelectorAll('p')];
  const rect = (node) => { const r = node.getBoundingClientRect(); return { x: Math.floor(r.left), y: Math.floor(r.top), w: Math.ceil(r.width), h: Math.ceil(r.height) }; };
  return {
    spellcheck: view.getAttribute('spellcheck'),
    lang: view.getAttribute('lang'),
    state: view.dataset.spellcheck,
    errors: [...view.querySelectorAll('.spell-error')].map(n => n.textContent),
    english: rect(nodes.find(n => n.textContent.includes('sentance'))),
    chinese: rect(nodes.find(n => n.textContent.includes('中文段落'))),
  };
})()`);

/* 真实点击正文，让 WebView2 聚焦并触发拼写检查。 */
const clickPoint = { x: paragraphs.english.x + 20, y: paragraphs.english.y + 12 };
await send("Input.dispatchMouseEvent", { type: "mousePressed", x: clickPoint.x, y: clickPoint.y, button: "left", clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: clickPoint.x, y: clickPoint.y, button: "left", clickCount: 1 });
for (let i = 0; i < 60; i += 1) {
  if (await ev(`document.querySelectorAll('.ProseMirror .spell-error').length > 0`)) break;
  await sleep(400);
}
await sleep(600);
const decorated = await ev(`(() => ({
  errors: [...document.querySelectorAll('.ProseMirror .spell-error')].map(n => n.textContent),
  state: document.querySelector('.ProseMirror')?.dataset.spellcheck,
}))()`);

const capture = async (file) => {
  const shot = await send("Page.captureScreenshot", { format: "png" });
  const data = shot.result.data;
  fs.writeFileSync(file, Buffer.from(data, "base64"));
  return data;
};

async function redIn(data, region) {
  return ev(`(async () => {
    const res = await fetch('data:image/png;base64,${data}');
    const bmp = await createImageBitmap(await res.blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    const region = ${JSON.stringify(region)};
    const pixels = ctx.getImageData(region.x, region.y, Math.max(1, region.w), Math.max(1, region.h)).data;
    let red = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 180 && pixels[i + 1] < 80 && pixels[i + 2] < 80 && pixels[i + 3] > 0) red += 1;
    }
    return { red, width: bmp.width, height: bmp.height };
  })()`);
}

const dataOn = await capture(SHOT_ON);
const englishOn = await redIn(dataOn, paragraphs.english);
const chineseOn = await redIn(dataOn, paragraphs.chinese);

const records = [];
const rec = (id, ok, measured, threshold) => records.push({
  gate_id: "G-08", requirement_id: `CR96-${id}`, verdict: ok ? "pass" : "fail",
  measured: JSON.stringify(measured), threshold,
  environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
  evidence_files: [OUT, SHOT_ON, SHOT_OFF], human_signature: null,
});

rec("ENABLED-ATTR", paragraphs.spellcheck === "false" && paragraphs.lang === "en-US" && paragraphs.state === "offline", { ...paragraphs, decorated: decorated.errors }, "默认开启离线拼写检查；原生属性关闭避免双重标记");
rec("ENGLISH-MARK", decorated.errors.includes("sentance") && decorated.errors.includes("speling") && englishOn.red > 0, { errors: decorated.errors, red: englishOn.red, region: paragraphs.english }, "英文错误词出现波浪线且截图有红色像素");
rec("CJK-SKIP", chineseOn.red === 0 && !decorated.errors.some((word) => /[\u4e00-\u9fff]/.test(word)), { red: chineseOn.red, region: paragraphs.chinese }, "中文段落无拼写标记（红色像素 = 0）");

/* 偏好页关闭拼写检查：属性即时变 false，红色标记消失。 */
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-preferences" }))`);
await sleep(400);
await ev(`[...document.querySelectorAll('[role="tab"]')].find(n => n.textContent?.trim() === '编辑')?.click()`);
await sleep(300);
const prefState = await ev(`(() => {
  const sw = document.querySelector('[data-pref="spellcheck"]');
  return { present: Boolean(sw), on: sw?.getAttribute('aria-checked'), text: sw?.textContent?.trim() };
})()`);
rec("PREFS-SWITCH", prefState.present && prefState.text?.includes("拼写检查"), prefState, "编辑页有拼写检查开关");
await ev(`document.querySelector('[data-pref="spellcheck"]')?.click()`);
await sleep(400);
await ev(`document.querySelector('.prefs-close')?.click()`);
await sleep(2200);
const off = await ev(`(() => { const v = document.querySelector('.ProseMirror'); return { spellcheck: v.getAttribute('spellcheck'), state: v.dataset.spellcheck, storage: localStorage.getItem('xinfeimd-spellcheck'), errors: v.querySelectorAll('.spell-error').length }; })()`);
const dataOff = await capture(SHOT_OFF);
const englishOff = await redIn(dataOff, paragraphs.english);
rec("OFF", off.spellcheck === "false" && off.state === "off" && off.storage === "0" && off.errors === 0 && englishOff.red === 0, { off, englishRed: englishOff.red }, "关闭后装饰清零，英文标记消失");

const pass = records.filter((r) => r.verdict === "pass").length;
fs.writeFileSync(OUT, JSON.stringify({ requirement: "CR-96", verdict: pass === records.length ? "machine-pass" : "fail", pass, total: records.length, paragraphs, decorated, englishOn, chineseOn, englishOff, off, records, screenshots: [SHOT_ON, SHOT_OFF], human_signature: null }, null, 2) + "\n");
console.log(JSON.stringify({ pass, total: records.length, paragraphs, decorated, englishOn, chineseOn, englishOff, off }));
ws.close();
if (pass !== records.length) process.exitCode = 1;
