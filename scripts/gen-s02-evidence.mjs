/*
 * S-02 断电演练证据生成器（CR-63）。
 *
 * 守门规则（不可绕过）：
 *   1) 必须有已签署的签字页；未签（签名栏仍是下划线/空）一律拒绝生成；
 *   2) 现场实测数据由执行人从签字页附表录入，verdict 由判据机械计算
 *      （半截=0、残留=0、.bak 全轮可用、轮数≥8），无手填 pass 入口；
 *   3) producer 固定 human；不提供 --force / --producer=ci 之类的旁路。
 *
 * 用法（人类现场执行后）：
 *   node scripts/gen-s02-evidence.mjs --signoff docs/evidence/stability/S-02-signoff.md \
 *     --rounds=8 --torn=0 --residue=0 --bak=8 --windows=W1,W2,W3,W4,W5,W6,W1,W2 \
 *     --os="win32 10.0.19044" --method="拔电源" --cache-disabled=true \
 *     --at=2026-11-26T10:00:00.000Z
 *
 * C-18：producer=human 表示证据来自人类现场演练并签字，不是大模型自证。
 */
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const arg = (name, def = null) => {
  const i = argv.indexOf(name);
  return i >= 0 ? (argv[i + 1] ?? def) : def;
};

const signoffPath = arg("--signoff", "docs/evidence/stability/S-02-signoff.md");
if (!fs.existsSync(signoffPath)) {
  console.error("拒绝生成：签字页不存在：" + signoffPath);
  process.exit(2);
}
const signoff = fs.readFileSync(signoffPath, "utf8");

/* 守门 1：签名栏必须已填（不再是下划线占位）。 */
const signed = /执行人签字\*\*[：:]\s*\S/.test(signoff) && !/执行人签字\*\*[：:]\s*_+/.test(signoff);
if (!signed) {
  console.error("拒绝生成：签字页「执行人签字」栏未签署。S-02 必须由人类现场执行并签字。");
  process.exit(3);
}

/* 守门 2：汇总判据必须由执行人提供，缺项即拒绝（不填默认值、不假设通过）。 */
const need = ["--rounds", "--torn", "--residue", "--bak", "--windows", "--os", "--method", "--cache-disabled", "--at"];
const missing = need.filter((k) => !argv.includes(k));
if (missing.length) {
  console.error("拒绝生成：缺现场实测参数 " + missing.join(" ") + "（不允许默认值）");
  process.exit(4);
}

const roundsTotal = Number(arg("--rounds"));
const torn = Number(arg("--torn"));
const residue = Number(arg("--residue"));
const bak = Number(arg("--bak"));
const windows = arg("--windows").split(",").map((s) => s.trim()).filter(Boolean);
const cacheDisabled = arg("--cache-disabled") === "true";
const pass =
  Number.isInteger(roundsTotal) && roundsTotal >= 8 &&
  torn === 0 && residue === 0 && bak === roundsTotal &&
  windows.length === roundsTotal && windows.every((w) => /^W[1-6]$/.test(w)) &&
  cacheDisabled;

const skeleton = JSON.parse(fs.readFileSync("docs/evidence/stability/S-02.evidence-skeleton.json", "utf8"));
delete skeleton._notice;
const record = {
  ...skeleton,
  verdict: pass ? "pass" : "fail",
  measured: {
    rounds_total: roundsTotal,
    torn_files: torn,
    residue_after_recover: residue,
    bak_available_rounds: bak,
    windows_covered: [...new Set(windows)].sort(),
  },
  environment: {
    ...skeleton.environment,
    os: arg("--os"),
    platform: arg("--os"),
    power_cut_method: arg("--method"),
    disk_write_cache_disabled: cacheDisabled,
    produced_at_note: "produced_at 取现场执行时间，由 --at 传入，不由脚本时钟猜测",
  },
  produced_at: arg("--at"),
  producer: "human",
};

const out = "docs/evidence/stability/S-02.json";
fs.writeFileSync(out, JSON.stringify(record, null, 2));
console.log(`${path.basename(out)}: verdict=${record.verdict} producer=human rounds=${roundsTotal}`);
if (!pass) {
  console.log("注意：实测未全部达标，已如实写 verdict=fail；不得手改 pass。");
}
process.exit(pass ? 0 : 1);
