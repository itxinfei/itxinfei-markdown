# CR-59 S-08 泄漏冒烟证据

- 日期：2026-11-24
- 对应条目：S-08（方案 5.4 / 7.2）、M-8（阶段 1 首处接线）、G-13
- 原始测量：`docs/benchmarks/stability/S-08.raw.json`（20 轮逐轮数据，含峰值/关闭后/JS 堆/台账/对象 URL）
- 机械判定：`scripts/gen-stability-evidence.mjs` → `docs/evidence/stability/S-08.json`（`verdict=pass`）
- 复验：`node scripts/verify-cr59.mjs`（静态契约 + 真实窗口动态接线）

## 1. 判据与结论

| # | 判据（方案 7.2） | 阈值 | 实测 | 结论 |
|---|---|---|---|---|
| 1 | 关闭后工作集回落至首次基线 | \|Δ\| ≤ 10% | 基线 215.22 MB → 末轮 215.16 MB，**-0.03%**；预热后最大 219.79 MB（+2.1%） | 通过 |
| 2 | 曲线不单调上升 | 最长严格递增子序列 < 轮次 | LIS **7/20** | 通过 |
| 3 | 生命周期台账 `remaining` | = 0 | 逐轮关闭后 `exportLedger()` 实读，全程 0 | 通过（见 4 节局限） |
| 4 | 对象 URL 台账归零 | live = 0 | 测量期包裹 `createObjectURL`/`revokeObjectURL`：created 0 / revoked 0 / live **0** | 通过（见 4 节局限） |

补充事实：20 轮全部真实打开（每轮正文 250 682 字，夹具 322 572 字符）、全部真实关闭（关闭后正文 0 字）；打开耗时稳定在 2.04～2.22 s，未随轮次劣化。

## 2. 关闭后工作集曲线（MB）

```
轮次  1     2     3     4     5     6     7     8     9    10
     215.22 215.24 217.82 215.51 219.63 216.03 219.73 214.14 219.74 215.88
轮次 11    12    13    14    15    16    17    18    19    20
     219.65 216.39 219.79 216.45 219.52 215.66 218.48 213.66 218.48 215.16
```

曲线在 213.7～219.8 MB 之间锯齿摆动，无趋势项；末轮低于首轮。峰值（打开态）245.7～254.1 MB，低于 `large_doc` 预算 300 MB。

JS 堆（`performance.memory.usedJSHeapSize`）呈典型 GC 锯齿：87.6～270.2 MB 间反复冲高回落，末轮 128.7 MB。**JS 堆的锯齿不代表泄漏**——判据取工作集，工作集稳定说明 V8 回收后页被复用而非持续外扩。

## 3. 方法

1. `pnpm tauri dev` 真实桌面窗口（CDP 9222），非浏览器；
2. 经 `xinfeimd:tree-load` 加载 `docs/benchmarks/tree-fixture/large-corpus`，点行打开 `large-doc.md`；
3. 轮询 `.ProseMirror` 正文长度确认渲染完成，再采「打开态」工作集；
4. 派发 `menu-command: file-new` 关闭文档，静置 1.2 s 后采「关闭后」工作集与 JS 堆；
5. 工作集口径与 `scripts/collect-memory.mjs` 一致（`xinfeimd.exe` + 其直接子 `msedgewebview2.exe` 之和），不另立口径；
6. 先跑 1 轮预热再开始计数，避免冷启动解析成本被算进基线；
7. 判定由 `gen-stability-evidence.mjs` 机械执行，脚本无 `verdict=pass` 入口（C-18）。

## 4. 局限（如实记录，不掩盖）

1. **「关闭」的操作化定义**：0.9.98 无单文档关闭动作，本次以 `file-new`（清空编辑器 + 路径置空）作为关闭语义，写入 `environment.closing_semantics`。若后续引入多标签或真正的关闭入口，需按新语义重跑。
2. **台账判据为空集通过**：`src/core/lifecycle.ts` 在本次改动前**没有任何 `register` 调用点**（M-1～M-4 未实现，架构上文档级资源除编辑器实例外无独立持有者）。本次为 M-8 补上「文档离开时 `dispose(docId)`」真实调用（`useDocument.releaseDoc`，新建/导入/侧栏打开/对话框打开四处），但登记项仍为 0 —— `remaining=0` 是空集结论，**不构成强证据**。M-1～M-4 落地后必须重跑 S-08。
3. **对象 URL 判据同为 0/0**：项目未使用 `createObjectURL`（图片走 Tauri asset 协议与本地落盘），因此「归零」由架构决定而非释放逻辑保证。M-3 `assetRegistry` 落地后本项才具备判别力。
4. 文档字符数 322 572（约 32 万字），**严于**判据的 5 万字；结论对 5 万字文档成立，但不能外推到更大文档。

## 5. 本次同时修正

- `scripts/drill-s08.mjs`（新增）：20 轮真实开关 + 双点采样（打开态/关闭后）+ JS 堆 + 台账 + 对象 URL 探针；支持 `--rounds=N` 冒烟。
- `scripts/gen-stability-evidence.mjs`：新增 S-08 规格，四条判据逐条机械比较；`producer=ci`，`evidence_files` 指向 raw + `recovery.log`。
- `src/composables/useDocument.ts`：新增 `releaseDoc()`，在新建/导入/侧栏打开/对话框打开四处、`applyPath` 之前调用 `dispose(旧 docId)` —— M-8 首次真实接线。
- `src/core/lifecycle.ts`：`exportLedger` 等接口仅在 `import.meta.env.DEV` 下挂 `window.__xinfeiLifecycle`，供 S-08 读快照；生产构建整块移除，不给用户留入口（`pnpm build` 后 `grep -c __xinfeiLifecycle dist/assets/index-*.js` = **0**）。

## 6. 未做（不宣称）

- G-13 仍判 FAIL：S-02（真实断电，需人工签字）、S-05（无插件/AI 场景）、S-06（与 UQ-07 草稿禁令冲突，待裁决）、S-07（依赖 R3 与 M-1）四项未完成。本批只把缺项从 5 降到 4。
- M-1～M-4 的机制实现（虚拟滚动、渲染缓存、图片台账、Worker 池）未做；本批只做 M-8 的关闭接线。
