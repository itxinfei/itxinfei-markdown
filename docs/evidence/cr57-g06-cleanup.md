# CR-57 证据：G-06 欠账清零（12 处非刻度间距 + 4 处裸色值 + 规范/实现漂移）

- 日期：2026-11-24
- 关联：CR-57（PRD v1.45 → v1.46；UI 规范 v1.5 → v1.6）；用户指派「G-06 那 12 处非刻度间距也一起放大，G-05 和 G-08 先别动」
- 环境：Tauri 2 真实桌面窗口（`pnpm tauri dev --remote-debugging-port=9222`），CDP 直连，非浏览器预览
- 产物：`scripts/verify-cr57.mjs`、`docs/benchmarks/ui-contrast/ui-cr57-verification.json`、`ui-cr57-sidebar-rows.png`

## 1. 起点：G-06 为什么是 FAIL

G-06 没有基线容差——`裸色值 0、非刻度间距 0、token 名一致` 三条全满足才 PASS。改动前的实测：

```
[G-06] FAIL  裸色值 4 处（例: PreferencesModal.vue:481 rgba(）
             非刻度间距 12 处（例: FileTreeNode.vue:107 1px）
             规范有而 tokens.css 缺: --ui-titlebar-h,
               --shadow-divider-bottom, --shadow-divider-top, --shadow-divider-right
```

## 2. 12 处非刻度间距：收敛到既有 token，1px 行间隙直接移除

| 位置 | 原值 | 改法 | 依据 |
|---|---|---|---|
| `FileTreePanel.vue:359` `.file-tree` | `padding: 4px 8px 10px` | `4 → --sp-row-pad-y`、`10 → --sp-btn-pad-x` | 已有 token，值不变 |
| `FileTreePanel.vue:363` `.file-notice` | `margin: 6px 8px 0` | `6 → --sp-panel-pad-y` | 同上 |
| `FileTreePanel.vue:364` `.file-notice` | `padding: 6px 10px` | `--sp-panel-pad-y --sp-btn-pad-x` | 同上 |
| `OutlinePanel.vue:184` `.outline-panel` | `padding: 6px 8px 10px` | 同 file-tree | 同上 |
| `StatusBar.vue:131` `.status-tools` | `gap: 2px` | `--sp-actions-gap` | 同上 |
| `StatusBar.vue:182` `.status-git` | `padding: 2px 6px` | `--sp-actions-gap --sp-actions-pad-x` | 同上 |
| `FileTreeNode.vue:107` `.tree-row` | `margin: 1px 0` | **移除** | 0.9.98 文件树为连续行，行间本无间隙 |
| `OutlinePanel.vue:193` `.outline-list` | `gap: 1px` | **移除** | 同上 |
| `OutlinePanel.vue:200` `.outline-item` | `margin: 1px 0` | **移除** | 同上 |

**为什么 1px 不抬到 4px**：刻度里最小非零值是 4px。若按「凑到刻度」把 1px 抬成 4px，文件树每行会多 6px（上下各 3px），22px 紧凑行会被撑稀，与 0.9.98 的观感相反。实测确认移除后行高仍 27.5px（`min-height:22px` + 上下 `--sp-row-pad-y`），相邻行间隙 0，2 倍放大下 hover 色块独立不成片。

## 3. 4 处裸色值：两处是真 bug

| 位置 | 原写法 | 改法 | 说明 |
|---|---|---|---|
| `PreferencesModal.vue:481` `.prefs-mask` | `rgba(0,0,0,.25)` | `var(--bg-mask)` | 新增 token（浅深共用），色值不变 |
| `StatusBar.vue:149/154/194` | `var(--item-hover-bg, rgba(0,0,0,.06))` | `var(--bg-sidebar-hover)` | **`--item-hover-bg` 从未在 tokens.css 定义**，兜底裸 rgba 一直在生效；改用 0.9.98 实测校准的 `--item-hover-bg-color` 对应 token |

