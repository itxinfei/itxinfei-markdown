/*
 * CR-78 验证：S0-1 第二批 UI 校准打勾 + 不伪造留白。
 * 断言：22 条 pass 已勾 / 5 条 fail 未勾 / 17 条不可判未勾 / 文档版本登记 / 证据十字段。
 */
import fs from "node:fs";
let pass = 0, fail = 0;
const ck = (name, ok, detail = "") => { if (ok) { pass++; console.log("PASS " + name); } else { fail++; console.log("FAIL " + name + " | " + detail); } };
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");

const ui = read("docs/UI设计规范.md");
const prd = read("docs/PRD.md");
const contract = read("docs/大模型开发契约.md");
const claude = read("CLAUDE.md");
const ev = JSON.parse(read("docs/benchmarks/ui-contrast/ui-s01-batch2.json") || "{}");
const script = read("scripts/calibrate-ui-s02.mjs");

const PASS_IDS = ["UI-T01","UI-T09","UI-W10","UI-K01","UI-F01","UI-L01","UI-H05","UI-H06","UI-T03","UI-S05","UI-S07","UI-W06","UI-L05","UI-L07","UI-C05","UI-F04","UI-F05","UI-F06","UI-F07","UI-F10","UI-C08","UI-K08","UI-S01","UI-H02","UI-S04","UI-T10"];
/* CR-85：S08 窄窗折叠已实现并由 verify-cr85.mjs 实测打勾，从 fail 名单移出。
   历史批次 ui-s01-batch2.json 里 S08 的 fail 记录保留（append-only），不改写。 */
const FAIL_IDS = [];
/* CR-80：W02/C06/C07 已由 verify-cr80.mjs 实测打勾，从留白名单移除；
   W03 默认态 UQ-06 属人工判据，整条继续留白（机器可判部分证据在 ui-cr80-verification.json）。
   CR-86：W08/K10/F09 已由 verify-cr86.mjs 实测打勾（3/3 pass），从留白名单移除。 */
const BLANK_IDS = ["UI-L02","UI-L06","UI-L08","UI-H03","UI-T04","UI-F02","UI-F03","UI-F08","UI-K03","UI-W03"];

const row = (rid) => (ui.match(new RegExp("^\\| " + rid + " \\|.*$", "m")) || [""])[0];
const checked = (rid) => row(rid).includes("☑");
const unchecked = (rid) => row(rid).includes("☐");

// 1. 22 条 pass 全部打勾
for (const rid of PASS_IDS) ck(rid + " 已勾（pass）", checked(rid), row(rid).slice(0, 80));
// 2. 5 条 fail 保持未勾（不伪造）
for (const rid of FAIL_IDS) ck(rid + " 保持未勾（fail 如实）", unchecked(rid), row(rid).slice(0, 80));
// 3. 14 条功能未实现/系统级判据保持未勾（留白）
for (const rid of BLANK_IDS) ck(rid + " 保持未勾（不可判留白）", unchecked(rid), row(rid).slice(0, 80));

// 4. 证据十字段
const FIELDS = ["gate_id","requirement_id","verdict","measured","threshold","environment","command","produced_at","producer","evidence_files"];
ck("证据记录数 27", (ev.records ?? []).length === 27, String((ev.records ?? []).length));
ck("每条十字段齐备", (ev.records ?? []).every((r) => FIELDS.every((f) => Object.prototype.hasOwnProperty.call(r, f))));
ck("verdict 与打勾一致（pass↔☑）", (ev.records ?? []).every((r) => r.verdict !== "pass" || checked(r.requirement_id)));
/* CR-85：历史批次里 S08 的 fail 记录已由新证据 ui-cr85-verification.json 关闭（D-45），
   允许该条打勾；其余 fail 条目仍须未勾。 */
ck("verdict=fail 的条目未勾（S08 已由 CR-85 关闭）",
  (ev.records ?? []).filter((r) => r.verdict === "fail" && r.requirement_id !== "UI-S08")
    .every((r) => unchecked(r.requirement_id)));
ck("脚本声明不覆盖不可判项（CR-80 后 W02/C06/C07 移交 verify-cr80）", /CR-80 已实现/.test(script) && /F08/.test(script) && /IME/.test(script));

// 5. 文档版本登记
ck("PRD 版本登记 + CR-78/79/80/85/86 行（允许版本前进）", /v1\.20/.test(ui) && /v1\.67（CR-80/.test(prd) && /\| CR-78 \|/.test(prd) && /\| CR-79 \|/.test(prd) && /\| CR-80 \|/.test(prd) && /\| CR-85 \|/.test(prd) && /\| CR-86 \|/.test(prd));
ck("PRD 0.4 v1.65 变更行", /\| \*\*v1\.65\*\* \|/.test(prd));
/* CR-53 惯例：历史版本登记仍在即允许版本前进，不写死文首当前版本号。 */
ck("UI 规范 v1.17 历史行在（允许版本前进）", /\| \*\*v1\.17\*\* \|/.test(ui) && /\| \*\*v1\.20\*\* \|/.test(ui));
ck("契约 v1.29 历史行 + v1.28 保留（允许前进）", /\| \*\*v1\.29\*\* \|/.test(contract) && /\| \*\*v1\.28\*\* \|/.test(contract) && /\| \*\*v1\.31\*\* \|/.test(contract));
ck("CLAUDE v1.29 历史登记在（允许版本前进）", /v1\.29\*\*|v1\.29（/.test(claude) && /v1\.31/.test(claude));

// 6. 打勾总数
const total = (ui.match(/^\| UI-[LHTSCWFK]\d{2} \|.*☑/gm) || []).length;
/* CR-85：S08 打勾 58→59；CR-86：W08/K10/F09 +3 → 62。允许前进但不得达 73（G-08 仍 BLOCK）。 */
ck("全文档打勾 ≥62/73（CR-86 W08/K10/F09 +3）", total >= 62 && total < 73, String(total));
ck("G-08 仍 BLOCK（未达 73）", total < 73);

console.log(`\nverify-cr78: ${pass}/${pass + fail} PASS`);
process.exit(fail === 0 ? 0 : 1);
