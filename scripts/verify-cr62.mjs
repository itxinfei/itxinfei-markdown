/*
 * CR-62 S-06 实现验证：渲染进程崩溃守卫 + 草稿区 + 恢复面板。
 *
 * 校验四层：
 *   1) 实现契约——ProcessFailed 只认两类致命 kind、卡顿不重载、50ms 延后；
 *      草稿复用原子写盘、7 天 TTL、docId 白名单、四候选面板、偏好开关默认开；
 *   2) 证据复算——S-06.json 的每个数字从 raw 独立算一遍（防手改），
 *      字节/字符口径已标，端到端中断超 3 s 的事实如实登记；
 *   3) 门禁承认——G-13 缺项已去掉 S-06，但仍不宣称 G-13 通过；
 *   4) 反向断言——没有改判据/目标值、没有把 S-02/S-05/S-07 记成有证据、
 *      没有在 release 构建里留调试入口。
 */
import fs from "node:fs";
import path from "node:path";

const results = [];
let pass = 0;
let fail = 0;
const read = (p) => fs.readFileSync(p, "utf8");
const exists = (p) => fs.existsSync(p);
function ck(name, cond, detail = "") {
  if (cond) pass += 1;
  else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
}

const lib = read("src-tauri/src/lib.rs");
const crash = read("src-tauri/src/crashguard.rs");
const drafts = read("src-tauri/src/drafts.rs");
const stability = read("src-tauri/src/stability.rs");
const useDraft = read("src/composables/useDraft.ts");
const prefs = read("src/components/PreferencesModal.vue");
const app = read("src/App.vue");
const panel = read("src/components/RecoveryPanel.vue");
const gen = read("scripts/gen-stability-evidence.mjs");
const drill = read("scripts/drill-s06.mjs");
const cargo = read("src-tauri/Cargo.toml");
const ignore = read(".gitignore");
const prd = read("docs/PRD.md");
const plan = read("docs/稳定性与内存优化方案.md");

const raw = JSON.parse(read("docs/benchmarks/stability/S-06.raw.json"));
const ev = JSON.parse(read("docs/evidence/stability/S-06.json"));