状态栏 hover 实测底色 `rgba(229, 229, 229, 0.59)` = `--bg-sidebar-hover`（真实鼠标 `Input.dispatchMouseEvent` 移入取值，非 forcePseudoState——Tauri CDP 下该命令不返回）。

## 4. 规范有而实现缺的 4 个 token

- `--shadow-divider-bottom/top/right`：CR-28 在 1.4 表登记，tokens.css 从未定义。本批按登记值补 `[目标]` 定义（浅 `0 1px 5px rgba(0,0,0,.06)` / `0 -1px 5px .06` / `2px 0 6px .05`，深色同名低亮度 `0.4/0.4/0.35`），与同批登记的 `--shadow-panel` 对称。
- `--ui-titlebar-h`：CR-46 移除 DOM 标题栏时已在 tokens.css 留注释占位，但规范 1.1 表仍登记 20px。本批从规范表移除并保留一句说明，tokens.css 注释不动。

## 5. 顺带修的三处规范/实现值漂移

G-06 只比对 token 名，不比对值，所以这三处漂移一直没被发现——但它们直接破坏「tokens.css 是单一事实源」：

| token | 规范原值 | tokens.css | 处理 |
|---|---|---|---|
| `--ui-statusbar-h` | 26px `[目标]` | 30px `[已校准 0.9.48]` | 规范改 30px，标 `[已校准 0.9.98]` |
| `--ui-content-pad-top` | 30px | 20px | 规范改 20px（`#write{padding:20px 30px}`） |
| `--ui-content-pad-bottom` | 70px | 100px | 规范改 100px（`github.css` 覆盖 `base.css` 的 70px） |

`verify-cr57` 新增一条静态断言：解析规范 1.1 表与 tokens.css，逐条比对 px 值，**零漂移**才算过。

## 6. 验证结果

`node scripts/verify-cr57.mjs`（真实桌面窗口）**15/15 PASS**：

```
PASS 静态：组件侧裸色值 0 处
PASS 静态：组件侧非刻度间距 0 处
PASS 静态：--bg-mask 已定义
PASS 静态：--shadow-divider-* 浅深各一套（共 6 处）
PASS 静态：规范 1.1 表 token 值与 tokens.css 一致（零漂移）
PASS 静态：规范不再登记已废弃的 titlebar 高度 token
PASS 静态：状态栏按钮无 --item-hover-bg 兜底写法
PASS 动态：文件树相邻行零间隙（count=9, maxGap=0, 行高 27.5 等高）
PASS 动态：文件树行高不塌（≥22px）
PASS 动态：大纲相邻行零间隙（count=151, maxGap=0）
PASS 动态：状态栏工具栏 gap = 2px
PASS 动态：状态栏 Git 按钮 padding = 2px 6px
PASS 动态：状态栏按钮 hover 底色 = --bg-sidebar-hover
PASS 动态：偏好遮罩底色 = rgba(0, 0, 0, 0.25)
PASS 动态：编辑区内容仍光学居中（CR-55 不回归，左右各 50）
```

回归：cr28 11/11、cr30 16/16、cr31 6/6、cr41 7/7、cr42 10/10、cr43 6/6、cr44 15/15、cr45 11/11、cr50 11/11、cr51 30/30、cr52 23/23、cr53 21/21、cr56 40/40。

`cr34 8/9` 为**既有遗留**：HEAD 里 `ui-cr34-verification.json` 记录同一 FAIL（断言把整张菜单 28 项当 7 项剪贴板簇比对），本批未触碰菜单，不属本批回归。

## 7. 门禁变化

```
改前  release: PASS 10 / FAIL 2 / BLOCK 3   （G-06 FAIL、G-13 FAIL）
改后  release: PASS 11 / FAIL 1 / BLOCK 3   （G-06 PASS，仅 G-13 仍 FAIL）
```

G-05 / G-08 / G-12 维持 BLOCK——用户明确「先别动，我签字了再推」，本批未碰。
