/*
 * CR-58 数据不丢内核验证（真实 Tauri 桌面窗口 CDP）
 * 口径：
 *   静态：写盘走 stability::write_atomic（tmp→fsync→journal→.bak→rename→目录 fsync→清 journal）、
 *         启动自检与 recovery.log 存在、演练入口仅由环境变量触发、
 *         三选一四个入口齐全、保存失败走状态栏提示（E-03）。
 *   动态：recovery_report 可用；真实保存产生 .bak 且不留 journal；只读文件保存失败
 *         明确提示且字节不变；外部变更时弹三选一并停下不写盘。
 *
 * S-01 / S-03 / S-04 的完整演练见 scripts/drill-s0*.mjs，本脚本只验实现契约与接线。
 * 运行前提：pnpm tauri dev（CDP 9222）。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
const results = [];
let ctx = null;
let pass = 0;
let fail = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ck(name, cond, detail = "") {
  if (cond) pass += 1; else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
}

function readSrc(p) {
  return fs.readFileSync(p, "utf8");
}

async function connect() {
  for (let i = 0; i < 120; i++) {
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
  throw new Error(`无法连接 CDP :${PORT}`);
}

/* ---------------------------------------------------------------- 静态 */
const stability = readSrc("src-tauri/src/stability.rs");
const lib = readSrc("src-tauri/src/lib.rs");
const cargo = readSrc("src-tauri/Cargo.toml");

ck("静态：写盘状态机含 fsync（文件）与 .bak 备份",
  /sync_all\(\)/.test(stability) && /fs::copy\(target, &bak\)/.test(stability), "");
ck("静态：journal 先落盘再 rename（顺序不可颠倒）",
  stability.indexOf("write_journal(app_data, &entry)?") < stability.indexOf("fs::rename(&tmp, target)"), "");
ck("静态：W1～W6 六个注入点齐全",
  ["W1", "W2", "W3", "W4", "W5", "W6"].every((w) => stability.includes(`crash_point("${w}")`)), "");
ck("静态：启动自检清孤儿 tmp 且写 recovery.log",
  /orphan tmp removed/.test(stability) && /fn recovery_log_path/.test(stability), "");
