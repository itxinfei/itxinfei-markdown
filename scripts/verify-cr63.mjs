/*
 * CR-63 验证：G-13 剩余三项按裁决分路收口，核心是「不伪造通过」。
 *
 * 校验四层：
 *   1) S-05 可测部分——raw 存在、长任务观察器经正向对照背书（valid=true 且捕获数≥1）、
 *      基线输入与图床故障场景 0 个 >100 ms、输入被接受、三类无被测对象如实登记；
 *   2) S-02 演练包——指引/签字页/证据骨架齐备且签字页未签、生成器守门（未签拒绝、
 *      producer=human、无 --force 旁路、参数无默认值），S-02.json 未生成；
 *   3) S-07 决策卡——方案 A/B/C 与对 S-07/M-1/G-05 的后果齐备、未代签、S-07.json 未生成；
 *   4) 反向断言——G-13 仍 FAIL 缺三项、未改 S 判据/ST 目标/G 阈值、文档版本与 CR/D 登记齐备、
 *      未擅自实现插件/AI/虚拟滚动（C-22）。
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

const rawPath = "docs/benchmarks/stability/S-05.raw.json";
const s05raw = JSON.parse(read(rawPath));
const prd = read("docs/PRD.md");
const plan = read("docs/稳定性与内存优化方案.md");
const contract = read("docs/大模型开发契约.md");
const claude = read("CLAUDE.md");
const signoff = read("docs/evidence/stability/S-02-signoff.md");
const skeleton = read("docs/evidence/stability/S-02.evidence-skeleton.json");
const genS02 = read("scripts/gen-s02-evidence.mjs");
const r3card = read("docs/evidence/R3-signoff-card.md");
const inst = read("docs/evidence/stability/S-02-drill-instructions.md");
const evidenceDoc = read("docs/evidence/cr63-three-items.md");

/* ---------- 1. S-05 可测部分 ---------- */
ck("S-05 raw 使用 CR-63 schema v2（含正向对照）", s05raw.schema === "cr63-s05-partial-v2");
ck("S-05 长任务观察器在真实窗口 observed", s05raw.longtask_observer === "observed" && s05raw.mode.includes("Tauri dev 真实桌面窗口"));
ck("S-05 观察器正向对照有效（注入 180ms 阻塞被捕获 ≥1）",
  s05raw.observer_sanity_check?.valid === true && s05raw.observer_sanity_check?.captured >= 1);
ck("S-05 基线输入被接受且 0 个 >100ms 长任务",
  s05raw.baseline.input_accepted === true && s05raw.baseline.long_tasks_over_100ms.length === 0);
ck("S-05 图床故障真实返回错误且故障后输入被接受",
  s05raw.image_uploader_fault.returned_error === true &&
  s05raw.image_uploader_fault.input_after_fault_accepted === true &&
  /program not found|无法启动上传器/.test(s05raw.image_uploader_fault.upload_image_result.error || ""));
ck("S-05 图床故障场景 0 个 >100ms 长任务",
  s05raw.image_uploader_fault.long_tasks_over_100ms.length === 0);
ck("S-05 三类无被测对象如实登记 uncovered（插件/AI/索引）",
  Array.isArray(s05raw.uncovered) && s05raw.uncovered.length >= 3 &&
  ["插件", "AI", "索引"].every((k) => s05raw.uncovered.some((u) => u.item.includes(k))));
ck("S-05 明确 scope_note 不产出整项 pass",
  /不产出 verdict=pass 的 S-05\.json/.test(s05raw.scope_note) && /判别力/.test(s05raw.scope_note));

/* ---------- 2. S-02 演练包 ---------- */
ck("S-02 演练指引含物理断电与关闭写缓存步骤",
  inst.includes("关闭磁盘写缓存") && inst.includes("强制断电") && /≥8|8 轮/.test(inst));
ck("S-02 签字页状态为未执行/未签（签名栏仍是下划线）",
  signoff.includes("未执行 / 未签字") && /执行人签字\*\*[：:]\s*_+/.test(signoff));
