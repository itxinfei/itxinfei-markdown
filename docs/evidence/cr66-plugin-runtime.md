# CR-66 证据：F-25 插件运行时内核

**日期**：2026-11-25　**指派**：用户「你继续功能开发吧」+「按推荐的选」
**范围**：只做 F-25 插件运行时内核（L2 地基），不实现 F-26 官方插件集、F-27 市场、F-28/F-29 AI。

## 一、为什么选这个方向

功能清单（对标 Typora 0.9.98 的 L1）已全部标记「已关闭」，剩下的 T 项均为明确「不复制」。按 PRD 第 4 章，标「V1.0 Must」但未落地的只剩 L2 插件（F-25/F-26）与 L3 AI（F-28/F-29）。

- AI 虽在 RICE 表排序更靠前，但依赖密钥 / 出域授权 / 200 条评测集，且无被测对象（S-05 已登记），此时做属越界且不可验证。
- F-25 是 F-26 官方插件与未来 AI 工具的共同地基，且能补 S-05「插件死循环」的被测对象。

故按 D-38 先做 F-25 最小内核。

## 二、实现边界（PRD 4.10 / F-25 对照）

| F-25 要件 | 本批落地 | 证据 |
|---|---|---|
| Manifest 明文可读、安装前展示 | `protocol.ts` 定义 id/version/compat/entry/permissions/contributions/description，`validateManifest()` 安装前校验 | 代码 + 偏好面板「插件」页展示 4 个内置 manifest |
| 沙箱隔离、无 DOM 直访 | `sandbox.worker.ts` 独立 Worker，仅注入受限 `PluginApi`（全部 postMessage）；无 window/document/invoke | 代码；构建产物 `sandbox.worker-*.js` 独立 chunk 2.91 kB 不进首屏 |
| 默认零权限、逐项授权可撤销 | `runtime.ts` 权限网关默认拒绝；`grant/revoke` 持久化 localStorage；偏好面板逐项开关 | F-25.raw.json pathB（越权被拒、零写入副作用） |
| 生命周期 + 崩溃隔离 | `activate/deactivate/restart` + M-8 台账登记 worker；watchdog 200ms ping / 1000ms 超时 terminate | F-25.raw.json pathC（sample-loop 被隔离、Worker 回落） |
| 可观测 | 环形日志 200 条，记录激活/拒绝/错误/隔离事件 | F-25.raw.json logs |
| 贡献点 | 状态栏文本（StatusBar `pluginNote`）+ 命令（`menu-command` 前缀分发） | F-25.raw.json pathA |
| 3 个样例插件 | 实做 4 个：状态栏 / 命令 / 写文件（拒绝路径）/ 死循环（隔离路径） | F-25.raw.json |

**不越界声明**：不加载任何远程 / 未签名代码（F-27 才做市场）；即便插件获 `filesystem.write`，本批样例也不实际写盘、不伪造写入成功；不碰 AI；不改任何门禁判据 / 阈值 / S/ST/FD/M 编号与 [目标]。

## 三、真实窗口验证（CDP 9222，非浏览器）

脚本 `scripts/drill-f25.mjs` 连真实 Tauri 桌面窗口，原始数据 `docs/benchmarks/stability/F-25.raw.json`，截图 `docs/benchmarks/plugins/f25-statusbar.png`。

| 路径 | 判据 | 实测 | 结果 |
|---|---|---|---|
| A 正常 | 状态栏贡献文本出现 | `插件 示例·状态栏 已就绪` | PASS |
| A 正常 | 命令注册并经 menu-command 接线执行、notice 回执 | `plugin-cmd-sample-command.greet` 出现，回执日志命中 | PASS |
| B 权限拒绝 | 无授权插件激活但网关拒越权、无写入副作用 | granted=[]，日志「越权请求被拒」，无「已放行」写入审计 | PASS |
| C 崩溃隔离 | 死循环插件被隔离、Worker 回落、编辑区仍输入 | isolated 含 sample-loop，Worker 3→3（激活后 4→隔离后 3），文本 188→197 | PASS |
| 背书 | 其他插件未被误隔离（watchdog 非空转） | isolated 除 sample-loop 外为空 | PASS |

**总判定 PASS**（脚本按判据机械计算，无手填 pass 入口）。

两处实测缺陷已修：① `sample-command` 初版只声明 `command`，但命令回执走 `statusbar` 权限点，被网关正确拒绝——补齐 manifest 声明并在演练中授权；② 演练初版未 focus 编辑器导致 `Input.insertText` 未落字——补 focus 后文本 188→197，确认隔离期间编辑区仍接受输入。

## 四、门禁与残留（如实）

- **不宣称 L2 整体达成**：F-25 五要件与两类贡献点已验，但 F-26（P-01~P-06 官方插件）、F-27（市场）仍未开始。
- **S-05**：新增「插件死循环」被测对象，但 AI / 索引仍无被测对象，S-05 仍无 `verdict=pass`，G-13 仍 FAIL。
- **G-05 / G-12 仍 BLOCK**：未改 stage0 人类审批、未改发布总闸判据。
- **未改判据**：`scripts/check-gates.mjs` 的 G 判据与阈值一字未动。

## 五、声明

本方案为产品设计参考，具体实施请结合公司合规与法务要求确认。
