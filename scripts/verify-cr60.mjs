/*
 * CR-60 S-06 裁决验证（纯静态，无代码改动）
 * 口径：裁决只登记文档，不实现功能——本脚本校验「口径写对了、旧误记改掉了、
 *       没有顺手新增/放宽任何数值、S-06 也没有被顺手记成 pass」。
 */
import fs from "node:fs";
import path from "node:path";

const results = [];
let pass = 0;
let fail = 0;
const read = (p) => fs.readFileSync(p, "utf8");

function ck(name, cond, detail = "") {
  if (cond) pass += 1; else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
}

const prd = read("docs/PRD.md");
const plan = read("docs/稳定性与内存优化方案.md");

/* ---- 1. 裁决本体 ---- */
const d34Line = prd.split("\n").find((l) => l.startsWith("| D-34 ")) || "";
ck("D-34 决策卡存在", d34Line.length > 200);
ck(
  "D-34 明确「UQ-07 只管正常关闭的撤销栈」且与 S-06 不互斥",
  d34Line.includes("只约束") && d34Line.includes("撤销栈") && d34Line.includes("不互斥")
);
ck(
  "D-34 六条口径齐备（默认开启/写入时机/全文/原子写/7 天/撤销栈重置）",
  ["默认开启", "30 s 或 500 字", "全文 + 元数据", "4.2 原子状态机", "7 天", "重置为初始态"]
    .every((k) => d34Line.includes(k))
);
ck(
  "D-34 写明 ST-05 不预设达标与 ProcessFailed 事实",
  d34Line.includes("不预设达标") && d34Line.includes("ProcessFailed")
);

/* ---- 2. 旧误记已改 ---- */
ck(
  "19.5 UQ-07 已加作用域澄清",
  prd.includes("作用域已澄清（CR-60 / D-34）") && prd.includes("不含崩溃恢复")
);
ck(
  "F-02 补录已加作用域澄清",
  prd.includes("崩溃恢复（S-06 / FD-02）由 Rust 侧草稿区承担")
);
/* 历史卡（CR-58 / v1.47）保留原始记录不删——留痕靠 D-34 纠正，而不是改写历史。
   这里只要求「现行结论区」（19.5 遗留问题）不再把它当未决阻塞项。 */
const uq07Block = prd.slice(prd.indexOf("### 19.5 遗留问题"), prd.indexOf("### 19.6"));
ck(
  "19.5 现行结论不再把「S-06 与 UQ-07 冲突」列为未决",
  uq07Block.includes("作用域已澄清") && !uq07Block.includes("冲突待裁决")
);
ck(
  "历史卡保留原记录 + D-34 标注误记来源",
  prd.includes("系把 UQ-07 误引申") && prd.includes("S-06 与 UQ-07「不存未保存草稿」冲突待裁决")
);

/* ---- 3. 方案文档口径 ---- */
ck("方案 5.1 有「草稿区写入口径」段", plan.includes("**草稿区写入口径（CR-60 / D-34）**"));
ck(
  "4.4 草稿行已标「默认开启 + 7 天」",
  plan.includes("未处理保留 **7 天**") && plan.includes("**默认开启**，偏好面板可关")
);
ck("5.1 第 5 步已补元数据校验与 7 天清理", plan.includes("校验元数据（docId / mtime / 字数 / 原文件哈希）"));
ck(
  "5.4 S-06 行标注开关关闭判 N/A",
  /S-06 \|.*草稿开关关闭时本项判 \*\*N\/A\*\*/.test(plan)
);
ck(
  "5.4 有 S-06 前置技术验证（两条路径 + 不承诺 3 s）",
  plan.includes("**S-06 前置技术验证（CR-60）**") &&
    plan.includes("ProcessFailed") && plan.includes("不承诺 ≤3 s")
);
ck("E-15 证据列笔误已修（不再引 S-06.json）", plan.includes("`update-*.json`（待补；原引 `S-06.json` 系笔误"));
ck("SQ-03 已关闭并沿用原口径", plan.includes("| SQ-03 |") && plan.includes("**已定（CR-60 / D-34）**"));
ck("SQ-02 补了 spike 前置", plan.includes("崩溃检测无平台事件") && plan.includes("阶段 2 联调"));

/* ---- 4. 不新增数值、不虚报 ---- */
const draftSection = plan.slice(plan.indexOf("**草稿区写入口径"), plan.indexOf("拒绝的做法："));
ck(
  "草稿口径未新增触发数值（不出现 800 ms 等自造值）",
  !/\b\d+\s?ms\b/.test(draftSection) && draftSection.includes("30 s 或 500 字"),
  "草稿段内仅沿用 30 s / 500 字"
);
ck("ST-05 目标值未被改动（仍 ≤3 s [目标]）", plan.includes("≤3 s `[目标]`（SQ-02）"));
ck("S-06 仍未产出证据（裁决不等于实现）", !fs.existsSync("docs/evidence/stability/S-06.json"));
ck("裁决记录已入库", fs.existsSync("docs/evidence/cr60-s06-ruling.md"));

/* ---- 5. 登记完整性 ---- */
ck("PRD 版本行为 v1.49 且 CR-60 卡已登记",
  prd.includes("| **v1.49** |") && prd.includes("| CR-60 |") && prd.includes("| 文档版本 | **v1.49（CR-60"));
ck("方案版本行为 v1.3", plan.includes("| 文档版本 | **v1.3**（2026-11-24 CR-60"));

fs.mkdirSync("docs/benchmarks/ui-contrast", { recursive: true });
fs.writeFileSync(
  path.join("docs/benchmarks/ui-contrast", "ui-cr60-verification.json"),
  JSON.stringify({ cr: "CR-60", total: pass + fail, pass, fail, results, generated_at: new Date().toISOString() }, null, 2)
);
console.log(`\n=== CR-60 裁决登记验证 ${pass}/${pass + fail} PASS ===`);
results.forEach((r) => console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`));
process.exit(fail > 0 ? 1 : 0);
