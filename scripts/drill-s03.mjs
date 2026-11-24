/*
 * S-03 异常场景演练（方案 5.4：只读目录、文件被删、编码混杂、导出依赖缺失）
 *
 * 判据：明确提示、不崩溃、不改文件。
 *   - 只读目录 / 只读目标：保存必须失败且原文件字节不变，退出码正常（不崩溃），
 *     自检后无残留 tmp / journal；
 *   - 文件被删：再次保存应重建完整文件（不丢用户内容）；
 *   - 编码混杂（GBK 字节）：read_text_file 必须报错而不是静默改写，文件字节不变；
 *   - 导出依赖缺失：pandoc_available 返回 false（导出菜单禁用由 CR-53 覆盖）。
 *
 * 只写原始测量（C-18），不写 verdict。
 * 运行前提：`cargo build --release` 已产出 exe。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const ROOT = process.cwd();
/* 默认 release exe；可用 XINFEIMD_DRILL_EXE 指定 debug 版。 */
const EXE = process.env.XINFEIMD_DRILL_EXE
  ? path.resolve(process.env.XINFEIMD_DRILL_EXE)
  : path.join(ROOT, "src-tauri", "target", "release", "xinfeimd.exe");
const OUT_DIR = path.join(ROOT, "docs", "benchmarks", "stability");
const DRILL = path.join(os.tmpdir(), "xinfeimd-s03");
const APP_DATA = path.join(DRILL, "appdata");
const JOURNAL = path.join(APP_DATA, "journal");
const LOG = path.join(APP_DATA, "recovery.log");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* PATH 里的 reset 会被 PortableGit 抢走，icacls 一律走系统绝对路径。 */
const ICACLS = "C:\\Windows\\System32\\icacls.exe";

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

function runExe(env) {
  return new Promise((resolve) => {
    const child = spawn(EXE, [], {
      env: { ...process.env, XINFEIMD_DRILL_APP_DATA: APP_DATA, ...env },
      stdio: "ignore",
      windowsHide: true,
    });
    const timer = setTimeout(() => {
      try { child.kill("SIGKILL"); } catch { /* ignore */ }
    }, 30000);
    child.on("exit", (code, signal) => resolve({ code, signal }));
    child.on("error", (err) => resolve({ code: null, signal: null, error: String(err) }));
  });
}

function logLines() {
  if (!fs.existsSync(LOG)) return [];
  return fs.readFileSync(LOG, "utf8").trim().split("\n").filter(Boolean);
}

function residue(dir) {
  const tmp = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.startsWith(".") && n.endsWith(".tmp")) : [];
  const journal = fs.existsSync(JOURNAL) ? fs.readdirSync(JOURNAL).filter((n) => n.endsWith(".json")) : [];
  return { tmp, journal };
}

const cases = [];

if (!fs.existsSync(EXE)) {
  console.error(`缺少 release 可执行文件：${EXE}`);
  process.exit(3);
}

async function recoverOnly() {
  await runExe({ XINFEIMD_DRILL_RECOVER_ONLY: "1" });
  await sleep(100);
}

/* ---------- 1. 只读目录 ---------- */
{
  /* 上轮若崩在撤权之前，目录仍带 deny，先重置再删。 */
  if (fs.existsSync(DRILL)) spawnSync(ICACLS, [DRILL, "/reset", "/T", "/C"], { encoding: "utf8" });
  rmrf(DRILL);
  const dir = path.join(DRILL, "readonly");
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(JOURNAL, { recursive: true });
  const target = path.join(dir, "ro.md");
  fs.writeFileSync(target, "RO-V0", "utf8");
  const user = process.env.USERNAME || "";
  const deny = spawnSync(ICACLS, [dir, "/deny", `${user}:(W)`], { encoding: "utf8" });
  const denyOk = deny.status === 0;

  const run = await runExe({
    XINFEIMD_DRILL_SAVE: target,
    XINFEIMD_DRILL_CONTENT: "RO-V1",
    XINFEIMD_DRILL_EXIT: "1",
  });
  await sleep(150);
  /* 先撤 deny 再读：deny (W) 会连带阻塞 Node 的读取，撤权后才能核对字节未变。 */
  spawnSync(ICACLS, [dir, "/remove:d", user], { encoding: "utf8" });
  const bytesAfter = fs.readFileSync(target, "utf8");
  const logHit = logLines().some((l) => l.includes("drill save err"));
  const crashed = run.code === null || (run.code !== 0 && run.code !== 3);
  const res = residue(dir);

  cases.push({
    case: "只读目录",
    setup_ok: denyOk,
    exit: run.code,
    crashed,
    log_error: logHit,
    bytes_unchanged: bytesAfter === "RO-V0",
    residue: res,
  });
}

