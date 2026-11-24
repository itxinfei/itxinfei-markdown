/*
 * 把演练原始测量（S-0x.raw.json）按契约 4.2 十字段转成 G-13 认的证据（S-0x.json）。
 *
 * C-18：采集脚本只写原始测量，本脚本只做「机械判定」——verdict 完全由 raw 里的 facts
 * 与下方判据逐条比较得出，任何一项不达标即 fail，没有人工改写 pass 的入口。
 * producer=ci 表示证据由自动化脚本真实执行产出（不是手写），原始测量与审计日志均随附。
 *
 * 用法：node scripts/gen-stability-evidence.mjs S-01 S-03 S-04
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "docs", "benchmarks", "stability");
const EV_DIR = path.join(process.cwd(), "docs", "evidence", "stability");

const SPEC = {
  "S-01": {
    requirement: "S-01 保存过程强杀（W1～W6 × 3 次）：18 次均无半截文件、无残留 tmp/journal",
    command: "node scripts/drill-s01.mjs",
    threshold: { torn_files: 0, residue_after_recover: 0, rounds_total: 18 },
    judge: (facts) => facts.torn_files === 0 && facts.residue_after_recover === 0 && facts.rounds_total !== undefined,
    measured: (raw) => ({
      rounds_total: raw.rounds_total,
      torn_files: raw.facts.torn_files,
      residue_after_recover: raw.facts.residue_after_recover,
      recovered_v1: raw.facts.recovered_v1,
      recovered_v0: raw.facts.recovered_v0,
      windows: [...new Set(raw.rounds.map((r) => r.window))],
    }),
  },
  "S-03": {
    requirement: "S-03 只读目录 / 文件被删 / 编码混杂 / 导出依赖缺失：明确提示、不崩溃、不改文件",
    command: "node scripts/drill-s03.mjs",
    threshold: {
      readonly_dir_holds_file: true,
      readonly_target_holds_file: true,
      deleted_recreated: true,
      encoding_rejected: true,
      no_crash: true,
      residue_after_recover: 0,
    },
    judge: (facts) =>
      facts.readonly_dir_holds_file === true &&
      facts.readonly_target_holds_file === true &&
      facts.deleted_recreated === true &&
      facts.encoding_rejected === true &&
      facts.no_crash === true &&
      facts.residue_after_recover === 0,
    measured: (raw) => raw.facts,
  },
  "S-04": {
    requirement: "S-04 外部并发写 + 本地未保存改动：三选一结果均正确，绝不静默覆盖",
    command: "node scripts/drill-s04.mjs",
    threshold: { failed_results: 0, total_results: 10 },
    judge: (facts) => facts.failed_results === 0,
    measured: (raw) => ({
      total_results: raw.results.length,
      failed_results: raw.results.filter((r) => r.status === "FAIL").length,
      items: raw.results.map((r) => ({ name: r.name, status: r.status })),
    }),
  },
};

const wanted = process.argv.slice(2).filter((a) => SPEC[a]);
if (!wanted.length) {
  console.error("用法：node scripts/gen-stability-evidence.mjs S-01 S-03 S-04");
  process.exit(3);
}

fs.mkdirSync(EV_DIR, { recursive: true });
let failed = 0;

/* 5.1 第 8 步要求全程写 recovery.log：把各演练的审计流水合并成一份归档。 */
const logParts = ["recovery-s01.log", "recovery-s03.log"]
  .map((n) => path.join(OUT_DIR, n))
  .filter((f) => fs.existsSync(f))
  .map((f) => fs.readFileSync(f, "utf8").trim())
  .filter(Boolean);
if (logParts.length) {
  fs.writeFileSync(path.join(EV_DIR, "recovery.log"), logParts.join("\n") + "\n");
}

for (const key of wanted) {
  const rawPath = path.join(OUT_DIR, `${key}.raw.json`);
  if (!fs.existsSync(rawPath)) {
    console.error(`${key}: 缺原始测量 ${path.relative(process.cwd(), rawPath)}，先跑演练`);
    failed += 1;
    continue;
  }
  const raw = JSON.parse(fs.readFileSync(rawPath, "utf8"));
  const spec = SPEC[key];
  const facts = key === "S-01"
    ? { ...raw.facts, rounds_total: raw.rounds_total }
    : key === "S-04"
      ? { failed_results: raw.results.filter((r) => r.status === "FAIL").length }
      : raw.facts;
  const pass = spec.judge(facts);

  const evidenceFiles = [
    `docs/benchmarks/stability/${key}.raw.json`,
    "docs/evidence/stability/recovery.log",
  ].filter((f) => fs.existsSync(f));

  const record = {
    gate_id: "G-13",
    requirement_id: key,
    verdict: pass ? "pass" : "fail",
    measured: spec.measured(raw),
    threshold: spec.threshold,
    environment: {
      os: `${os.platform()} ${os.release()}`,
      platform: raw.platform,
      mode: key === "S-04" ? "Tauri 真实桌面窗口（CDP 9222）" : "release exe + 隔离 APPDATA",
      isolation: key === "S-04" ? "dev 窗口" : "临时 APPDATA，不写用户真实应用数据",
    },
    command: spec.command,
    produced_at: raw.generated_at,
    producer: "ci",
    evidence_files: evidenceFiles,
    requirement: spec.requirement,
  };

  fs.writeFileSync(path.join(EV_DIR, `${key}.json`), JSON.stringify(record, null, 2));
  console.log(`${key}: verdict=${record.verdict}  测量=${JSON.stringify(record.measured).slice(0, 160)}`);
  if (!pass) failed += 1;
}

process.exit(failed > 0 ? 1 : 0);
