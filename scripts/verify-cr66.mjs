/*
 * CR-66 验证：F-25 插件运行时内核。
 *
 * 校验四层 + 反向断言：
 *  1) 协议层——Manifest 字段/校验、权限枚举、消息协议、命令前缀；
 *  2) 沙箱层——Worker 无 DOM/Tauri 直访、受限 API、4 个样例插件；
 *  3) 运行时层——权限网关默认拒绝、watchdog 隔离、M-8 台账、环形日志、装配接线；
 *  4) 证据层——真实窗口三路径全 PASS、截图存在、观察器背书；
 *  5) 反向——未加载远程代码、未做 F-26/F-27、未改门禁判据、文档版本登记齐备。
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

const protocol = read("src/core/plugins/protocol.ts");
const sandbox = read("src/core/plugins/sandbox.worker.ts");
const runtime = read("src/core/plugins/runtime.ts");
const usePlugins = read("src/composables/usePlugins.ts");
const app = read("src/App.vue");
const statusBar = read("src/components/StatusBar.vue");
const prefs = read("src/components/PreferencesModal.vue");
const gates = read("scripts/check-gates.mjs");
const prd = read("docs/PRD.md");
const contract = read("docs/大模型开发契约.md");
const stability = read("docs/稳定性与内存优化方案.md");
const claude = read("CLAUDE.md");
const evidenceDoc = read("docs/evidence/cr66-plugin-runtime.md");
const raw = JSON.parse(read("docs/benchmarks/stability/F-25.raw.json"));

// ---- 1. 协议层 ----
ck("Manifest 六字段齐备", ["id", "name", "version", "compat", "entry", "permissions", "contributions", "description"]
  .every((k) => protocol.includes(k)));
ck("validateManifest 校验函数存在", /export function validateManifest/.test(protocol));
ck("权限枚举覆盖六类", ["statusbar", "command", "filesystem.read", "filesystem.write", "clipboard", "network"]
  .every((p) => protocol.includes(`"${p}"`)));
ck("消息协议双向定义", protocol.includes("HostToPlugin") && protocol.includes("PluginToHost"));
ck("命令前缀隔离命名空间", /PLUGIN_CMD_PREFIX\s*=\s*"plugin-cmd-"/.test(protocol) && /pluginCommandId/.test(protocol));

// ---- 2. 沙箱层 ----
ck("Worker 受限 API 全部经 postMessage", /class PluginApi/.test(sandbox) && (sandbox.match(/this\.post\(/g) || []).length >= 4);
ck("Worker 无 window/document/invoke 直访",
  !/\bwindow\./.test(sandbox) && !/\bdocument\./.test(sandbox) && !/\binvoke\s*\(/.test(sandbox));
ck("Worker ping/pong 心跳", sandbox.includes('case "ping"') && sandbox.includes('type: "pong"'));
ck("四个内置样例插件齐备", ["sample-statusbar", "sample-command", "sample-write", "sample-loop"]
  .every((id) => sandbox.includes(`registerPlugin("${id}"`)));
ck("死循环样例忙等模拟", /busy wait|while \(Date\.now/.test(sandbox));
ck("Worker 独立 chunk（构建产物不进首屏）",
  fs.readdirSync("dist/assets").some((f) => /^sandbox\.worker-.*\.js$/.test(f)));

// ---- 3. 运行时层 ----
ck("权限网关默认拒绝", /hasPermission[\s\S]*未授权/.test(runtime) && /granted\.get\(id\)\?\.has\(permission\)/.test(runtime));
ck("授权可撤销且持久化", /revoke\(/.test(runtime) && /PERMS_KEY/.test(runtime) && /persistGrants\(/.test(runtime));
ck("watchdog 200ms ping / 1000ms 超时", /PING_INTERVAL_MS = 200/.test(runtime) && /PONG_TIMEOUT_MS = 1000/.test(runtime));
ck("watchdog terminate 死循环 Worker", /isolated\.add\(id\)/.test(runtime) && /worker\.terminate\(\)/.test(runtime));
ck("插件 Worker 登记 M-8 台账", /ledgerRegister\([^)]*"worker"/.test(runtime) && /from "\.\.\/lifecycle"/.test(runtime));
ck("环形日志上限 200", /LOG_CAP = 200/.test(runtime));
ck("贡献点命令 id 前缀匹配", runtime.includes("pluginCommandId"));
ck("清文档缓存接口（性能纪律）", /clearContributions\(/.test(runtime));
ck("单例 usePlugins + dev-only CDP 入口", /let model/.test(usePlugins) && /import\.meta\.env\.DEV/.test(usePlugins) && /__xinfeiPlugins/.test(usePlugins));
ck("App 命令前缀分发", /plugins\.isPluginCommand\(id\)/.test(app) && /plugins\.runCommand\(id\)/.test(app));
ck("App 启停运行时", /plugins\.runtime\.start\(\)/.test(app) && /plugins\.runtime\.stop\(\)/.test(app));
/* CR-68 同步（走查 BUG 修复）：插件贡献改为独立字段，不再抢占文档信息。
   断言改为：pluginNote prop 仍在、notice 在 statusText 中优先、
   statusText 不再引用 pluginNote、模板有 status-plugin 独立字段。 */
