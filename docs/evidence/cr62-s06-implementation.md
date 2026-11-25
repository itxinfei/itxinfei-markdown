# CR-62 · S-06 实现证据（渲染进程崩溃 → 草稿恢复）

## 结论

S-06 在真实桌面窗口（Tauri dev + CDP 9222，隔离 `XINFEIMD_DRILL_APP_DATA`）跑通 10/10：
杀掉 WebView2 渲染进程 → `ProcessFailed` 事件即时检测 → `reload()` → 编辑区重新可输入 →
恢复面板出现 → 点「恢复草稿」→ 600 字标记文本完整回到编辑器 → 草稿清理干净（残留 0）。
证据 `docs/evidence/stability/S-06.json` 由 `gen-stability-evidence.mjs` 机械判定生成，
`verdict=pass`，`producer=ci`，`produced_at` 取自原始测量的真实写入时间。

## 实现构成

| 模块 | 文件 | 职责 |
|---|---|---|
| 崩溃检测与重载 | `src-tauri/src/crashguard.rs` | 经 `with_webview` 拿 `ICoreWebView2Controller`，注册原生 `ProcessFailed`；只认 `RENDER_PROCESS_EXITED` / `FRAME_RENDER_PROCESS_EXITED` 两类致命 kind，卡顿类只记日志不重载；重载走独立线程延后 50 ms，避开 COM 回调重入 |
| 草稿落盘 | `src-tauri/src/drafts.rs` | `<appData>/drafts/<docId>.draft`；全文 + 元数据（docId / path / 字数 / 磁盘 mtime / 磁盘哈希 / savedAt）；复用 `stability::write_atomic_quiet`（硬约束 6 唯一写盘出口）；docId 只收 16 位十六进制挡路径穿越；7 天 TTL 清理连同 `.bak`/`.tmp` 残留 |
| 写入策略 | `src/composables/useDraft.ts` | 30 s 或 500 字增量取先到（沿用方案 4.4 既有值，不新增数值）；切文档/失焦/退出三类补写点；只对有路径且 dirty 的文档写；草稿开关 `xinfeimd-crash-draft` 默认开启 |
| 恢复面板 | `src/components/RecoveryPanel.vue` | 四候选（恢复草稿 / 用磁盘版本 / 丢弃草稿 / 稍后决定）；明示「只放回编辑器，不自动写盘」；草稿年龄只显示分钟/小时/天，避免时区与时钟差干扰 |
| 装配 | `src/App.vue`、`src-tauri/src/lib.rs` | 启动时先 `drafts::sweep` 再装守卫；`refreshDrafts` 在挂载与重载后拉起面板；四个 Rust 命令注册进 `invoke_handler` |

不写草稿的边界：**无路径的新文档**没有 docId，也没有「磁盘版本」可作参照，恢复语义不成立——
这类文档崩溃后不产生草稿（限制随 CR 卡登记）。草稿开关关闭时 S-06 判 N/A，不判 fail。

## 实测数据（10 轮）

| 判据 | 阈值 | 实测 |
|---|---|---|
| ST-05：检测→编辑区可输入 | ≤ 3000 ms | 中位 **868 ms** / 最大 **916 ms** |
| 草稿落盘 | 10/10 | 10/10（每轮输入 600 字命中 500 字阈值） |
| 崩溃后真实按键被接受 | 10/10 | 10/10（CDP `Input.insertText` 后正文 +1 才算） |
| 内容完整恢复 | 10/10 | 10/10（恢复后正文含本轮 `DRAFT-MARK-NN` 标记，字符数 = 崩溃前 + 600） |
| 恢复后草稿清理 | 0 残留 | 10/10 均为 0 |
| 检测→重载 | 即时 | 53–72 ms（事件回调，非轮询） |

逐轮 ST-05：874 / 624 / 878 / 844 / 857 / 888 / 848 / 916 / 916 / 888 ms。
文档规模：磁盘 md 329074 字符（含 Markdown 语法标记），编辑器纯文本 250682 字符，
恢复后 251282 字符（+600）。两者口径已分别写入 `setup.disk_chars_note` 与证据 measured，
避免把「磁盘字节/字符数」误当成「编辑器文本字符数」。

## 口径差：用户实际等待超过 3 s（如实登记，不改判据）

ST-05 按方案 2 章定义从「崩溃被**检测到**」起算，判据 ≤3 s，实测达标。
但用户实际感知的中断是「杀进程 → 可以打字」：逐轮
3512 / 3580 / 3835 / 3803 / 3827 / 3839 / 3821 / 3868 / 3850 / 3844 ms，
中位约 **3.84 s**，超过 3 s。其中「杀 → 检测」本机本批 2.9–3.0 s，
包含 `taskkill` 子进程启动 + WebView2 事件回调开销，不是应用逻辑耗时；
检测之后的恢复链路（0.6–0.9 s）才是应用可控部分。

这与 CR-61 spike 登记的口径差一致（spike 阶段端到端中位 3528 ms）。
**未改 ST-05 目标值、未改判据、未换更宽松口径**，仅把事实写进证据 note。
若产品上要求「用户等待 ≤3 s」，须走独立 CR 裁决，不能在本批悄悄达标。

## 与 CR-61 spike 的差异

CR-61 测的是 B 路径原型（JS 500 ms 心跳 + Rust 2 s watchdog → `reload()`），
ST-05 检测→可输入中位 2113 ms。CR-62 改用原生 `ProcessFailed` 事件后，
检测从 watchdog 的 ~1.4 s 降到即时（53–72 ms 内就发起重载），ST-05 中位降到 868 ms。
这是实现路径优化的结果，不是放宽口径或改判据。

## 诚实边界

- 本批是 **dev 构建**：JS 装载含 Vite 模块加载；release 构建未复测（LTO 编译约 55 min 且与 dev 抢 target 锁）。不拿 dev 数字冒充发布结论。
- 崩溃注入用 `taskkill /F` 杀渲染进程，等价于 FD-02 的进程退出场景；未覆盖 GPU 进程崩溃与渲染进程卡死（卡顿类按设计不重载）。
- G-13 仍 FAIL，缺 S-02（真实断电，需人工签字）/ S-05（无插件/AI 场景）/ S-07（依赖 R3 与 M-1）。S-06 通过不等于 G-13 通过。
- 恢复面板只把内容放回编辑器，**不自动写盘**（5.1 第 6 步口径），用户需手动保存才落盘。
