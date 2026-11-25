/*
 * CR-61 S-06 恢复时延 spike 验证
 * 口径：spike 只产出测量与结论，不实现 S-06、不改任何目标值。本脚本校验：
 *   1) 三个原始测量文件存在且自身一致（10/10 恢复、10/10 真实按键、A 0 恢复）
 *   2) 证据文档里的数字与原始 JSON **复算一致**（防手改证据）
 *   3) spike 代码只在 debug 构建里（lib.rs cfg 门 + 生产包 0 处入口）
 *   4) 修掉的两个缺陷仍在（watchdog 首心跳才武装、boot 判定不看 boots 计数）
 *   5) 没有顺手把 S-06 记成 pass、没有新增/放宽任何数值
 */
import fs from "node:fs";
import path from "node:path";

const results = [];
let pass = 0;
let fail = 0;
const read = (p) => fs.readFileSync(p, "utf8");
const exists = (p) => fs.existsSync(p);

function ck(name, cond, detail = "") {
  if (cond) pass += 1; else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
}

const prd = read("docs/PRD.md");
const plan = read("docs/稳定性与内存优化方案.md");
const evidence = read("docs/evidence/cr61-s06-spike.md");
const spikeRs = read("src-tauri/src/spike.rs");
const libRs = read("src-tauri/src/lib.rs");
const mainTs = read("src/main.ts");
const drill = read("scripts/drill-s06-spike.mjs");

const B = JSON.parse(read("docs/benchmarks/stability/S-06-spike-b.json"));
const A = JSON.parse(read("docs/benchmarks/stability/S-06-spike-a.json"));
const F = JSON.parse(read("docs/benchmarks/stability/S-06-spike-force.json"));

const med = (arr) => {
  const s = arr.filter((v) => typeof v === "number").sort((x, y) => x - y);
  if (!s.length) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};
const col = (rows, k) => rows.map((r) => r[k]);

/* ---- 1. 原始测量自洽 ---- */
ck("B 路径 10 轮", B.rounds.length === 10);
ck("B 路径 10/10 恢复", B.rounds.every((r) => r.recovered === true));
ck("B 路径 10/10 真实按键被接受", B.rounds.every((r) => r.input_ok === true));
ck(
  "B 路径每轮都命中 watchdog（即 runtime 没有自己抢先恢复）",
  B.rounds.every((r) => typeof r.watchdog_fire_at === "number" && r.watchdog_fire_at > r.t_kill)
);
ck("B 路径冷启动未误触发（fire 全部晚于 t_kill）", B.rounds.every((r) => r.watchdog_fire_at - r.t_kill > 500));
ck("A 路径 0 恢复", A.rounds.length === 1 && A.rounds[0].recovered === false && A.rounds[0].boot_at === null);
ck("A 路径崩溃后 Rust 壳仍存活", A.rounds[0].rust_shell_alive === true);
ck("force 对照 3/3 可输入", F.rounds.length === 3 && F.rounds.every((r) => r.input_ok === true));
ck(
  "崩溃态 reload 比重建健康页更慢（差值 > 500 ms）",
  med(col(F.rounds, "command_to_boot_ms")) + 500 < med(col(B.rounds, "reload_to_boot_ms")),
  `force ${med(col(F.rounds, "command_to_boot_ms"))}ms vs crashed ${med(col(B.rounds, "reload_to_boot_ms"))}ms`
);

/* ---- 2. 判据与复算 ---- */
const medDetect = med(col(B.rounds, "detect_ms"));
const medReloadBoot = med(col(B.rounds, "reload_to_boot_ms"));
const medSt05 = med(col(B.rounds, "detect_to_input_ms"));
const maxSt05 = Math.max(...col(B.rounds, "detect_to_input_ms"));
const medOutage = med(col(B.rounds, "outage_ms"));

ck("ST-05 中位数 ≤ 3000 ms（按定义达标）", medSt05 <= 3000, `${medSt05} ms`);
ck("ST-05 最大值 ≤ 3000 ms（不是靠中位数掩盖长尾）", maxSt05 <= 3000, `${maxSt05} ms`);
ck(
  "感知中断中位数如实超过 3 s（未掩盖口径差）",
  medOutage > 3000,
  `${medOutage} ms`
);
for (const [label, val] of [
  ["检测中位", medDetect],
  ["reload→boot 中位", medReloadBoot],
  ["ST-05 中位", medSt05],
  ["ST-05 最大", maxSt05],
  ["感知中断中位", medOutage],
]) {
  ck(`证据文档写入 ${label} ${val} ms 且与原始 JSON 复算一致`, evidence.includes(String(val)));
}
ck(
  "证据文档写明 ST-05 定义与感知中断的口径差",
  evidence.includes("从崩溃被检测到") && evidence.includes("口径差")
);
ck(
  "证据文档写明草稿未实现、恢复后正文非原文",
  evidence.includes("188") && evidence.includes("250 682") && evidence.includes("草稿内容完整")
);
ck(
  "证据文档写明 release 未复测（不拿 dev 数字代替发布结论）",
  evidence.includes("未实测") && evidence.includes("release")
);