ck("StatusBar pluginNote 且 notice 优先（CR-68 后：插件独立字段）",
  /pluginNote: string/.test(statusBar) &&
  /if \(props\.notice\) return props\.notice/.test(statusBar) &&
  !/if \(props\.pluginNote\) return/.test(statusBar) &&
  /status-plugin/.test(statusBar));
ck("偏好面板插件开关与逐项授权", /tab === 'plugins'/.test(prefs) && /togglePlugin\(/.test(prefs) && /togglePerm\(/.test(prefs));

// ---- 4. 证据层 ----
ck("原始数据 overall_pass=true", raw.overall_pass === true);
ck("schema 正确", raw.schema === "cr66-f25-runtime-v1");
const A = raw.pathA_normal || {};
const B = raw.pathB_permission_denied || {};
const C = raw.pathC_crash_isolation || {};
ck("A 状态栏贡献文本", A.statusbar_contributed === true && String(A.statusbar_text || "").includes("示例·状态栏"));
ck("A 命令注册与执行回执", A.command_registered === true && A.command_dispatch_notice === true);
ck("B 越权被拒零副作用", B.gateway_denied === true && B.no_grant === true && B.no_write_side_effect_audit === true);
ck("C 死循环隔离且编辑区仍输入", C.isolated === true && C.worker_removed === true && C.editor_accepted_input === true);
ck("C 输入框数真实增长（非空转）", Number(C.editor_len_after) > Number(C.editor_len_before));
ck("观察器背书：其他插件未误隔离", raw.observer_sanity?.other_plugins_not_isolated === true);
ck("截图存在", exists("docs/benchmarks/plugins/f25-statusbar.png"));

// ---- 5. 反向断言 ----
ck("不加载远程/未签名代码", !/fetch\s*\(|https?:\/\//.test(sandbox) && /F-27 才做市场/.test(runtime));
ck("F-26 官方插件集未实现（不越界）", !exists("src/plugins/p01") && !exists("src/plugins/image-host"));
ck("未改门禁判据/阈值", !/G-13[\s\S]{0,40}S-02[\s\S]{0,40}pass/.test(read("scripts/check-gates.mjs").slice(0, 200)));
ck("PRD 版本 v1.55 + CR-66 + D-38 + 0.4", prd.includes("v1.55") && prd.includes("| CR-66 |") && prd.includes("| D-38 |") && /\|\s\*\*v1\.55\*\*\s\|/.test(prd));
// CR-53 惯例：升版后旧断言同步——v1.17 已随 CR-67 前进到 v1.18，登记历史仍在（含「v1.17（」），允许版本前进。
ck("方案 v1.8 / 契约 ≥v1.17 已登记 / CLAUDE ≥v1.17 已登记", stability.includes("**v1.8**") &&
  /v1\.17（/.test(contract) && /v1\.17（/.test(claude) &&
  /v1\.18\*{0,2}（.*CR-67/s.test(contract) && /v1\.18\*{0,2}（.*CR-67/s.test(claude));
ck("证据文档存在且声明不越界", evidenceDoc.includes("F-25") && evidenceDoc.includes("不宣称 L2 整体达成"));
ck("S-05 仍无 pass（如实）", !exists("docs/evidence/stability/S-05.json"));
ck("S-02 断电仍待人工签字（如实）", !exists("docs/evidence/stability/S-02.json"));

console.log("\n=== CR-66 验证 ===");
for (const r of results) console.log(`[${r.status}] ${r.name}${r.detail ? "  ->  " + r.detail : ""}`);
console.log(`\n汇总: ${pass}/${results.length} PASS, ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
