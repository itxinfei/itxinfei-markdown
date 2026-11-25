/*
 * S-01 保存过程强杀演练（方案 4.3 W1～W6 × 3 次 = 18 轮）
 *
 * 判据（S-01 通过条件）：18 次均无半截文件、无残留 tmp / journal。
 *   - 半截文件：target 内容不等于 V0 也不等于 V1 即判半截
 *   - 残留：崩溃后启动一次自检（XINFEIMD_DRILL_RECOVER_ONLY），之后 target 目录无 .*.tmp、
 *           journal 目录无 *.json
 *
 * 环境隔离：子进程用临时 APPDATA，不写用户真实应用数据目录。
 * 只写原始测量（C-18）：本脚本不写 verdict，判定由 assess() 输出 facts 后交 G-13/人审。
 *
 * 运行前提：`npm run build` 已产出 dist，且 `cargo build --release` 已产出 exe。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
/* 默认用 release exe；`XINFEIMD_DRILL_EXE` 可指定 debug 版（注入验证的是状态机与平台 IO，
   与优化级别无关）。证据里记录实际使用的 exe。 */
const EXE = process.env.XINFEIMD_DRILL_EXE
  ? path.resolve(process.env.XINFEIMD_DRILL_EXE)
  : path.join(ROOT, "src-tauri", "target", "release", "xinfeimd.exe");
const OUT_DIR = path.join(ROOT, "docs", "benchmarks", "stability");
const DRILL = path.join(os.tmpdir(), "xinfeimd-s01");
const DOC_DIR = path.join(DRILL, "docs");
const APP_DATA = path.join(DRILL, "appdata");
const JOURNAL = path.join(APP_DATA, "journal");
const LOG = path.join(APP_DATA, "recovery.log");
const TARGET = path.join(DOC_DIR, "s01-target.md");

const V0 = "ORIGINAL-" + "a".repeat(1200) + "-END0";
const V1 = "UPDATED-" + "b".repeat(1600) + "-END1";

const WINDOWS = ["W1", "W2", "W3", "W4", "W5", "W6"];
const REPEAT = 3;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function rmrf(p) {
  fs.rmSync(p, { recursive: true, force: true });
}

function reset() {
  rmrf(DRILL);
  fs.mkdirSync(DOC_DIR, { recursive: true });
  fs.mkdirSync(JOURNAL, { recursive: true });
  fs.writeFileSync(TARGET, V0, "utf8");
}

function listTmp() {
  if (!fs.existsSync(DOC_DIR)) return [];
  return fs.readdirSync(DOC_DIR).filter((n) => n.startsWith(".") && n.endsWith(".tmp"));
}

function listJournal() {
  if (!fs.existsSync(JOURNAL)) return [];
  return fs.readdirSync(JOURNAL).filter((n) => n.endsWith(".json"));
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
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: null, signal: null, error: String(err) });
    });
  });
}

function readTarget() {
  try { return fs.readFileSync(TARGET, "utf8"); } catch { return null; }
}

const rounds = [];

if (!fs.existsSync(EXE)) {
  console.error(`缺少 release 可执行文件：${EXE}\n先跑：cargo build --release --manifest-path src-tauri/Cargo.toml`);
  process.exit(3);
}

for (const win of WINDOWS) {
  for (let i = 1; i <= REPEAT; i += 1) {
    reset();
    const before = { content: readTarget(), tmp: listTmp(), journal: listJournal() };
    const run1 = await runExe({
      XINFEIMD_CRASH_AT: win,
      XINFEIMD_DRILL_SAVE: TARGET,
      XINFEIMD_DRILL_CONTENT: V1,
      XINFEIMD_DRILL_EXIT: "1",
    });
    await sleep(120);

    const crashed = readTarget();
    const tornAfterCrash = crashed !== V0 && crashed !== V1;
    const tmpAfterCrash = listTmp();
    const journalAfterCrash = listJournal();

    const run2 = await runExe({ XINFEIMD_DRILL_RECOVER_ONLY: "1" });
    await sleep(120);

    const recovered = readTarget();
    const tornAfterRecover = recovered !== V0 && recovered !== V1;
    const tmpAfterRecover = listTmp();
    const journalAfterRecover = listJournal();

    rounds.push({
      window: win,
      attempt: i,
      before: { bytes: before.content?.length ?? 0, tmp: before.tmp.length, journal: before.journal.length },
      crashRun: { exit: run1.code, signal: run1.signal },
      afterCrash: {
        bytes: crashed?.length ?? 0,
        version: crashed === V0 ? "V0" : crashed === V1 ? "V1" : "TORN",
        tmp: tmpAfterCrash,
        journal: journalAfterCrash,
      },
      recoverRun: { exit: run2.code, signal: run2.signal },
      afterRecover: {
        bytes: recovered?.length ?? 0,
        version: recovered === V0 ? "V0" : recovered === V1 ? "V1" : "TORN",
        tmp: tmpAfterRecover,
        journal: journalAfterRecover,
      },
      torn: tornAfterCrash || tornAfterRecover,
      residueAfterRecover: tmpAfterRecover.length + journalAfterRecover.length,
    });
  }
}

/* 只输出原始事实与控制台汇总，不写 verdict（C-18）。 */
const tornCount = rounds.filter((r) => r.torn).length;
const residueCount = rounds.filter((r) => r.residueAfterRecover > 0).length;
const forwardCount = rounds.filter((r) => r.afterRecover.version === "V1").length;
const rollbackCount = rounds.filter((r) => r.afterRecover.version === "V0").length;

fs.mkdirSync(OUT_DIR, { recursive: true });
const raw = {
  drill: "S-01",
  generated_at: new Date().toISOString(),
  platform: `${os.platform()} ${os.release()}`,
  exe: path.relative(ROOT, EXE).replace(/\\/g, "/"),
  versions: { v0_bytes: V0.length, v1_bytes: V1.length },
  rounds_total: rounds.length,
  facts: {
    torn_files: tornCount,
    residue_after_recover: residueCount,
    recovered_v1: forwardCount,
    recovered_v0: rollbackCount,
  },
  rounds,
};
fs.writeFileSync(path.join(OUT_DIR, "S-01.raw.json"), JSON.stringify(raw, null, 2));

/* recovery.log 是第 8 步要求的审计流水，一并归档（含自检判定与动作）。 */
if (fs.existsSync(LOG)) {
  fs.copyFileSync(LOG, path.join(OUT_DIR, "recovery-s01.log"));
}

console.log(`=== S-01 强杀演练 ${rounds.length} 轮 ===`);
for (const r of rounds) {
  console.log(
    `${r.window}#${r.attempt} 崩溃后=${r.afterCrash.version}(tmp ${r.afterCrash.tmp.length}/journal ${r.afterCrash.journal.length})` +
    ` → 自检后=${r.afterRecover.version}(tmp ${r.afterRecover.tmp.length}/journal ${r.afterRecover.journal.length})`
  );
}
console.log(`半截文件 ${tornCount} 次；自检后残留 ${residueCount} 次；恢复为 V1 ${forwardCount} / V0 ${rollbackCount}`);
console.log(`原始测量：docs/benchmarks/stability/S-01.raw.json；审计：docs/benchmarks/stability/recovery.log`);
process.exit(tornCount === 0 && residueCount === 0 ? 0 : 1);
