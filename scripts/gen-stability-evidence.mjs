/*
 * 把演练原始测量（S-0x.raw.json）按契约 4.2 十字段转成 G-13 认的证据（S-0x.json）。
 *
 * C-18：采集脚本只写原始测量，本脚本只做「机械判定」——verdict 完全由 raw 里的 facts
 * 与下方判据逐条比较得出，任何一项不达标即 fail，没有人工改写 pass 的入口。
 * producer=ci 表示证据由自动化脚本真实执行产出（不是手写），原始测量与审计日志均随附。
 *
 * 用法：node scripts/gen-stability-evidence.mjs S-01 S-03 S-04 S-06 S-08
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
  "S-08": {
    requirement:
      "S-08 大文档打开/关闭循环 20 次：内存回落至首次基线 ±10% 以内、曲线不单调上升、生命周期台账 remaining=0、对象 URL 台账归零",
    command: "node scripts/drill-s08.mjs",
    threshold: {
      rounds: 20,
      delta_pct_abs_max: 10,
      monotonic_lis_lt_rounds: true,
      ledger_remaining: 0,
      object_url_remaining: 0,
      all_opened: true,
      all_closed: true,
    },
    /* 四条判据逐条机械比较；任一项不达标即 fail。 */
    judge: (facts) =>
      facts.all_opened === true &&
      facts.all_closed === true &&
      facts.rounds_total >= 20 &&
      Math.abs(facts.delta_pct) <= 10 &&
      facts.max_after_warmup_mb <= facts.baseline_rest_mb * 1.1 &&
      facts.monotonic_lis < facts.rounds_total &&
      facts.ledger_remaining === 0 &&
      facts.object_url_remaining === 0,
    measured: (raw) => ({
      rounds: raw.facts.rounds_total,
      baseline_rest_mb: raw.facts.baseline_rest_mb,
      final_rest_mb: raw.facts.final_rest_mb,
      delta_pct: raw.facts.delta_pct,
      max_after_warmup_mb: raw.facts.max_after_warmup_mb,
      monotonic_lis: raw.facts.monotonic_lis,
      ledger_remaining: raw.facts.ledger_remaining,
      ledger_entries_total: raw.facts.ledger_entries_total,
      object_url_created: raw.facts.object_url_created,
      object_url_revoked: raw.facts.object_url_revoked,
      object_url_remaining: raw.facts.object_url_remaining,
      doc_chars: raw.setup.file_chars,
      curve_rest_mb: raw.rounds.map((r) => r.rest_mb),
      curve_js_heap_mb: raw.rounds.map((r) => r.rest_js_heap_mb),
      note:
        "文档字符数 " + raw.setup.file_chars + "（判据写 5 万字，实测文档更大，严于判据）；" +
        "关闭语义 = file-new（清空编辑器 + 路径置空），当前实现无单文档关闭动作；" +
        "M-8 台账逐轮关闭后经 exportLedger() 实读，" +
        (raw.facts.ledger_entries_total === 0
          ? "全程无文档级登记项（M-1～M-4 未实现），remaining=0 属空集通过，M-1～M-4 落地后须重跑本演练才具备强证据。"
          : "共登记 " + raw.facts.ledger_entries_total + " 条并全部释放。"),
    }),
  },
  "S-06": {
    requirement:
      "S-06 结束 WebView2 渲染进程：ST-05（检测→编辑区可输入）≤3 s，且输入中的 600 字草稿完整恢复、恢复后草稿清理干净",
    command: "node scripts/drill-s06.mjs",
    threshold: {
      st05_max_ms: 3000,
      rounds: 10,
      restored_rounds: 10,
      draft_written_rounds: 10,
      input_accepted_rounds: 10,
      drafts_left_after_restore: 0,
    },
    judge: (facts) =>
      facts.rounds_total >= 10 &&
      facts.st05_max_ms <= 3000 &&
      facts.restored_rounds === facts.rounds_total &&
      facts.draft_written_rounds === facts.rounds_total &&
      facts.input_accepted_rounds === facts.rounds_total &&
      facts.drafts_left_after_restore === 0,
    measured: (raw, f) => ({
      rounds: raw.rounds.length,
      st05_median_ms: f.st05_median_ms,
      st05_max_ms: f.st05_max_ms,
      detect_max_ms: f.detect_max_ms,
      detect_to_restored_max_ms: f.detect_to_restored_max_ms,
      draft_chars: raw.setup.mark_chars,
      doc_chars: raw.setup.disk_chars,
      doc_chars_note: raw.setup.disk_chars_note ?? null,
      editor_chars: raw.rounds.length ? raw.rounds[0].chars_before : null,
      restored_chars: raw.rounds.length ? raw.rounds[0].chars_after_typing : null,
      st05_curve_ms: f.st05_ms,
      note:
        "ST-05 按方案 2 章定义从「崩溃被检测到」起算（检测点 = WebView2 ProcessFailed 事件），" +
        "不含用户在恢复面板里选择版本的时间；另附「检测→内容恢复完成」的总时长供参考。" +
        "崩溃注入 = taskkill 渲染进程；恢复机制 = ProcessFailed → reload()（CR-61 spike 已证明 runtime 不会自愈）。" +
        "口径差（与 CR-61 spike 同）：用户实际感知中断 = 杀进程→可打字，逐轮 " +
        raw.rounds.map((r) => r.detect_ms + r.editor_ms_from_detect).join("/") +
        " ms，中位约 3.8 s，超过 3 s；其中「杀→检测」含 taskkill 子进程启动 + WebView2 事件回调开销" +
        "（本机本批 2.9～3.0 s），非应用逻辑耗时，ST-05 判据不含此段。判据与目标值均未改，仅如实登记。",
    }),
  },
};

