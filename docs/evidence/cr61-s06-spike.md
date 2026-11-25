# CR-61 S-06 恢复时延 spike 证据（ST-05 / SQ-02 前置技术验证）

- 日期：2026-11-24
- 对应条目：S-06（方案 5.4）、FD-02（故障域）、ST-05（指标）、SQ-02（待决项）、G-13
- 原始测量：`docs/benchmarks/stability/S-06-spike-{a,b,force}.json` + 逐事件日志 `S-06-spike{,-b,-force}.log`
- 测量脚本：`scripts/drill-s06-spike.mjs`；探针实现：`src-tauri/src/spike.rs`（仅 debug 编译）
- 结论性质：**spike，不是 S-06 实现**。S-06 仍无证据，G-13 仍 FAIL

## 1. 要回答的问题

方案 5.4 给 S-06 的前置技术验证留了两条候选路径：

- **A**：依赖 WebView2 runtime 在渲染进程崩溃后自行重载页面，前端起来后读草稿
- **B**：JS 心跳 + Rust watchdog 超时 → 主动 `reload()`

ST-05 的定义（方案 2 章）：**「从崩溃被检测到编辑区重新可输入的墙钟时间」**，取 10 次中位数，`≤3 s [目标]`，不含用户选择恢复版本的时间。

因此 spike 要量三件事：A 到底会不会自己回来；B 能不能救回来；B 从「检测到」到「能打字」多久。

## 2. 环境与方法

| 项 | 取值 |
|---|---|
| 平台 | Windows，Tauri 2.12.5 / wry 0.57.2（debug 构建，`pnpm tauri dev`） |
| 崩溃注入 | `taskkill /F /PID` 命中唯一的 `msedgewebview2.exe --type=renderer`（每轮重新枚举，PID 每轮都变） |
| 测量通道 | 真实桌面窗口 CDP 9222（前端侧）+ 进程表（Rust 侧）+ 三源 epoch 时间轴 |
| 语料 | `docs/benchmarks/tree-fixture/large-corpus/large-doc.md`，正文 250 682 字 |
| 心跳 | 前端 500 ms `invoke`；watchdog 阈值 2000 ms（`XINFEIMD_SPIKE_WATCHDOG_MS`） |
| 「可输入」判据 | CDP `Input.insertText` 真实按键被 ProseMirror 接受（正文长度 +1），不是「元素存在」就算 |

时间轴三源（都以 epoch ms 记，避免跨进程时钟错位）：脚本侧 `t_kill` / `t_input`；Rust 侧 `watchdog_fire` / `reload_call_ok` / `boot`；前端侧 `editor_ready`（`.ProseMirror` 挂载）。

## 3. 路径 A：runtime 自动重载 —— 不可行

三次独立观察，**零恢复**：

| 观察 | 注入 | 等待 | 结果 |
|---|---|---|---|
| 1（一次性探针，未留日志） | 杀渲染进程 19276 | 20 s | 无 boot、无新渲染进程；CDP 页面目标仍在但 `Runtime.evaluate` 永远不返回 |
| 2（脚本 run#1） | 杀渲染进程 21604 | 20 s（脚本上限）+ 续观 40 s = **60 s** | 日志停在崩溃前两条；`xinfeimd.exe` 存活 |
| 3（脚本 run#2，日志 `S-06-spike-a.log`） | 杀渲染进程 21664 | 20 s + 续观 42 s = **62 s** | 日志共 **2 行**、止于崩溃前；`xinfeimd.exe` 存活、窗口标题仍为 `large-doc.md`、`Responding=True`、`--type=renderer` 计数 **0**、`msedgewebview2.exe` 总数 5（browser/gpu/utility/crashpad） |

第 3 次的进程表快照就是 FD-02 描述的状态：**壳在、标题在、窗口响应、渲染进程没了、编辑区不可输入**，而且 62 秒过去没有任何自愈迹象。**WebView2 不会自己重载页面**，所以 A 不能作为恢复机制——它只在「runtime 恰好会重启渲染进程」的假设下成立，而实测这个假设不成立。

