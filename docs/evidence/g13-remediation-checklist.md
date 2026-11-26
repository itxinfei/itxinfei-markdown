# G-13 三项缺项整改清单

> 生成：2026-11-26。依据：release 门禁 `docs/benchmarks/gates/last-run.json` — G-13 `FAIL`，detail =「S-02 证据缺失；S-05 证据缺失；S-07 证据缺失」。
> 判据位置：`scripts/check-gates.mjs` 559-615 行。当前 `docs/evidence/stability/` 下 S-01 / S-03 / S-04 / S-06 / S-08 五份 JSON 齐备且合规（`verdict=pass`、`producer=ci`），缺 S-02 / S-05 / S-07 三份。
> 本清单只登记缺口与整改路径，**不改判据 / 阈值 / 门禁脚本 / 白名单**（C-18、C-19）。任何一项不得手填 `verdict=pass`、不得伪造 `producer`。

## 统一完成标准

G-13 转 PASS 的硬条件：S-01～S-08 **八份** JSON 全部存在，每份满足契约 4.2 十字段（`gate_id` / `requirement_id` / `verdict` / `measured` / `threshold` / `environment` / `command` / `produced_at` / `producer` / `evidence_files`），`verdict=pass`、`producer=ci|human`、三项非空且 `evidence_files` 指向的文件真实存在，另需 `recovery.log`。缺一份即 FAIL，无部分通过。

---

## 1. S-02 断电模拟

| 项 | 内容 |
|---|---|
| 卡点 | 物理断电（关磁盘写缓存 + 强制断电）与签字属人工保留权限（SQ-04 + C-18），大模型不可代劳 |
| 责任方 | **人类**，现场执行并签字 |
| 产物 | `docs/evidence/stability/S-02.json` |

**现状**：操作指引、签字页、证据骨架、生成器四件齐备，但签字页 `S-02-signoff.md` 状态仍是「未执行 / 未签字」，签名栏为空白下划线。`S-02.evidence-skeleton.json` 是空骨架（`verdict: null`、各计数 `null`），G-13 不读它。生成器 `scripts/gen-s02-evidence.mjs` 在签字页未签时 exit=3 拒绝生成，无 `--force` 旁路。

**整改动作**（按顺序）：
1. 人类按 `docs/evidence/stability/S-02-drill-instructions.md` 第三节执行：关磁盘写缓存 → 临时 `APP_DATA` 隔离 → 保存写入中物理断电（拔电源/拉闸，非 taskkill）→ 重新上电跑启动自检 → 逐轮记录。
2. 覆盖 W1～W6，**≥8 轮**，逐轮填 `docs/evidence/stability/S-02-signoff.md` 附表（target 字节数、完整版判定、`.bak` 可用、`recovery.log` 有记录、残留 tmp/journal、现场见证人）。
3. 执行人签字后运行：`node scripts/gen-s02-evidence.mjs --signoff docs/evidence/stability/S-02-signoff.md`

**完成定义**：`S-02.json` 由脚本机械生成，`verdict=pass`，`producer=human`，`produced_at` 取现场时间；≥8 轮、半截文件 = 0、残留 tmp/journal = 0、`.bak` 全轮可用。若实测未达标，脚本写 `verdict=fail` 而非 pass——如实保留，不得手改。

---

## 2. S-05 注入演练

| 项 | 内容 |
|---|---|
| 卡点 | 判据要求四类注入源全覆盖且 ST-04=100%，当前未全覆盖，不据局部通过写整项 pass |
| 责任方 | 大模型（实现被测对象 + 重跑演练） |
| 产物 | `docs/evidence/stability/S-05.json` |

**现状盘点**（相对 CR-63 有变化，以当前代码为准）：

| 注入源 | 被测对象现状 | 已测情况 |
|---|---|---|
| 图床断网 | `useImageUpload` + Rust `upload_image` 存在 | 已测上传器不可达子集，基线输入 40 字 + 故障后 12 字均 0 个 >100 ms 长任务 |
| 插件死循环 / 超配额 | **CR-66 已落地内核**：`src/core/plugins/runtime.ts`、`sandbox.worker.ts`、权限网关 + watchdog 200ms ping / 1000ms 超时 terminate | F-25 演练已验死循环被隔离且编辑区仍输入（188→197），但**未按 S-05 的长任务判据重跑** |
| AI 超时 / 密钥失效 | 无 `src/ai`，无网络 / 密钥路径 | 无被测对象 |
| 索引损坏 | 无倒排索引与索引持久化（仅 QuickOpen 文件名模糊搜索） | 无被测对象 |

原始测量在 `docs/benchmarks/stability/S-05.raw.json`（schema `cr63-s05-partial-v2`）。其中观察器正向对照有效：注入 180 ms 独立任务阻塞后捕获 1 条 >100 ms 条目，`observer_sanity_check.valid=true`——后续 0 值有判别力，不是空集通过。

