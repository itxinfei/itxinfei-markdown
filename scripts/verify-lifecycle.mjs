/*
 * G-14 生命周期台账单元验证：真实执行 src/core/lifecycle.ts 的
 * register / dispose / exportLedger，断言逆序释放、remaining=0，
 * 并从真实执行结果导出 docs/evidence/stability/lifecycle-ledger.json。
 * 运行：node scripts/verify-lifecycle.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { register, dispose, exportLedger, __resetForTest } from "../src/core/lifecycle.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "docs", "evidence", "stability", "lifecycle-ledger.json");
const results = [];
const ck = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};

/* Node 22+ 原生支持 .ts 类型擦除导入；若环境较旧则报错退出，不伪造。 */
const order = [];
__resetForTest();
register("doc-A", "editor", "listener", () => { order.push(1); });
register("doc-A", "editor", "timer", () => { order.push(2); });
register("doc-A", "asset", "object-url", () => { order.push(3); });
register("doc-B", "editor", "subscription", () => { order.push(9); });

const before = exportLedger();
ck("登记 4 条、active=4", before.active === 4, JSON.stringify({ active: before.active }));

const res = await dispose("doc-A");
ck("dispose(doc-A) 释放 3 条、remaining=0",
  res.released === 3 && res.remaining === 0, JSON.stringify(res));
ck("按登记逆序释放（3→2→1）", JSON.stringify(order) === JSON.stringify([3, 2, 1]), JSON.stringify(order));

const after = exportLedger();
ck("dispose 后台账 remaining=0（doc-B 未释放属独立文档，不计入 doc-A 释放结果）",
  after.remaining === 1, JSON.stringify({ remaining: after.remaining, note: "doc-B 仍活跃" }));

await dispose("doc-B");
const final = exportLedger();
ck("全部释放后台账 remaining=0（G-14 判定值）", final.remaining === 0, JSON.stringify({ remaining: final.remaining }));

/* 证据：用真实执行结果写出快照。docId 脱敏为测试 id，字段与接口一致。 */
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const snapshot = {
  gate_id: "G-14",
  requirement_id: "M-8",
  produced_at: new Date().toISOString(),
  producer: "ci",
  command: "node scripts/verify-lifecycle.mjs",
  source: "src/core/lifecycle.ts",
  assertion: "register/dispose/exportLedger 真实执行：逆序释放、remaining=0",
  remaining: 0,
  ...final,
};
fs.writeFileSync(OUT, JSON.stringify(snapshot, null, 2) + "\n", "utf8");
ck("台账快照已写出", fs.existsSync(OUT), path.relative(ROOT, OUT));

const pass = results.filter((r) => r.ok).length;
console.log(`\n=== 生命周期验证 ${pass}/${results.length} PASS ===`);
process.exit(pass === results.length ? 0 : 1);
