# CR-58 证据：数据不丢内核（D-16 原子写入状态机 + journal + 启动自检）

- 日期：2026-11-24
- 关联：CR-58（PRD v1.46 → v1.47；`docs/稳定性与内存优化方案.md` 第 4/5 章落地）；用户指派「直接做 G-13」
- 环境：Tauri 2；S-01/S-03 用 `src-tauri/target/debug/xinfeimd.exe` + 隔离应用数据目录；S-04 用真实桌面窗口（CDP 9222）
- 产物：`scripts/drill-s01.mjs`、`scripts/drill-s03.mjs`、`scripts/drill-s04.mjs`、`scripts/gen-stability-evidence.mjs`、`scripts/verify-cr58.mjs`、`docs/benchmarks/stability/S-0*.raw.json`、`docs/evidence/stability/S-0*.json` + `recovery.log`

## 1. 起点：G-13 为什么不是「补几个证据文件」能过的

G-13 要求 8 条注入演练（S-01～S-08）都有证据，而证据必须由真实演练产出、`producer` ∈ {ci, human}、禁止 agent 自证（C-18 / D-22）。核查发现**机制一条都没实现**：

| 项 | 改前状态 |
|---|---|
| 写盘 | `fs::write(tmp)` + `fs::rename`——无 fsync（文件与目录都不同步，断电会丢）、无 journal、无 `.bak` |
| 崩溃恢复 | 全仓库无 `recovery` 实现，`recovery.log` 无产生者 |
| 草稿 | `useDocument.ts` 明确「不存未保存草稿，不做草稿恢复」（UQ-07） |
| M-1～M-10 | 全部标注在阶段 1/2/3，未实现 |

## 2. 本批实现（对齐方案 4.2 / 4.3 / 5.1 的 1/2/3/8 步）

新增 `src-tauri/src/stability.rs`，唯一写盘出口改为走状态机：

```
登记目录 → 写 tmp（半截可注入） → fsync 文件 → journal(pending) + fsync
→ .bak 备份旧版 → rename → 目录 fsync → 删除 journal
```

- **journal 集中目录** `<appData>/journal/<txn>.json`，不污染用户文档目录；
- **启动自检**在菜单构建前跑完：扫 journal → W 窗口判定前滚/清账 → 清孤儿 tmp → 写 `recovery.log`；
- **注入点** `XINFEIMD_CRASH_AT=W1..W6`，仅演练使用，正常运行不读；
- **演练入口** `XINFEIMD_DRILL_SAVE/READ/CONTENT/EXIT/RECOVER_ONLY` + `XINFEIMD_DRILL_APP_DATA`（隔离应用数据），不设环境变量时一行都不执行。

### 两个实测发现的真实缺陷（都是本批修掉的）

1. **W1/W2 的孤儿 tmp 清不掉**：首版把目录登记放在保存成功之后，W1/W2 崩在 journal 落盘前 → 启动自检不知道去哪个目录找 `.tmp`，首轮演练 18 次里 6 次残留。改为**写 tmp 之前**就登记目录，复跑残留 0。
2. **演练隔离是假的**：`APPDATA` 环境变量对 Rust 的 `dirs` 无效（走系统 API），18 轮事务其实写进了用户真实应用数据目录。改为 `XINFEIMD_DRILL_APP_DATA` 显式覆盖，并清理了被误写的真实目录。

### 顺带补完的两处 S-03/S-04 前置能力

- **保存失败要有提示**（E-03「明确提示、不崩溃、不改文件」）：原 `saveFile` 失败只 `console.error`，用户看不到。改为经状态栏通道 `xinfeimd:notice` 提示。
- **外部变更三选一**（E-02）：原实现发现冲突只「跳过保存」并显示状态栏文案，没有选择入口。新增 `ConflictDialog.vue`：采用磁盘版本 / 另存为新文件 / 保留本地并覆盖 / 稍后决定，四条分支各自显式触发，`saveFile` 仍只负责「发现并停下」。

## 3. S-01：18 轮强杀，实测与 4.3 表逐窗吻合

| 窗口 | 崩溃后磁盘 | 自检动作 | 实际结果（×3） |
|---|---|---|---|
| W1 | V0 + 半截 tmp，无 journal | 删孤儿 tmp | V0，tmp 0 / journal 0 |
| W2 | V0 + 完整 tmp，无 journal | 删孤儿 tmp | V0，tmp 0 / journal 0 |
| W3 | V0 + tmp + journal | **前滚** | V1，tmp 0 / journal 0 |
| W4 | V1 + journal | 校验后清账 | V1，tmp 0 / journal 0 |
| W5 | V1 + journal | 校验后清账 | V1，tmp 0 / journal 0 |
| W6 | V1 + journal | 校验后清账 | V1，tmp 0 / journal 0 |

```
半截文件 0 次；自检后残留 0 次；恢复为 V1 12 次 / V0 6 次
```

ST-01 = 0。写盘过程中任何时刻掉电，磁盘上始终是「旧完整版」或「新完整版」。

## 4. S-03：四类异常全部满足「明确提示、不崩溃、不改文件」

| 场景 | 结果 |
|---|---|
| 只读目录（icacls deny W） | 保存失败入 recovery.log，原文件字节不变，退出码正常 |
| 只读目标文件（attrib +R） | rename 失败→journal 留下→自检清理，原文件不变，残留 0 |
| 文件被删后再次保存 | 重建完整内容（不丢用户输入） |
| GBK 编码文件 | `read_text_file` 报错，字节不变（不静默改写） |
| Pandoc 缺失 | 本机实测缺失，`pandoc_available=false`，导出菜单禁用（CR-53 覆盖） |

## 5. S-04：三选一 10/10

- 外部改 + 本地脏 → 保存**停下并弹窗**，磁盘未被写（不静默覆盖）；
- 采用磁盘版本 → 编辑器换成磁盘内容，磁盘不变；
- 保留本地并覆盖 → 磁盘变成本地内容；
- 稍后决定 → 双方都不动；
- 只读文件保存失败 → 状态栏「保存失败：替换目标文件失败: 拒绝访问」，字节不变。

## 6. G-13 现状：仍 FAIL，但缺项从 8 条降到 5 条

```
改前  S-01…S-08 证据缺失 + recovery.log 缺失（9 项）
改后  S-02 / S-05 / S-06 / S-07 / S-08 证据缺失（5 项）
```

剩下的每一项都有明确原因，不是没做：

| 项 | 阻塞原因 |
|---|---|
| S-02 断电台架 | 需真实断电环境（SQ-04），方案本身标注「需真实环境 + 人工签字」 |
| S-05 插件/AI 异常 | 项目尚无插件 Worker / AI 适配层 / 索引（M-4/M-10 属阶段 2/3），场景无从注入 |
| S-06 WebView 崩溃草稿恢复 | 与 UQ-07「不存未保存草稿」直接冲突，需用户裁决后才可写 |
| S-07 IME + 虚拟滚动 | 依赖 R3 结论与 M-1（`virtualViewport.ts`，阶段 1），均未启动 |
| S-08 5 万字开关 20 次 | 可做，本批未排入；判据是内存回落 ±10%，与 G-15 采集链路同源 |

## 7. 明确没做的部分（不假装完成）

方案 5.1 的**第 4～7 步**（哈希校验、草稿读取、恢复面板四候选、用户确认前不写盘 + 撤销栈初始态）本批未实现——它们依赖恢复面板 UI 与草稿机制，而草稿机制与 UQ-07 冲突待裁决。当前策略是「能前滚就前滚（保留最新内容），否则回滚到旧完整版」，不弹面板，符合「数据不丢优先于可用性」（D-16）。