**整改动作**（按顺序）：
1. **插件类**：用 CR-66 运行时重跑，注入死循环插件 + 越权/超配额路径，按 S-05 判据采长任务（先做正向对照证明观察器非空转，再测编辑区输入仍无 >100 ms）。F-25 的 pathC 证据不能直接充当 S-05 证据。
2. **AI 类**：实现最小 AI 请求路径（含超时与密钥失效分支）后注入演练。依赖出域授权 / 密钥管理落地，属 F-28/F-29 范围。
3. **索引类**：实现倒排索引与索引持久化后注入损坏演练。
4. 四类全覆盖且 ST-04=100% 时，由脚本按判据机械判定生成 `S-05.json`。

**完成定义**：`S-05.json` 存在，`verdict=pass`，`producer=ci`，四类注入源均有实测记录（不再是 `uncovered`），每类长任务数与观察器有效性背书齐备。

**前置依赖**：AI 与索引两类须先有实现；在此之前本项无法关闭，G-13 如实保留 FAIL。

---

## 3. S-07 IME × 虚拟滚动

| 项 | 内容 |
|---|---|
| 卡点 | CR-65 已按人类对话授权采纳方案 A：V1.0 不含虚拟滚动，M-1 延至阶段 2，R3 组合冲突在 V1.0 不成立，S-07 记 N/A |
| 责任方 | 人类裁决（是否维持 A）+ 大模型（若走 B 则实现与演练） |
| 产物 | 维持 A 则无产物；走 B 则 `docs/evidence/stability/S-07.json` |

**现状**：当前无虚拟滚动（`MilkdownInner.vue` 全量渲染，无 `src/editor/`），无被测对象。授权留痕在 `docs/evidence/R3-signoff-card.md`（来源=对话、未伪造手写签字），PRD v1.65 已登记 M-1 阶段归属调整。**门禁不认 N/A**，`S-07.json` 不存在，G-13 保留该项缺失。

**两条路径（二选一，需人类确认）**：

- **路径 A（当前裁决，默认接受）**：V1.0 不实现 M-1、不产出 `S-07.json`、不写 pass；接受 G-13 在 V1.0 保持 FAIL。阶段 2 落地 M-1 时重开本演练。代价：5 万字级大文档无虚拟化，M-1 不满足 V1.0「Must」（已在 PRD 第 12 章移出）。
- **路径 B（若要求 V1.0 关闭 G-13）**：先走 CR 变更推翻方案 A，再实现 `src/editor/virtualViewport.ts`（块索引 + 视口挂载 + 2 屏缓冲 + IME 期冻结卸载 + 块偏移光标映射），然后在真实桌面窗口跑「中文 IME 组合输入期触发块卸载」演练，产出 `S-07.json`。风险：跨多个 CR、D-4 阶段 0 闸门约束、块偏移光标映射在组合期有光标丢失风险；实测不达标时须按方案 8.1 评估 CodeMirror 6（单独评审，不直接换内核）。

**完成定义**（仅路径 B）：`S-07.json` 存在，`verdict=pass`，`producer=ci`，组合输入不中断、光标不丢失、不白屏，附 DOM 节点数采集与 R3 结论文件。

---

## 整体验收与禁令

逐项完成后跑 `pnpm gates --stage=stability` 与 `pnpm gates --stage=release`，核对 G-13 的 `detail` 不再列出缺失项；`G-12` 仍需 G-05 / G-08 同时转绿才解除 BLOCK。

**不得做的事**：
- 不代签 S-02、不预填实测值、不伪造 `producer=human`
- 不据 S-05 局部通过产出整项 pass（四类缺一不可）
- 不擅自推翻 R3 方案 A（S-07 路径须人类裁决）
- 不改 `scripts/check-gates.mjs` 的判定逻辑、白名单或适用阶段（C-19）
- 不放宽任何阈值、不改 S/ST/FD/M 编号与目标值

## 相关文件索引

- 判据：`scripts/check-gates.mjs`（G-13 段）
- 演练定义：`docs/稳定性与内存优化方案.md` 第 5 章 S-02 / S-05 / S-07 行
- S-02 包：`docs/evidence/stability/S-02-drill-instructions.md`、`S-02-signoff.md`、`S-02.evidence-skeleton.json`、`scripts/gen-s02-evidence.mjs`
- S-05 原始：`docs/benchmarks/stability/S-05.raw.json`、`docs/evidence/cr63-three-items.md`、`docs/evidence/cr66-plugin-runtime.md`
- S-07 裁决：`docs/evidence/R3-signoff-card.md`、`docs/evidence/cr65-r3-signoff.md`
- 既有证据：`docs/evidence/stability/S-01|S-03|S-04|S-06|S-08.json`、`recovery.log`