/* ---------- 2. 只读目标文件 ---------- */
{
  const dir = path.join(DRILL, "rotarget");
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, "rotarget.md");
  fs.writeFileSync(target, "ROT-V0", "utf8");
  spawnSync("attrib", ["+R", target], { encoding: "utf8" });

  const run = await runExe({
    XINFEIMD_DRILL_SAVE: target,
    XINFEIMD_DRILL_CONTENT: "ROT-V1",
    XINFEIMD_DRILL_EXIT: "1",
  });
  await sleep(150);
  const bytesAfter = fs.readFileSync(target, "utf8");
  const logHit = logLines().slice(-6).some((l) => l.includes("drill save err"));
  await recoverOnly();
  const res = residue(dir);
  spawnSync("attrib", ["-R", target], { encoding: "utf8" });

  cases.push({
    case: "只读目标文件",
    exit: run.code,
    crashed: run.code === null,
    log_error: logHit,
    bytes_unchanged: bytesAfter === "ROT-V0",
    residue: res,
  });
}

/* ---------- 3. 文件被删后再次保存（应重建完整内容） ---------- */
{
  const dir = path.join(DRILL, "deleted");
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, "gone.md");
  fs.writeFileSync(target, "GONE-V0", "utf8");
  fs.rmSync(target);

  const run = await runExe({
    XINFEIMD_DRILL_SAVE: target,
    XINFEIMD_DRILL_CONTENT: "GONE-V1",
    XINFEIMD_DRILL_EXIT: "1",
  });
  await sleep(150);
  const recreated = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
  const res = residue(dir);

  cases.push({
    case: "文件被删后保存",
    exit: run.code,
    crashed: run.code === null,
    recreated_complete: recreated === "GONE-V1",
    residue: res,
  });
}

/* ---------- 4. 编码混杂（GBK 字节） ---------- */
{
  const dir = path.join(DRILL, "encoding");
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, "gbk.md");
  /* 「中文」的 GBK 编码：D6 D0 CE C4；UTF-8 无法解析 */
  const gbk = Buffer.from([0xd6, 0xd0, 0xce, 0xc4]);
  fs.writeFileSync(target, gbk);
  const before = fs.readFileSync(target);

  await runExe({ XINFEIMD_DRILL_READ: target, XINFEIMD_DRILL_EXIT: "1" });
  await sleep(150);
  const after = fs.readFileSync(target);
  const logHit = logLines().slice(-4).some((l) => l.includes("drill read err"));

  cases.push({
    case: "编码混杂（GBK）",
    log_error: logHit,
    bytes_unchanged: before.equals(after),
  });
}

/* ---------- 5. 导出依赖缺失 ---------- */
{
  const hasPandoc = spawnSync("pandoc", ["--version"], { encoding: "utf8" }).status === 0;
  cases.push({
    case: "导出依赖缺失",
    pandoc_present: hasPandoc,
    note: hasPandoc ? "本机装有 Pandoc，缺失场景由 CR-53 mock-pandoc 已验证" : "Pandoc 缺失，菜单项应禁用",
  });
}

if (fs.existsSync(LOG)) fs.copyFileSync(LOG, path.join(OUT_DIR, "recovery-s03.log"));

fs.mkdirSync(OUT_DIR, { recursive: true });
const facts = {
  readonly_dir_holds_file: cases[0]?.bytes_unchanged === true && cases[0]?.log_error === true,
  readonly_target_holds_file: cases[1]?.bytes_unchanged === true && cases[1]?.log_error === true,
  deleted_recreated: cases[2]?.recreated_complete === true,
  encoding_rejected: cases[3]?.log_error === true && cases[3]?.bytes_unchanged === true,
  no_crash: cases.every((c) => c.crashed !== true),
  residue_after_recover: cases.reduce(
    (n, c) => n + ((c.residue?.tmp.length || 0) + (c.residue?.journal.length || 0)),
    0
  ),
};
fs.writeFileSync(
  path.join(OUT_DIR, "S-03.raw.json"),
  JSON.stringify({ drill: "S-03", generated_at: new Date().toISOString(), platform: `${os.platform()} ${os.release()}`, facts, cases }, null, 2)
);

console.log("=== S-03 异常场景 ===");
cases.forEach((c) => console.log(JSON.stringify(c)));
console.log("facts:", JSON.stringify(facts, null, 1));
process.exit(facts.no_crash && facts.residue_after_recover === 0 ? 0 : 1);