补充：B 的 10 轮里 watchdog 每轮都触发了（若 runtime 自己重载过，心跳会先恢复、watchdog 不会触发），这是 A 不发生另外 10 次旁证。

## 4. 路径 B：心跳 + watchdog → 主动 reload —— 可行

10 轮全部恢复，且每轮恢复后真实按键都被接受：

| 轮 | 检测 ms | reload→boot | 其中渲染进程重建 | 其中 JS 装载 | boot→编辑区 | ST-05 ms | 中断 ms | 真实按键 |
|---|---|---|---|---|---|---|---|---|
| 1 | 1486 | 2041 | 1106 | 935 | 6 | 2191 | 3677 | ✓ |
| 2 | 1382 | 1973 | 1128 | 845 | 8 | 2115 | 3497 | ✓ |
| 3 | 1423 | 1957 | 1134 | 823 | 4 | 2105 | 3528 | ✓ |
| 4 | 1395 | 1964 | 1171 | 793 | 7 | 2115 | 3510 | ✓ |
| 5 | 1430 | 2043 | 1143 | 900 | 12 | 2199 | 3629 | ✓ |
| 6 | 1429 | 1952 | 1167 | 785 | 7 | 2088 | 3517 | ✓ |
| 7 | 1429 | 1954 | 1157 | 797 | 8 | 2098 | 3527 | ✓ |
| 8 | 1423 | 1952 | 1134 | 818 | 10 | 2111 | 3534 | ✓ |
| 9 | 1409 | 2137 | 1118 | 1019 | 10 | 2285 | 3694 | ✓ |
| 10 | 1406 | 1943 | 1148 | 795 | 6 | 2074 | 3480 | ✓ |

| 量 | min | 中位数 | max |
|---|---|---|---|
| 检测（杀 → watchdog 判定失联） | 1382 | **1423** | 1486 |
| reload → boot | 1943 | **1961** | 2137 |
| 　└ 渲染进程重建（reload 调用 → navigationStart） | 1106 | **1139** | 1171 |
| 　└ JS 装载（navigationStart → 前端上报 boot） | 785 | **821** | 1019 |
| boot → 编辑区挂载 | 4 | **8** | 12 |
| **ST-05：检测 → 可输入** | 2074 | **2113** | 2285 |
| 中断（杀 → 可输入，用户实际感知） | 3480 | **3528** | 3694 |

对照：健康页强制 reload（`spike_force_reload`，3 轮）命令 → 可输入 960 / 1293 / 1041 ms，其中渲染进程重建仅 38 / 683 / 651 ms。**渲染进程已死时重建要多付 ~0.5～1.1 s**，这是崩溃恢复的固有成本，不是实现问题。

### 检测延时的构成

`stale_ms` 实测 2009～2047（阈值 2000 + 50 ms 轮询粒度），而「杀进程 → 触发」只有 1382～1486 ms，差的 550～660 ms 是「最后一次心跳到杀进程」的相位。即心跳真实节拍 520～660 ms（500 ms 定时器 + IPC 开销），所以检测延时天然落在 `2000 − (0～660) = 1.35～2.0 s`。

## 5. 结论

1. **A 否掉**：60 s 内零恢复，不能依赖 runtime 自愈。
2. **B 成立**：10/10 恢复，恢复后真实按键可用。
3. **ST-05 按定义达标**：检测 → 可输入中位数 **2113 ms**，最大 2285 ms，`≤3 s` 有余量（此口径不含检测本身）。
4. **但用户实际感知的中断是 3.53 s**（崩溃 → 能打字），超过 3 s。这是「ST-05 从检测起算」这一定义造成的口径差，不是测量作弊——定义原文如此，只是它度量的是「检测之后的恢复」而非「用户等多久」。
5. **草稿未实现，S-06 判据「草稿内容完整」不成立**：恢复后编辑区只有 188 字（崩溃前 250 682 字）。落盘草稿属 D-34 的实现范围，本 spike 不做。