const med = (arr) => {
  const s = arr.filter((v) => typeof v === "number").sort((x, y) => x - y);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

/* ---------- 1. 实现契约 ---------- */
ck("crashguard 只认 RENDER_PROCESS_EXITED 与 FRAME 两类致命 kind",
  crash.includes("COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED") &&
  crash.includes("COREWEBVIEW2_PROCESS_FAILED_KIND_FRAME_RENDER_PROCESS_EXITED"));
ck("卡顿类只记日志不重载（fatal 才 spawn reload）",
  /if\s*!\s*fatal\s*\{\s*return Ok\(\(\)\);\s*\}/.test(crash));
ck("reload 经独立线程延后（避免 COM 回调重入）",
  /std::thread::spawn/.test(crash) && /sleep\(Duration::from_millis\(50\)\)/.test(crash));
ck("崩溃守卫经 with_webview 注册原生 ProcessFailed（非心跳轮询）",
  crash.includes("with_webview") && crash.includes("add_ProcessFailed") && crash.includes("ProcessFailedEventHandler"));
ck("lib.rs 在 setup 里安装守卫，且草稿过期清理先于安装",
  lib.indexOf("drafts::sweep") < lib.indexOf("crashguard::install") &&
  lib.includes("crashguard::install(app.handle().clone()"));
ck("草稿写盘复用 4.2 原子状态机（唯一写盘出口）",
  drafts.includes("stability::write_atomic_quiet") && !/fs::write\s*\(/.test(drafts));
ck("草稿保留期 7 天（D-34 第 5 条）",
  /TTL_MS:\s*u64\s*=\s*7\s*\*\s*24\s*\*\s*60\s*\*\s*60\s*\*\s*1000/.test(drafts));
ck("sweep 同时清理 .draft 过期件与 .bak/.tmp 残留",
  drafts.includes('name.ends_with(".draft")') && drafts.includes('name.ends_with(".bak")') && drafts.includes('name.ends_with(".tmp")'));
ck("docId 白名单只收 16 位十六进制（挡路径穿越）",
  /len\(\)\s*==\s*16/.test(drafts) && /is_ascii_hexdigit/.test(drafts));
ck("存全文 + 元数据（哈希/mtime/字数/savedAt），不存差异",
  ["disk_mtime", "disk_hash", "saved_at", "pub text: String", "pub chars: usize"].every((k) => drafts.includes(k)));
ck("草稿只在有路径且 dirty 时写（无路径新文档不写）",
  useDraft.includes("if (!path || !isDirty()) return;"));
ck("触发口径沿用 30 s / 500 字，未新增数值",
  /DRAFT_INTERVAL_MS\s*=\s*30_000/.test(useDraft) && /DRAFT_CHARS\s*=\s*500/.test(useDraft));
ck("切文档/失焦/退出三类补写点齐备",
  app.includes("onWindowBlur") && app.includes("onBeforeUnload") && /draftKeeper\.flush\(\)/.test(app));
ck("偏好开关默认开启，键为 xinfeimd-crash-draft",
  useDraft.includes('DRAFT_ENABLED_KEY = "xinfeimd-crash-draft"') &&
  useDraft.includes('!== "0"') && prefs.includes('data-pref="crash-draft"'));
ck("恢复面板四候选：恢复草稿 / 用磁盘版本 / 丢弃草稿 / 稍后决定",
  ["restore", "disk", "discard", "later"].every((k) => panel.includes(`data-recovery="${k}"`)));
ck("恢复面板声明只放回编辑器、不自动写盘",
  panel.includes("不会自动写盘") && panel.includes("<strong>"));
ck("四个 Rust 命令已注册进 invoke_handler",
  ["save_draft", "list_drafts", "read_draft", "discard_draft"].every((k) => lib.includes(k)));
ck("appData 唯一取法支持隔离覆盖（演练不写用户真实目录）",
  lib.includes("XINFEIMD_DRILL_APP_DATA") && lib.includes("app_data_dir"));
ck("webview2-com 依赖版本与 wry 依赖树一致（不重复编译）",
  /webview2-com\s*=\s*"0\.39"/.test(cargo));
ck("逐事件日志归档已放行入库", ignore.includes("recovery-s06.log"));
ck("drill 结束时把隔离 appData 的 recovery.log 复制入库",
  drill.includes("recovery-s06.log") && drill.includes("copyFileSync"));

/* ---------- 2. 证据复算（数字来自 raw，独立算一遍） ---------- */
ck("raw 10 轮、证据 10 轮一致", raw.rounds.length === 10 && ev.measured.rounds === 10);
const st05 = raw.rounds.map((r) => r.editor_ms_from_detect);
const st05max = Math.max(...st05);
ck("ST-05 最大值复算一致", ev.measured.st05_max_ms === st05max, `复算 ${st05max}ms`);
ck("ST-05 中位数复算一致", ev.measured.st05_median_ms === med(st05), `复算 ${med(st05)}ms`);
ck("ST-05 全部 ≤ 3000ms（判据）", st05max <= ev.threshold.st05_max_ms);
ck("10/10 恢复、10/10 草稿落盘、10/10 重载后真实按键被接受",
  raw.rounds.every((r) => r.restored && r.draft_appeared && r.input_accepted_after_reload));
ck("10/10 恢复后草稿清理干净", raw.rounds.every((r) => r.drafts_left_after_restore === 0));
ck("600 字标记真实写入且恢复后正文含标记（+600 字符）",
  raw.rounds.every((r) => r.mark_chars === 600 && r.chars_after_typing - r.chars_before === 600));
ck("每轮都命中 ProcessFailed 且随后发起 reload（非 runtime 自愈）",
  raw.rounds.every((r) => r.detect_at && r.reload_at && r.reload_at >= r.detect_at && r.reload_at - r.detect_at < 200));
ck("detect→reload 极短（事件回调即时），证明检测不是轮询",
  Math.max(...raw.rounds.map((r) => r.reload_at - r.detect_at)) < 200);
ck("字节/字符口径已区分（磁盘 md 字符数 ≠ 编辑器纯文本）",
  raw.setup.disk_chars !== raw.rounds[0].chars_before &&
  typeof raw.setup.disk_chars_note === "string" &&
  ev.measured.editor_chars === raw.rounds[0].chars_before &&
  ev.measured.restored_chars === raw.rounds[0].chars_after_typing);
const e2e = raw.rounds.map((r) => r.detect_ms + r.editor_ms_from_detect);
ck("端到端中断（杀进程→可打字）如实登记且中位数 > 3 s",
  ev.measured.note.includes("杀进程→可打字") && med(e2e) > 3000, `端到端中位 ${med(e2e)}ms`);
ck("证据 produced_at 来自真实生成时间、producer=ci",
  Boolean(ev.produced_at) && ev.produced_at === raw.generated_at && ev.producer === "ci");
ck("verdict=pass 且判据全部非空",
  ev.verdict === "pass" && Object.values(ev.threshold).every((v) => v !== null && v !== undefined));
ck("原始测量与合并日志都列进证据文件",
  ev.evidence_files.includes("docs/benchmarks/stability/S-06.raw.json") &&
  ev.evidence_files.includes("docs/evidence/stability/recovery.log"));
ck("recovery.log 合并了 S-06 的逐事件流水",
  exists("docs/evidence/stability/recovery.log") &&
  read("docs/evidence/stability/recovery.log").includes("webview process failed"));
ck("本机本批 A 路径结论仍成立（生成脚本不引用自动重载）",
  gen.includes("CR-61 spike 已证明 runtime 不会自愈") && !gen.includes("runtime 自动重载通过"));

/* ---------- 3. 文档登记 ---------- */
/* CR-63：版本前进到 v1.52 后，v1.51 降为历史行。断言改查「v1.51（CR-62」仍在文中登记，
   保留「CR-62 已归档」的判别力，但不因版本前进误报（同 CR-53 同步旧断言的惯例）。 */
ck("PRD 含 CR-62 / v1.51 登记（允许后续版本前进）", prd.includes("v1.51（CR-62"));
ck("PRD 变更卡 CR-62 已登记", /\|\s*CR-62\s*\|/.test(prd));
ck("PRD 版本历史含 v1.51", prd.includes("| **v1.51** |"));
ck("方案文首版本行已登记 CR-62", plan.includes("CR-62"));
ck("方案版本历史含 v1.5", /\|\s*\*\*v1\.5\*\*\s*\|/.test(plan));
ck("证据文档 cr62-s06-implementation.md 存在", exists("docs/evidence/cr62-s06-implementation.md"));

/* ---------- 4. 反向断言（不虚报） ---------- */
ck("G-13 仍 FAIL（S-02/S-05/S-07 未宣称通过）",
  !exists("docs/evidence/stability/S-02.json") &&
  !exists("docs/evidence/stability/S-05.json") &&
  !exists("docs/evidence/stability/S-07.json"));
ck("未改 ST-05 目标值 3000ms", ev.threshold.st05_max_ms === 3000 && plan.includes("≤3 s"));
ck("未新增放宽性判据（判据仍是 5 项硬指标）",
  Object.keys(ev.threshold).length === 6);
ck("生产构建无 debug-only 探针入口（spike 未泄漏）",
  !fs.existsSync("dist") || !fs.readdirSync("dist/assets").some((f) =>
    f.endsWith(".js") && /spike_heartbeat|__xinfeiLifecycle/.test(read(path.join("dist/assets", f)))));
ck("S-06 证据不宣称 G-13 通过",
  !ev.requirement.includes("G-13 通过") && prd.includes("G-13 仍 FAIL"));

fs.mkdirSync("docs/benchmarks/ui-contrast", { recursive: true });
fs.writeFileSync(
  path.join("docs/benchmarks/ui-contrast", "ui-cr62-verification.json"),
  JSON.stringify(
    {
      cr: "CR-62",
      total: pass + fail,
      pass,
      fail,
      measurements: {
        st05_median_ms: med(st05),
        st05_max_ms: st05max,
        e2e_median_ms: med(e2e),
        e2e_max_ms: Math.max(...e2e),
        detect_max_ms: Math.max(...raw.rounds.map((r) => r.detect_ms)),
      },
      results,
      generated_at: new Date().toISOString(),
    },
    null,
    2
  )
);
console.log(`\n=== CR-62 S-06 实现验证 ${pass}/${pass + fail} PASS ===`);
results.forEach((r) => console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`));
process.exit(fail > 0 ? 1 : 0);