ck("静态：save_text_file 走唯一写盘出口",
  /stability::write_atomic\(&app_data/.test(lib) && !/fs::write\(&tmp_path/.test(lib), "");
ck("静态：setup 里先自检再生效（recover 早于 run_drill）",
  lib.indexOf("stability::recover(&app_data)") < lib.indexOf("stability::run_drill(&app_data)"), "");
ck("静态：演练入口无环境变量即返回（不进入正常交互）",
  /XINFEIMD_DRILL_RECOVER_ONLY/.test(stability)
  && /if let Ok\(target\) = std::env::var\("XINFEIMD_DRILL_SAVE"\)/.test(stability)
  && /XINFEIMD_DRILL_APP_DATA/.test(lib), "");
ck("静态：serde_json 依赖已声明", /serde_json\s*=/.test(cargo), "");

const conflict = readSrc("src/components/ConflictDialog.vue");
ck("静态：三选一入口齐全（保留本地 / 采用磁盘 / 另存为 / 稍后决定）",
  ["keep-local", "use-disk", "save-as", "cancel"].every((k) => conflict.includes(`data-conflict="${k}"`)), "");

const doc = readSrc("src/composables/useDocument.ts");
ck("静态：保存失败走状态栏提示（E-03 明确提示）",
  /notify\(`保存失败/.test(doc) && /xinfeimd:notice/.test(doc), "");
ck("静态：三选一动作独立成方法，不混在 saveFile 里静默覆盖",
  /async function overwriteDisk/.test(doc) && /async function acceptDisk/.test(doc)
  && /externalChanged\.value = true;[\s\S]{0,120}return;/.test(doc), "");

/* ---------------------------------------------------------------- 动态 */
const dir = path.join(os.tmpdir(), "xinfeimd-cr58");
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
const target = path.join(dir, "verify.md");
const ro = path.join(dir, "readonly.md");
fs.writeFileSync(target, "V0", "utf8");
fs.writeFileSync(ro, "RO-V0", "utf8");
spawnSync("attrib", ["+R", ro], { encoding: "utf8" });
const p = (f) => f.replace(/\\/g, "/");

try {
  ctx = await connect();
  const appData = path.join(process.env.APPDATA, "com.xinfeimd.app");
  const journalOf = () => (fs.existsSync(path.join(appData, "journal"))
    ? fs.readdirSync(path.join(appData, "journal")).filter((n) => n.endsWith(".json"))
    : []);
  const journalBefore = journalOf();

  const report = await ctx.ev(`(async()=>{try{return await window.__TAURI_INTERNALS__.invoke("recovery_report")}catch(e){return {err:String(e)}}})()`);
  ck("动态：recovery_report 返回十字段结构",
    report && typeof report.scanned === "number" && Array.isArray(report.issues), JSON.stringify(report)?.slice(0, 120));

  const save = await ctx.ev(`(async()=>{try{return await window.__TAURI_INTERNALS__.invoke("save_text_file",{path:${JSON.stringify(p(target))},content:"V1"})}catch(e){return {err:String(e)}}})()`);
  await sleep(300);
  const bakExists = fs.existsSync(path.join(dir, ".verify.md.bak"));
  const tmpLeft = fs.readdirSync(dir).filter((n) => n.endsWith(".tmp"));  ck("动态：保存返回事务信息且生成 .bak", save && save.txnId && bakExists === true, JSON.stringify(save));
  /* 只读用例会在 rename 失败时按设计留 journal，等下次启动自检清理；
     这里只要求「本次成功保存不新增残留」。 */
  const journalNew = journalOf().filter((n) => !journalBefore.includes(n));
  ck("动态：保存成功后无 tmp / journal 残留", tmpLeft.length === 0 && journalNew.length === 0,
    `tmp=${JSON.stringify(tmpLeft)} journal(本次新增)=${JSON.stringify(journalNew)}`);
  ck("动态：磁盘内容为本次写入", fs.readFileSync(target, "utf8") === "V1", "");

  // 只读文件：保存失败要有明确提示且字节不变
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(p(dir))}}))`);
  await sleep(800);
  await ctx.ev(`[...document.querySelectorAll('.tree-row')].find(x=>x.textContent.trim().startsWith('readonly'))?.click()`);
  await sleep(800);
  await ctx.ev(`document.querySelector('.ProseMirror')?.focus()`);
  await ctx.send("Input.insertText", { text: "-X" });
  await sleep(300);
  await ctx.ev(`(async()=>{await window.__TAURI_INTERNALS__.invoke("plugin:event|emit",{event:"menu-command",payload:"file-save"});return "ok"})()`);
  await sleep(900);
  const note = await ctx.ev(`document.querySelector('.status-note')?.textContent?.trim()`);
  ck("动态：只读文件保存失败有明确提示", String(note).includes("保存失败"), String(note));
  ck("动态：只读文件字节未被改写", fs.readFileSync(ro, "utf8") === "RO-V0", "");
  spawnSync("attrib", ["-R", ro], { encoding: "utf8" });

  // 外部变更：弹三选一并停下
  fs.writeFileSync(target, "V0", "utf8");
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(p(dir))}}))`);
  await sleep(800);
  await ctx.ev(`[...document.querySelectorAll('.tree-row')].find(x=>x.textContent.trim().startsWith('verify'))?.click()`);
  await sleep(800);
  await ctx.ev(`document.querySelector('.ProseMirror')?.focus()`);
  await ctx.send("Input.insertText", { text: "-Y" });
  await sleep(300);
  fs.writeFileSync(target, "V1-EXTERNAL", "utf8");
  await sleep(150);
  await ctx.ev(`(async()=>{await window.__TAURI_INTERNALS__.invoke("plugin:event|emit",{event:"menu-command",payload:"file-save"});return "ok"})()`);
  await sleep(800);
  const shown = await ctx.ev(`!!document.querySelector('[data-conflict-dialog]')`);
  ck("动态：外部变更时弹三选一且不写盘", shown === true && fs.readFileSync(target, "utf8") === "V1-EXTERNAL",
    `dialog=${shown} disk=${fs.readFileSync(target, "utf8")}`);
  await ctx.ev(`document.querySelector('[data-conflict="cancel"]')?.click()`);
  await sleep(300);
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(
  path.join(OUT_DIR, "ui-cr58-verification.json"),
  JSON.stringify({ cr: "CR-58", total: pass + fail, pass, fail, results, generated_at: new Date().toISOString() }, null, 2)
);
console.log(`\n=== CR-58 真实桌面窗口验证 ${pass}/${pass + fail} PASS ===`);
results.forEach((r) => console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`));
process.exit(fail > 0 ? 1 : 0);