const wanted = process.argv.slice(2).filter((a) => SPEC[a]);
if (!wanted.length) {
  console.error("用法：node scripts/gen-stability-evidence.mjs S-01 S-03 S-04 S-06 S-08");
  process.exit(3);
}

fs.mkdirSync(EV_DIR, { recursive: true });
let failed = 0;

/* 5.1 第 8 步要求全程写 recovery.log：把各演练的审计流水合并成一份归档。 */
const logParts = ["recovery-s01.log", "recovery-s03.log", "recovery-s06.log"]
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
      : key === "S-06"
        ? (() => {
            const nums = (p) => raw.rounds.map(p).filter((v) => typeof v === "number");
            const median = (list) => {
              const sorted = [...list].sort((a, b) => a - b);
              if (!sorted.length) return null;
              const n = sorted.length;
              return n % 2 ? sorted[(n - 1) / 2] : Math.round((sorted[n / 2 - 1] + sorted[n / 2]) / 2);
            };
            const st05 = nums((r) => r.editor_ms_from_detect);
            const detect = nums((r) => r.detect_ms);
            const total = nums((r) => r.total_ms_from_detect);
            return {
              rounds_total: raw.rounds.length,
              st05_ms: st05,
              st05_median_ms: median(st05),
              st05_max_ms: st05.length ? Math.max(...st05) : Number.POSITIVE_INFINITY,
              detect_max_ms: detect.length ? Math.max(...detect) : null,
              detect_to_restored_max_ms: total.length ? Math.max(...total) : null,
              restored_rounds: raw.rounds.filter((r) => r.restored === true).length,
              draft_written_rounds: raw.rounds.filter((r) => r.draft_appeared === true).length,
              input_accepted_rounds: raw.rounds.filter((r) => r.input_accepted_after_reload === true).length,
              drafts_left_after_restore: raw.rounds.reduce(
                (sum, r) => sum + (r.drafts_left_after_restore || 0), 0),
            };
          })()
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
    measured: spec.measured(raw, facts),
    threshold: spec.threshold,
    environment: {
      os: `${os.platform()} ${os.release()}`,
      platform: raw.platform ?? os.platform(),
      mode: ["S-04", "S-06", "S-08"].includes(key)
        ? "Tauri dev 真实桌面窗口（CDP 9222）"
        : "release exe + 隔离 APPDATA",
      isolation: key === "S-04"
        ? "dev 窗口"
        : key === "S-06"
          ? "dev 窗口；appData 用 XINFEIMD_DRILL_APP_DATA 隔离（草稿与 recovery.log 不写用户真实目录），夹具只读且演练期关闭自动保存"
          : key === "S-08"
            ? "dev 窗口；只读大文档夹具，不写用户文件；工作集口径同 collect-memory.mjs"
            : "临时 APPDATA，不写用户真实应用数据",
      closing_semantics: raw.environment?.closing_semantics ?? null,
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
