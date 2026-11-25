# CR-63 证据：G-13 剩余三项按裁决分路收口（不伪造通过）

> 批次：CR-63（2026-11-25）。用户指派「剩余 3 项全部完成」，经停问裁决后按三项各自的硬约束分路处理。
> **结论先行：G-13 仍 FAIL 缺 S-02/S-05/S-07，本批不宣称任何一项通过，未改任何判据/阈值/目标值。**

## 裁决与分路

| 项 | 用户裁决 | 本批结果 | 是否产出 pass 证据 |
|---|---|---|---|
| S-02 断电模拟 | 备齐脚本等你签字 | 演练指引 + 空白签字页 + 证据骨架 + 未签拒绝生成器 | **否**（待人工签字） |
| S-07 / R3 | 你先签 R3 我再做 | R3 签字决策卡（方案 A/B/C 后果） | **否**（待人类裁决） |
| S-05 | 测可测部分 + 缺口记档 | 真实窗口长任务采集（含观察器正向对照） | **否**（仅四类之一，其余无被测对象） |

## 一、S-05 可测部分实测（真实 Tauri 桌面窗口 CDP 9222）

- 脚本：`scripts/drill-s05.mjs`；原始数据：`docs/benchmarks/stability/S-05.raw.json`（schema `cr63-s05-partial-v2`）。
- **长任务观察器有效性（关键，避免 CR-59「空集通过」坑）**：注入 `PerformanceObserver('longtask')` 后，先用 `setTimeout` 排一个 180 ms 独立任务阻塞（同步阻塞不会产生 longtask entry），观察器捕获 **1 条 duration=180 ms** 条目，`observer_sanity_check.valid=true`。这证明后续「0 个 >100 ms」是有效观测，不是空转。
- **基线输入**：编辑区 `file-new` 后连续 `Input.insertText` 40 字，输入被接受（字符数 1→40），>100 ms 长任务 **0**。
- **图床故障注入**：`upload_image` 以 `provider=custom` + 不存在命令（`cr63-no-such-uploader`）真实调用 Rust 代码路径，返回错误「无法启动上传器：program not found」；故障后编辑区继续输入 12 字被接受（40→52），>100 ms 长任务 **0**。
- **未覆盖**：插件死循环/超配额、AI 超时/密钥失效、索引损坏三类无被测对象（`uncovered` 如实登记：插件运行时/Worker/配额网关、AI 模块、倒排索引与索引持久化均无实现，PRD 标 F-25～F-31「未开始」）。
- **不产 pass**：S-05 判据要求四类注入源全覆盖且 ST-04=100%，本批只覆盖图床一种（且为上传器不可达子集），故不生成 `S-05.json`。

## 二、S-02 断电演练包（待人工签字）

- 操作指引：`docs/evidence/stability/S-02-drill-instructions.md`（关闭磁盘写缓存 → 隔离 APP_DATA → 保存中物理断电 → 重新上电自检 → ≥8 轮覆盖 W1～W6）。
- 签字页：`docs/evidence/stability/S-02-signoff.md`（状态「未执行/未签字」，签名栏下划线，逐轮记录表 + 汇总判据 + 签署栏）。
- 证据骨架：`docs/evidence/stability/S-02.evidence-skeleton.json`（`verdict=null`、各计数 `null`、`producer=human`；**不是证据**，G-13 不读）。
- 生成器：`scripts/gen-s02-evidence.mjs`——签字页未签时拒绝生成（实测 exit=3，`S-02.json` 未生成）；`producer` 固定 human、无 `--force` 旁路、9 项现场实测参数不允许默认值。
- **不代签**：物理断电与签字是人工保留权限（SQ-04 + C-18），大模型不得代劳。

## 三、S-07 / R3 签字决策卡（待人类裁决）

- 决策卡：`docs/evidence/R3-signoff-card.md`。
- 事实：当前无虚拟滚动（全量渲染、无 `src/editor/`）、IME 守卫有但无组合期压力实测、R3 命中 C-20 停问清单、S0-05 结论留空。
- 方案后果：
  - **A**：M-1 延后、R3 在 V1.0 不成立 → S-07 记 N/A、G-05 的 R3 阻塞消除（待签）。
  - **B**：M-1 属 V1.0 → 先实现块级虚拟化 + IME 冻结卸载 + 真实演练，再出 S-07 证据（跨多 CR、D-4 闸门约束）。
  - **C**：其他（填写）。
- **不代签**：未签前不实现 M-1、不记 pass、不改门禁；`S-07.json` 不存在。

## 门禁状态（如实）

- `G-13`：**FAIL 缺 S-02/S-05/S-07**（三项证据均不存在）。本批未改门禁脚本、未改判据、未放宽阈值、未扩大白名单（C-19）。
- 未越界实现插件/AI/虚拟滚动（C-22）：无 `src/ai`、无 `src/editor/`、`src/plugins` 仍为标记扩展。
- 验证：`node scripts/verify-cr63.mjs`（静态契约 + 反向断言），结果见脚本输出。
