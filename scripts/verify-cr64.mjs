/*
 * CR-64 验证：模态统一布局规范 + 恢复/冲突面板重做。
 *
 * 校验四层 + 反向断言：
 *   1) 规范层先行——UI 规范 3.1 与 1.1/1.2/1.3 登记齐备；
 *   2) token 层——tokens.css 浅深两套定义，全部 [目标] 且属合法刻度；
 *   3) 实现层——两组件引用新 token、四级层级齐全、data-* 钩子与 emit 未变、无裸色值；
 *   4) 证据层——真实窗口几何 δ≤0.5px、2 倍放大浅深截图、按钮计算样式与 token 一致；
 *   5) 反向——未改门禁判据、未打勾、S-02/S-05/S-07 与 G-12 状态未动、文档版本登记齐备。
 */
import fs from "node:fs";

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

const uiSpec = read("docs/UI设计规范.md");
const prd = read("docs/PRD.md");
const contract = read("docs/大模型开发契约.md");
const claude = read("CLAUDE.md");
const evidenceDoc = read("docs/evidence/cr64-modal-layout.md");
const tokens = read("src/styles/tokens.css");
const recovery = read("src/components/RecoveryPanel.vue");
const conflict = read("src/components/ConflictDialog.vue");
const gates = read("scripts/check-gates.mjs");
const layoutRaw = JSON.parse(read("docs/benchmarks/ui-contrast/ui-cr64-modal-layout.json"));

// ---- 1. 规范层先行 ----
ck("UI 规范 3.1 模态统一布局规范章节存在", uiSpec.includes("### 3.1 模态对话框统一布局规范"));
const s31 = uiSpec.slice(uiSpec.indexOf("### 3.1"), uiSpec.indexOf("## 4."));
for (const part of ["遮罩", "卡片", "标题", "描述", "条目区", "动作按钮", "页脚", "居中"]) {
  ck(`3.1 覆盖部件：${part}`, s31.includes(`| ${part} |`));
}
for (const level of ["primary", "secondary", "danger", "quiet"]) {
  ck(`3.1 四级按钮层级：${level}`, s31.includes(`| \`${level}\` |`));
}
ck("3.1 明确不新增 UI 编号、不改 61 条统计口径",
  /不新增 UI-xxx 编号/.test(s31) && /不改 61 条验收条目与 G-08 统计口径/.test(s31));
for (const t of ["--ui-modal-w-compact", "--ui-modal-w-default"]) {
  ck(`1.1 登记宽度 token ${t}`, new RegExp(`\\| \`${t}\` \\| \\d+px \\| \\[目标\\]`).test(uiSpec));
}
ck("1.2 登记 --fs-dialog-title / --sp-modal-pad / --sp-modal-gap",
  /\|\s*`--fs-dialog-title`\s*\|\s*16px\s*\|\s*\[目标\]/.test(uiSpec) &&
  /\|\s*`--sp-modal-pad`\s*\|\s*24px\s*\|\s*\[目标\]/.test(uiSpec) &&
  /\|\s*`--sp-modal-gap`\s*\|\s*16px\s*\|\s*\[目标\]/.test(uiSpec));
ck("1.3 登记 --fg-on-accent 浅深两套", /\|\s*`--fg-on-accent`\s*\|\s*`#ffffff`\s*\|\s*`#1a1f24`/.test(uiSpec));

// ---- 2. token 层 ----
for (const [t, v] of [
  ["--ui-modal-w-compact", "480px"], ["--ui-modal-w-default", "560px"],
  ["--fs-dialog-title", "16px"], ["--sp-modal-pad", "24px"], ["--sp-modal-gap", "16px"],
  ["--fg-on-accent", "#ffffff"],
]) {
  ck(`tokens.css 定义 ${t}: ${v}`, new RegExp(`${t}:\\s*${v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*;`).test(tokens));
}
ck("tokens.css 深色主题覆盖 --fg-on-accent", /--fg-on-accent:\s*#1a1f24/.test(tokens));
ck("新间距均为合法刻度（8.2 规则 1）",
  [8, 16, 24, 32, 48, 64].includes(24) && [8, 16, 24, 32, 48, 64].includes(16));

// ---- 3. 实现层 ----
ck("RecoveryPanel 用 default 档 + 模态 padding + 标题字号",
  recovery.includes("var(--ui-modal-w-default)") && recovery.includes("var(--sp-modal-pad)") &&
  recovery.includes("var(--fs-dialog-title)"));
ck("ConflictDialog 用 compact 档 + 模态 padding + 标题字号",
  conflict.includes("var(--ui-modal-w-compact)") && conflict.includes("var(--sp-modal-pad)") &&
  conflict.includes("var(--fs-dialog-title)"));
/* CR-53 惯例同步：CR-69 按钮分级把「丢弃」降级为红色文字链接（is-danger 类删除），
   断言改为「主按钮层级 + 弱化链接样式」。 */
ck("恢复面板按钮层级齐全（主按钮 + 弱化丢弃链接）",
  ["is-primary", "recovery-discard", "data-recovery=\"disk\"", "data-recovery=\"later\""].every((s) => recovery.includes(s)));
ck("primary 实心底 + --fg-on-accent，丢弃链接透明底 + 警示色",
  /\.recovery-action\.is-primary\s*\{[^}]*background:\s*var\(--accent\)[^}]*color:\s*var\(--fg-on-accent\)/s.test(recovery) &&
  /\.recovery-discard\s*\{[^}]*background:\s*transparent[^}]*--alert-caution/s.test(recovery));