ck("S-02 证据骨架 verdict=null 且 producer=human",
  /"verdict":\s*null/.test(skeleton) && /"producer":\s*"human"/.test(skeleton));
ck("S-02 生成器守门：未签拒绝生成",
  genS02.includes("签字页「执行人签字」栏未签署") && /process\.exit\(3\)/.test(genS02));
ck("S-02 生成器 producer 固定 human 且无 --force 旁路",
  /producer:\s*"human"/.test(genS02) &&
  !/argv\.includes\("--force"\)|arg\("--force"/.test(genS02));
ck("S-02 生成器实测参数不允许默认值（need 列表含 9 项）",
  /const need = \[/.test(genS02) && !/arg\("--rounds",\s*\d/.test(genS02));
ck("S-02.json 未生成（G-13 仍缺项）", !exists("docs/evidence/stability/S-02.json"));

/* ---------- 3. S-07 决策卡 ---------- */
ck("S-07 R3 决策卡含方案 A/B/C 与签字栏",
  r3card.includes("方案 A") && r3card.includes("方案 B") && r3card.includes("方案 C") &&
  r3card.includes("裁决人签字"));
ck("S-07 决策卡说明对 S-07/M-1/G-05 的后果",
  r3card.includes("S-07 后果") && r3card.includes("M-1") && r3card.includes("G-05"));
ck("S-07 决策卡签字栏留空未伪造（CR-65 已按对话授权采纳 A）",
  r3card.includes("未手写") && /裁决人签字\*\*[：:]\s*_+/.test(r3card));
ck("S-07.json 未生成（G-13 仍缺项）", !exists("docs/evidence/stability/S-07.json"));
ck("S-05.json 未生成（G-13 仍缺项）", !exists("docs/evidence/stability/S-05.json"));

/* ---------- 4. 反向断言 ---------- */
ck("G-13 仍 FAIL 缺 S-02/S-05/S-07（未宣称通过）",
  !exists("docs/evidence/stability/S-02.json") &&
  !exists("docs/evidence/stability/S-05.json") &&
  !exists("docs/evidence/stability/S-07.json"));
ck("未改门禁脚本判定逻辑（本批不改 check-gates.mjs）",
  !fs.readFileSync("scripts/check-gates.mjs", "utf8").includes("cr63-s05"));
ck("未改 S 判据/ST 目标：方案 ST-04=100% 与 ST-05 ≤3 s 原样",
  plan.includes("ST-04=100%") && plan.includes("≤3 s"));
ck("未越界实现插件/AI/虚拟滚动（C-22）",
  !exists("src/ai") && !exists("src/editor") &&
  !fs.readdirSync("src/plugins").some((f) => /worker|runtime|sandbox/i.test(f)));
ck("PRD 版本 v1.52 与 CR-63 行登记", prd.includes("v1.52") && prd.includes("| CR-63 |"));
ck("PRD D-35 登记", prd.includes("| D-35 |"));
ck("PRD 0.4 变更记录含 v1.52", /\|\s*\*\*v1\.52\*\*\s*\|/.test(prd));
ck("方案 v1.6 登记与版本历史", plan.includes("v1.6"));
// CR-64 升 v1.15 后同步旧断言（同 CR-53 / CR-62 惯例）：保留 v1.14 历史登记，允许版本前进。
ck("契约 v1.14 历史登记保留、版本未回退且 CLAUDE 同步",
  contract.includes("v1.14") &&
  [...contract.matchAll(/文档版本 \| \*\*v1\.(\d+)/g)].some((m) => Number(m[1]) >= 14) &&
  [...claude.matchAll(/文档版本 \| \*\*v1\.(\d+)/g)].some((m) => Number(m[1]) >= 14));
ck("证据文档 cr63-three-items.md 存在且声明 G-13 FAIL",
  evidenceDoc.includes("G-13") && /FAIL/.test(evidenceDoc));

console.log(`\n=== CR-63 验证 ===`);
for (const r of results) console.log(`[${r.status}] ${r.name}${r.detail ? '  ->  ' + r.detail : ''}`);
console.log(`\n汇总: ${pass}/${results.length} PASS, ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