/* ---- 3. 只进 debug 构建 ---- */
ck("lib.rs 以 #[cfg(debug_assertions)] 声明 spike 模块", /#\[cfg\(debug_assertions\)\]\s*\nmod spike;/.test(libRs));
ck(
  "lib.rs 中 5 个 spike 命令全部 cfg 门控",
  (libRs.match(/#\[cfg\(debug_assertions\)\]\s*\n\s*spike::spike_/g) || []).length === 5
);
ck("守护线程启动也 cfg 门控", /#\[cfg\(debug_assertions\)\]\s*\n\s*spike::start_watchdog/.test(libRs));
ck("前端探针以 import.meta.env.DEV 门控", mainTs.includes("import.meta.env.DEV"));
const distFiles = exists("dist/assets") ? fs.readdirSync("dist/assets").filter((f) => f.endsWith(".js")) : [];
ck("dist 存在（先跑 pnpm build）", distFiles.length > 0, `${distFiles.length} 个 js`);
const distJs = distFiles.map((f) => read(path.join("dist/assets", f))).join("\n");
ck(
  "生产包内无任何 spike 入口",
  !/spike_heartbeat|spike_boot|spike_log|spike_force_reload|spike_pause_heartbeat/.test(distJs)
);
ck("spike.rs 不设环境变量时零执行（log 先查 env）", /var_os\("XINFEIMD_SPIKE_LOG"\)/.test(spikeRs));

/* ---- 4. 两个缺陷的修复仍在 ---- */
ck(
  "watchdog 未武装时跳过（LAST_HB=0 语义）",
  spikeRs.includes("if last == 0 {") && spikeRs.includes("AtomicU64::new(0)")
);
ck(
  "watchdog 不在启动时预置最后心跳（否则冷启动自 reload）",
  !/log\("watchdog_start"[\s\S]{0,80}LAST_HB\.store/.test(spikeRs)
);
ck("证明脚本的 boot 判定不看 boots 计数", !/boots=\(\\d\+\)[\s\S]{0,120}> beforeBoots/.test(drill));
ck("证据文档记录了两个缺陷", evidence.includes("武装时机") && evidence.includes("boots"));

/* ---- 5. 没顺手记 pass / 没改数值 ---- */
/* CR-62 已实现 S-06，但不能把 spike 本身记成实现：核验 CR-61 卡仍在、
   且卡内标注「只做 spike / 不含实现」，S-06 证据由后续 CR 产出。 */
ck("spike 不等于实现（CR-61 卡仍在且标注只做 spike，S-06 证据由 CR-62 产出）",
  /\|\s*CR-61\s*\|[^\n]*spike/.test(prd) &&
    exists("docs/evidence/stability/S-06.json") && prd.includes("CR-62"));
ck("方案里 ST-05 目标值仍为 3 s", /ST-05[\s\S]{0,200}≤3 s `\[目标\]`/.test(plan));
ck(
  "PRD 明确「不改判据、不改目标值」",
  prd.includes("不改判据") && prd.includes("不改 `[目标]`")
);
ck(
  "PRD 未把 S-06 记成通过",
  !/S-06[^|]{0,40}(PASS|通过)`?\s*\|/.test(prd.split("\n").filter((l) => l.startsWith("| CR-61 ")).join(""))
);
ck("PRD 版本历史保留 v1.50 行且 CR-61 卡已登记（文首已升至 CR-62）",
  prd.includes("| **v1.50** |") && prd.includes("| CR-61 |") && prd.includes("| 文档版本 | **v1.51（CR-62"));
ck("方案版本历史保留 v1.4 行（文首已升至 CR-62 / v1.5）",
  /\|\s*\*\*v1\.4\*\*\s*\|\s*\*\*2026-11-24\*\*\s*\|\s*\*\*CR-61/.test(plan) && plan.includes("| 文档版本 | **v1.5**（2026-11-25 CR-62"));
ck("方案 5.4 写入实现约束四条", plan.includes("收到第一次心跳后") && plan.includes("不得调到 ≤1 s"));
ck("原始日志随证据入库（.gitignore 放行）", read(".gitignore").includes("S-06-spike*.log"));

fs.mkdirSync("docs/benchmarks/ui-contrast", { recursive: true });
fs.writeFileSync(
  path.join("docs/benchmarks/ui-contrast", "ui-cr61-verification.json"),
  JSON.stringify(
    { cr: "CR-61", total: pass + fail, pass, fail, measurements: { medDetect, medReloadBoot, medSt05, maxSt05, medOutage }, results, generated_at: new Date().toISOString() },
    null,
    2
  )
);
console.log(`\n=== CR-61 S-06 时延 spike 验证 ${pass}/${pass + fail} PASS ===`);
results.forEach((r) => console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`));
process.exit(fail > 0 ? 1 : 0);