## 6. 踩到的两个真缺陷（后续实现必须带上）

1. **watchdog 武装时机**：首版在 `start_watchdog` 里先把「最后心跳时间」置为当前时刻，导致冷启动时页面还没装载完（首次启动 boot 在 1.69 s）就被判失联并自 reload 一次（日志 `watchdog_fire stale_ms=2041 fire=1` 早于任何心跳）。改为 **`LAST_HB=0` 表示未武装、收到第一次心跳才武装** 后不再误触发。生产实现必须沿用这条。
2. **测量脚本的 boot 判定**：用 `boots` 计数与日志 `boot` 行数比较，跨进程启动的日志会错位，第一版把「已恢复」误判成「未恢复」（日志明确有 `reload_call_ok` + `boot`）。改为「只看崩溃之后是否出现新的 `boot` 事件」。

## 7. 局限（不掩盖）

1. **dev 构建**：`reload → boot` 的 JS 装载段（785～1019 ms）含 Vite dev server 的模块加载，生产包应当更快，但**未实测**。release 构建（opt-level=z + LTO）编译约 55 min，本批未做；S-06 正式实现后必须在发布构建上复测 ST-05，不得用 dev 数字代替发布结论。
2. **单机、单次会话**：10 轮在同一进程内连续进行，未覆盖「长时间运行后内存压力下重建更慢」的情形。
3. **草稿恢复未计入**：未来草稿写盘（30 s / 500 字）与恢复面板会再加时间，ST-05 的「可输入」若定义为「草稿已载入且可编辑」，实际值会比 2.11 s 高。
4. **watchdog 误判风险未量化**：主线程被长任务阻塞（如打开 250 682 字文档，实测阻塞约 2 s）时心跳会停，2 s 阈值已贴边；若把阈值调小（如 1 s），长任务期间会误判并 reload，反而丢状态。这一点约束了「靠调小阈值压缩感知中断」的空间。

## 8. 复现

```bash
# 路径 A（无 watchdog）：启动时不设 XINFEIMD_SPIKE_WATCHDOG
WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 \
XINFEIMD_SPIKE_LOG='<abs>\S-06-spike.log' pnpm tauri dev
node scripts/drill-s06-spike.mjs --path=a --rounds=1 --recover-timeout=20000

# 路径 B（心跳 + watchdog）
XINFEIMD_SPIKE_LOG='<abs>\S-06-spike-b.log' XINFEIMD_SPIKE_WATCHDOG=1 XINFEIMD_SPIKE_WATCHDOG_MS=2000 pnpm tauri dev
XINFEIMD_SPIKE_LOG='<abs>\S-06-spike-b.log' node scripts/drill-s06-spike.mjs --path=b --rounds=10

# B 的机械成本下限（健康页强制 reload）
XINFEIMD_SPIKE_LOG='<abs>\S-06-spike-force.log' node scripts/drill-s06-spike.mjs --path=force --rounds=3
```

## 9. 对 S-06 实现的约束（据本 spike）

1. 恢复机制只能是 B：主动 `reload()`（或等价的重建），不要等 runtime。
2. watchdog 必须在收到第一次心跳后才武装；重新装载后同样重新武装。
3. 心跳阈值 ≤ 1 s 不可取（长任务阻塞会误判），保持 2 s 量级；要压缩感知中断只能压缩检测相位或重建耗时，不能靠调小阈值。
4. `reload()` 之后 WebView2 重建渲染进程约占 1.1 s，属固有成本；恢复面板与草稿载入的时间必须叠加计算，别指望 ST-05 的 2.11 s 余量能吸收。
5. ST-05 的「可输入」若包含草稿载入，需在实现后重新定义观测点并复测，不能沿用本次的「编辑区挂载后可打字」。