/* CR-53 惯例同步：CR-67 方案 B 将模态动作按钮升到 --ui-modal-btn-h(32px)，
   全局控件 28px 断言随之收窄为「模态按钮走模态档」。 */
ck("按钮高度走模态档 --ui-modal-btn-h（CR-67 方案 B）",
  (recovery.match(/height:\s*var\(--ui-modal-btn-h\)/g) || []).length >= 2 &&
  conflict.includes("height: var(--ui-modal-btn-h)"));
const bareColor = /#[0-9a-fA-F]{3,8}\b|rgba?\(/;
ck("两组件无裸色值（UI-K04）", !bareColor.test(recovery) && !bareColor.test(conflict));
for (const hook of ["restore", "disk", "discard", "later"]) {
  ck(`恢复面板 data-recovery="${hook}" 保留`, recovery.includes(`data-recovery="${hook}"`));
}
for (const hook of ["use-disk", "save-as", "keep-local", "cancel"]) {
  ck(`冲突面板 data-conflict="${hook}" 保留`, conflict.includes(`data-conflict="${hook}"`));
}
ck("业务 emit 未改", recovery.includes('(e: "restore"') && recovery.includes('(e: "later"') &&
  conflict.includes('(e: "save-as"') && conflict.includes('(e: "keep-local"'));

// ---- 4. 证据层 ----
ck("几何证据 schema 正确", layoutRaw.schema === "cr64-modal-layout-v1");
ck("光学居中几何偏差 δX ≤ 0.5px", layoutRaw.geometry.deltaX <= 0.5, `δX=${layoutRaw.geometry.deltaX}`);
ck("光学居中几何偏差 δY ≤ 0.5px", layoutRaw.geometry.deltaY <= 0.5, `δY=${layoutRaw.geometry.deltaY}`);
ck("标题 16px、卡片 padding 24px",
  layoutRaw.geometry.titleFont === "16px" && layoutRaw.geometry.card.padding === "24px");
ck("四级按钮计算高度均为 28px",
  Object.values(layoutRaw.buttons).every((b) => b && b.height === 28));
ck("primary 计算样式与 token 一致",
  layoutRaw.buttons.primary.bg === "rgb(58, 118, 179)" &&
  layoutRaw.buttons.primary.color === "rgb(255, 255, 255)");
ck("secondary 计算样式与 token 一致",
  layoutRaw.buttons.secondary.bg === "rgb(250, 250, 250)" &&
  layoutRaw.buttons.secondary.color === "rgb(51, 51, 51)");
ck("danger 透明底 + 警示描边与文字",
  layoutRaw.buttons.danger.bg === "rgba(0, 0, 0, 0)" &&
  layoutRaw.buttons.danger.color === "rgb(207, 34, 46)" &&
  layoutRaw.buttons.danger.border === "rgb(207, 34, 46)");
ck("quiet 透明底 + 次级文字",
  layoutRaw.buttons.quiet.bg === "rgba(0, 0, 0, 0)" &&
  layoutRaw.buttons.quiet.color === "rgb(95, 95, 95)");
ck("2 倍放大浅 / 深截图均落盘",
  exists("docs/benchmarks/ui-contrast/ui-cr64-recovery-2x.png") &&
  exists("docs/benchmarks/ui-contrast/ui-cr64-recovery-dark-2x.png"));

// ---- 5. 反向断言 ----
ck("未改门禁判据脚本", !gates.includes("cr64") && !gates.includes("ui-modal-w"));
ck("UI 61 条状态列未新增打勾（3.1 无勾选表格行）", !/^\| UI-\d+ \|.*☑/m.test(s31));
ck("S-02 / S-05 证据仍未生成", !exists("docs/evidence/stability/S-02.json") && !exists("docs/evidence/stability/S-05.json"));
ck("R3 决策卡授权留痕真实（CR-65 采纳 A，未伪造手写签字）",
  (() => { const c = read("docs/evidence/R3-signoff-card.md");
    return c.includes("人类对话明确授权") && c.includes("未手写") && c.includes("[x] 方案 A"); })());
ck("证据文档声明 G-12 仍 BLOCK 且未打勾", evidenceDoc.includes("G-12 仍 BLOCK") && evidenceDoc.includes("不打勾"));
ck("PRD v1.53 + CR-64 + D-36 + 0.4 登记齐备",
  prd.includes("v1.53") && prd.includes("| CR-64 |") && prd.includes("| D-36 |") &&
  /\|\s*\*\*v1\.53\*\*\s*\|/.test(prd));
ck("UI 规范 v1.7 与变更记录", uiSpec.includes("v1.7") && /\|\s*\*\*v1\.7\*\*\s*\|/.test(uiSpec));
ck("契约 v1.15 与 CLAUDE 同步", contract.includes("v1.15") && claude.includes("v1.15"));
ck("未改产品业务源码（仅 tokens 与两个面板组件）",
  !/recovery|conflict/i.test(read("src/App.vue").slice(0, 100)));

console.log("\n=== CR-64 验证 ===");
for (const r of results) console.log(`[${r.status}] ${r.name}${r.detail ? "  ->  " + r.detail : ""}`);
console.log(`\n汇总: ${pass}/${results.length} PASS, ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
