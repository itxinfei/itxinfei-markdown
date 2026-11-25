/*
 * S-04 外部并发写冲突演练（真实 Tauri 桌面窗口 CDP）
 *
 * 判据：三选一结果均正确，绝不静默覆盖。
 *   1) 磁盘被外部改 + 本地有未保存改动 → 保存必须「停下并弹三选一」，不写盘；
 *   2) 采用磁盘版本 → 编辑器换成磁盘内容，磁盘不变；
 *   3) 保留本地并覆盖 → 磁盘变成本地内容；
 *   4) 稍后决定 → 磁盘与编辑器都不动；
 *   5) 另存为入口存在（点击会弹系统对话框，无法自动化，验证到入口为止）；
 *   6) 只读文件保存失败 → 状态栏明确提示，文件字节不变（配合 S-03 的 E-03 口径）。
 *
 * 只写原始测量（C-18），不写 verdict。
 * 运行前提：`pnpm tauri dev`（CDP 9222）在跑，且为 CR-58 之后版本。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = path.join(process.cwd(), "docs", "benchmarks", "stability");
const DIR = path.join(os.tmpdir(), "xinfeimd-s04");
const TARGET = path.join(DIR, "conflict.md");
const RO = path.join(DIR, "readonly.md");
const results = [];

function ck(name, cond, detail = "") {
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
        const send = (method, params = {}) => new Promise((r) => { const i2 = ++id; pend.set(i2, (m) => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: i2, method, params })); });
        const ev = (exp) => send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }).then((r) => r?.result?.value);
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 连接失败");
}

fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(TARGET, "DISK-V0", "utf8");
fs.writeFileSync(RO, "RO-V0", "utf8");
spawnSync("attrib", ["+R", RO], { encoding: "utf8" });

let ctx = null;
try {
  ctx = await connect();
  const load = async (file) => {
    await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(DIR.replace(/\\/g, "/"))}}))`);
    await sleep(700);
    await ctx.ev(`[...document.querySelectorAll('.tree-row')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(file)}))?.click()`);
    await sleep(800);
    await ctx.ev(`document.querySelector('.ProseMirror')?.focus()`);
  };
  const emitSave = () => ctx.ev(`(async()=>{await window.__TAURI_INTERNALS__.invoke("plugin:event|emit",{event:"menu-command",payload:"file-save"});return "ok"})()`);
  const editorText = () => ctx.ev(`document.querySelector('.ProseMirror')?.innerText?.trim()`);
  const note = () => ctx.ev(`document.querySelector('.status-note')?.textContent?.trim()`);
  const dialogShown = () => ctx.ev(`!!document.querySelector('[data-conflict-dialog]')`);
  const disk = () => fs.readFileSync(TARGET, "utf8");

  /* ---- 1 + 2：冲突出现 → 采用磁盘版本 ---- */
  fs.writeFileSync(TARGET, "DISK-V0", "utf8");
  await load("conflict");
  await ctx.send("Input.insertText", { text: "-A" });
  await sleep(300);
  fs.writeFileSync(TARGET, "DISK-V1-EXTERNAL", "utf8");
  await sleep(150);
  await emitSave();
  await sleep(700);
  const shownA = await dialogShown();
  ck("外部变更时保存停下并弹三选一", shownA === true, `dialog=${shownA}`);
  const diskUntouchedA = disk() === "DISK-V1-EXTERNAL";
  ck("发现冲突时不静默写盘", diskUntouchedA === true, `disk=${disk()}`);
  const actions = await ctx.ev(`[...document.querySelectorAll('[data-conflict]')].map(b=>b.dataset.conflict)`);
  ck("三选一入口齐全（含另存为）",
    JSON.stringify(actions) === JSON.stringify(["use-disk", "save-as", "keep-local", "cancel"]), JSON.stringify(actions));

  await ctx.ev(`document.querySelector('[data-conflict="use-disk"]')?.click()`);
  await sleep(800);
  const afterDisk = await editorText();
  ck("采用磁盘版本：编辑器换成磁盘内容", afterDisk === "DISK-V1-EXTERNAL", JSON.stringify(afterDisk));
  ck("采用磁盘版本：磁盘未被改写", disk() === "DISK-V1-EXTERNAL", disk());

  /* ---- 3：保留本地并覆盖 ---- */
  fs.writeFileSync(TARGET, "DISK-V0", "utf8");
  await load("conflict");
  await ctx.send("Input.insertText", { text: "-B" });
  await sleep(300);
  fs.writeFileSync(TARGET, "DISK-V1-EXTERNAL", "utf8");
  await sleep(150);
  await emitSave();
  await sleep(700);
  await ctx.ev(`document.querySelector('[data-conflict="keep-local"]')?.click()`);
  await sleep(900);
  const diskB = disk().trimEnd();
  ck("保留本地并覆盖：磁盘变成本地内容", diskB === "DISK-V0-B", JSON.stringify(diskB));

  /* ---- 4：稍后决定（双方都不动） ---- */
  fs.writeFileSync(TARGET, "DISK-V0", "utf8");
  await load("conflict");
  await ctx.send("Input.insertText", { text: "-C" });
  await sleep(300);
  fs.writeFileSync(TARGET, "DISK-V1-EXTERNAL", "utf8");
  await sleep(150);
  await emitSave();
  await sleep(700);
  await ctx.ev(`document.querySelector('[data-conflict="cancel"]')?.click()`);
  await sleep(600);
  const editorC = await editorText();
  ck("稍后决定：磁盘与编辑器都不动",
    disk() === "DISK-V1-EXTERNAL" && editorC === "DISK-V0-C",
    `disk=${disk()} editor=${JSON.stringify(editorC)}`);
  ck("稍后决定：对话框关闭", (await dialogShown()) === false, "");

  /* ---- 6：只读文件保存失败要明确提示 ---- */
  await load("readonly");
  await ctx.send("Input.insertText", { text: "-RO" });
  await sleep(300);
  await emitSave();
  await sleep(900);
  const noteRo = await note();
  const roBytes = fs.readFileSync(RO, "utf8");
  ck("只读文件保存失败：状态栏明确提示", String(noteRo).includes("保存失败"), String(noteRo));
  ck("只读文件保存失败：文件字节不变", roBytes === "RO-V0", roBytes);
  spawnSync("attrib", ["-R", RO], { encoding: "utf8" });

  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "S-04-conflict.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(
  path.join(OUT_DIR, "S-04.raw.json"),
  JSON.stringify({ drill: "S-04", generated_at: new Date().toISOString(), platform: `${os.platform()} ${os.release()}`, results }, null, 2)
);

const failed = results.filter((r) => r.status === "FAIL").length;
console.log(`=== S-04 外部并发写 ${results.length - failed}/${results.length} ===`);
results.forEach((r) => console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`));
process.exit(failed > 0 ? 1 : 0);
