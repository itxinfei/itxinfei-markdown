/*
 * CR-65 验证：R3 按人类对话授权采纳推荐方案 A（停问留痕 + 方案落地 + 反向断言）。
 *
 * 1) 授权留痕——决策卡与 S0-05 均记录对话授权来源、勾选 A、签字栏留空未伪造；
 * 2) 方案落地——V1.0 无虚拟滚动、M-1 阶段 2、S-07 记 N/A、gate-state R3 描述更新；
 * 3) 文档登记——PRD v1.54/CR-65/D-37/0.4、方案 v1.7、契约 v1.16、CLAUDE 同步；
 * 4) 反向——未改门禁判据/阈值、未改 approved/exit、未产出任何 S pass 证据、
 *    G-05/G-13/G-12 状态未动、M-1 编号保留、旧断言同步。
 */
import fs from "node:fs";

const results = [];
let pass = 0;
let fail = 0;
const read = (p) => fs.readFileSync(p, "utf8");
const exists = (p) => fs.existsSync(p);
function ck(name, cond, detail = "") {
  if (cond) { pass += 1; results.push({ name, status: "PASS", detail }); }
  else { fail += 1; results.push({ name, status: "FAIL", detail }); }
}

const r3card = read("docs/evidence/R3-signoff-card.md");
const s005 = read("docs/evidence/S0-05-risk-conclusions.md");
const prd = read("docs/PRD.md");
const plan = read("docs/稳定性与内存优化方案.md");
const contract = read("docs/大模型开发契约.md");
const claude = read("CLAUDE.md");
const stateRaw = read("docs/.gate-state.json");
const state = JSON.parse(stateRaw);
const gates = read("scripts/check-gates.mjs");
const evidenceDoc = read("docs/evidence/cr65-r3-signoff.md");
const verify64 = read("scripts/verify-cr64.mjs");

// ---- 1. 授权留痕 ----
ck("决策卡含授权留痕表（方式/原话/日期/停问证据/推荐依据/未伪造声明）",
  ["授权方式", "授权原话", "授权日期", "停问证据", "推荐依据", "未伪造声明"]
    .every((k) => r3card.includes(k)));
ck("决策卡授权来源为对话、非手写、未代签",
  r3card.includes("人类对话明确授权") && r3card.includes("非手写签字") && r3card.includes("未代签"));
ck("决策卡勾选方案 A 且签字栏留空注明未手写",
  r3card.includes("[x] 方案 A") && r3card.includes("未手写"));
ck("决策卡保留 A/B/C 三方案与裁决人签字栏（verify-cr63 断言不破）",
  r3card.includes("方案 A") && r3card.includes("方案 B") && r3card.includes("方案 C") && r3card.includes("裁决人签字"));
ck("S0-05 结论勾选方案 A 并注明对话授权",
  s005.includes("[x] **方案 A") && s005.includes("对话明确授权") && s005.includes("未手写"));
ck("S0-05 标题由待确认改为已按方案 A 结论", s005.includes("已按方案 A 结论"));

// ---- 2. 方案落地 ----
ck("S0-05/8.1 双处推荐标记被引用为授权依据",
  r3card.includes("默认降级") && r3card.includes("推荐"));
ck("PRD 11 章 R3 状态改为已结论方案 A",
  prd.includes("已结论：方案 A（CR-65") && prd.includes("R3 在 V1.0 不成立"));
ck("PRD 阶段 1 范围移除 M-1 并标 CR-65 延后",
  /M-2、M-5、M-6、M-8（\*\*M-1 按 CR-65 方案 A 延至阶段 2/.test(prd));
ck("PRD 12 章 M-1 阶段表标阶段 2 且 S-07 记 N/A",
  /\| M-1 \| 虚拟滚动 \| 6\.2 \| \*\*阶段 2（CR-65 方案 A 延后）\*\*/.test(prd) &&
  prd.includes("N/A（V1.0 不实现，阶段 2 落地时补验）"));
ck("方案 S-07 记 N/A 且不出 pass 证据",
  /S-07 \|.*\*\*N\/A（CR-65）\*\*/.test(plan) &&
  /不产出 `S-07\.json`、不写 verdict=pass/.test(plan));
ck("方案 8.1 方案 A 标已按方案 A 采纳（V1.0 不实现）",
  plan.includes("已按方案 A 采纳（V1.0 不实现）") && plan.includes("阶段 2（CR-65 延后）"));
ck("方案 9 章 M-1 阶段改阶段 2、编号与规格保留",
  /\| M-1 \| `src\/editor\/virtualViewport\.ts` \|/.test(plan) &&
  /阶段 2（CR-65 方案 A 延后；编号与规格保留）/.test(plan));
ck("gate-state R3 blocker 描述更新且仍保留在 blockers",
  state.stage0.blockers.some((b) => b.includes("R3 已按方案 A 形成书面结论")));

// ---- 3. 文档登记 ----
ck("PRD v1.54 + CR-65 + D-37 + 0.4 登记齐备",
  prd.includes("v1.54") && prd.includes("| CR-65 |") && prd.includes("| D-37 |") &&
  /\|\s*\*\*v1\.54\*\*\s*\|/.test(prd));
ck("方案 v1.7 与变更记录", plan.includes("v1.7") && /\|\s*\*\*v1\.7\*\*\s*\|/.test(plan));
ck("契约 v1.16 与 CLAUDE 同步", contract.includes("v1.16") && claude.includes("v1.16"));
ck("证据文档声明 G-05/G-13/G-12 状态与未伪造",
  evidenceDoc.includes("G-05 仍 BLOCK") && evidenceDoc.includes("G-13 仍 FAIL") &&
  evidenceDoc.includes("G-12 仍 BLOCK") && evidenceDoc.includes("未伪造"));

// ---- 4. 反向断言 ----
ck("未改 check-gates 判据（无 cr65 门禁分支）",
  !gates.includes("cr65") && !gates.includes("r3-signoff"));
ck("gate-state approved/exit 未放行（stage0 仍人类审批）",
  state.stage0.exit !== "approved" && !state.stage0.approver && !state.stage0.approved_at);
ck("未产出 S-02/S-05/S-07 pass 证据",
  !exists("docs/evidence/stability/S-02.json") &&
  !exists("docs/evidence/stability/S-05.json") &&
  !exists("docs/evidence/stability/S-07.json"));
ck("verify-cr64 旧断言已同步为授权留痕校验（保留判别力）",
  verify64.includes("R3 决策卡授权留痕真实") && verify64.includes("人类对话明确授权"));
ck("未改任何 [目标] 数值与 ST/FD/S 编号（方案判据章节原样）",
  plan.includes("## 2. 稳定性目标") && plan.includes("## 4. 数据不丢") &&
  (plan.match(/^\| FD-\d{2} \|/gm) || []).length === 8 &&
  (plan.match(/^\| S-\d{2} \|/gm) || []).length === 8);

console.log("\n=== CR-65 验证 ===");
for (const r of results) console.log(`[${r.status}] ${r.name}${r.detail ? "  ->  " + r.detail : ""}`);
console.log(`\n汇总: ${pass}/${results.length} PASS, ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
