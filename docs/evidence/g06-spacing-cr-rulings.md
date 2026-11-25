# CR 裁决清单：G-06 非刻度间距（UQ-08）

> 状态：**待人类逐项裁决**。契约 C-20 / UI 规范 UQ-08 规定：非刻度间距（1/2/6/10px）改数值须走 CR，由人类拍板，大模型不得自行决定。
> 背景：`pnpm gates --stage=ui` 实测 G-06 FAIL——裸色值 4 处、非刻度间距 12 处、规范有而 tokens.css 缺 4 个 token。
> 合法刻度（`--sp-scale`）：0 / 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 px。
> 以下 12 处均为 CR-32「侧栏视觉打磨」及后续 CR 引入的**有意微调**（源码有 CR 注释），改成刻度值会改变视觉，故逐项列出当前值、作用、推荐值与影响，请逐项拍板。

## 一、裁决表

| # | 文件:行 | 当前值 | 视觉作用（源码注释 / CR 来源） | 推荐刻度值 | 视觉影响 | 你的裁决 |
|---|---|---|---|---|---|---|
| 1 | `FileTreeNode.vue:107` | `margin: 1px 0` | 树行上下 1px 缝隙，避免行色块完全贴合 | `0` | 行更紧凑，相邻色块贴边 | 待定 |
| 2 | `FileTreePanel.vue:359` | `padding: 4px 8px 10px` 的 `10px` | 面板底部留白（CR-32 左右 8px） | `12px` | 底部多 2px | 待定 |
| 3 | `FileTreePanel.vue:363` | `margin: 6px 8px 0` 的 `6px` | 通知条上边距 | `4px` | 通知条上移 2px | 待定 |
| 4 | `FileTreePanel.vue:364` | `padding: 6px 10px` 的 `6px` | 通知条上下内边距 | `4px` | 通知条变矮 4px | 待定 |
| 5 | `FileTreePanel.vue:364` | `padding: 6px 10px` 的 `10px` | 通知条左右内边距 | `12px` | 通知条左右各多 2px | 待定 |
| 6 | `OutlinePanel.vue:184` | `padding: 6px 8px 10px` 的 `6px` | 面板顶部留白（CR-32 左右 8px） | `4px` | 顶部少 2px | 待定 |
| 7 | `OutlinePanel.vue:184` | `padding: 6px 8px 10px` 的 `10px` | 面板底部留白 | `12px` | 底部多 2px | 待定 |
| 8 | `OutlinePanel.vue:193` | `gap: 1px` | 大纲条目间 1px 分隔 | `0` | 条目贴合，靠行色块区分 | 待定 |
| 9 | `OutlinePanel.vue:200` | `margin: 1px 0` | 大纲项上下 1px（CR-32 左右收进由 panel padding 承担） | `0` | 行更紧凑 | 待定 |
| 10 | `StatusBar.vue:131` | `gap: 2px` | 状态栏工具按钮间距 | `4px` | 按钮间距多 2px | 待定 |
| 11 | `StatusBar.vue:182` | `padding: 2px 6px` 的 `2px` | Git 统计字段上下内边距（CR-45） | `0` | 字段变矮 4px | 待定 |
| 12 | `StatusBar.vue:182` | `padding: 2px 6px` 的 `6px` | Git 统计字段左右内边距 | `4px` | 字段左右各少 2px | 待定 |

## 二、裁决选项说明

- **方案 A（推荐，最小视觉扰动）**：按上表推荐值逐项采纳。1px/2px 归 0（去掉微调，靠色块/边框区分）、6px→4px、10px→12px。整体略紧凑，全部落在刻度。
- **方案 B（保持视觉密度）**：1px→4px、2px→4px、6px→8px、10px→12px。间距整体变大，视觉更松，但完全落在刻度且保留"有间隔"的语义。
- **方案 C（白名单口径）**：不改数值，在 UI 规范登记「控件内部微调」白名单，将这些值列为例外。需你批准规范变更（UQ-08 给的第二条路）。

> 注：契约 C-15 规定所有界面数值必须引用 `var(--token)`。裁决后无论选哪个方案，我都会把最终值提成 token（如 `--sp-tree-row-gap`、`--sp-panel-pad-x`）再在组件引用，而不是在组件里写裸刻度值——这样既过 G-06 又不违反单一事实源。

## 三、裸色值 4 处（无需裁决，按 C-15 提成 token 即可，不改视觉）

| 文件:行 | 当前值 | 处理 |
|---|---|---|
| `PreferencesModal.vue:156` | `rgba(0,0,0,0.25)` | 提为 `--bg-modal-scrim` token（浅/深主题各定义），组件改 `var(--bg-modal-scrim)` |
| `StatusBar.vue:149/154/194` | `var(--item-hover-bg, rgba(0,0,0,0.06))` | 去掉内联 fallback，在 tokens.css 定义 `--item-hover-bg`，组件只写 `var(--item-hover-bg)` |

## 四、规范 token 缺失 4 个（按已成事实裁决同步，需你确认）

- `--ui-titlebar-h`：CR-46 已删除 DOM 标题栏，此 token 已成废弃物 → 建议**从 UI 规范第 1 章删除该行**（与实现一致）。
- `--shadow-divider-bottom/top/right`：CR-39 已改为细边框、删掉这三个阴影 token → 建议**从 UI 规范第 1 章删除该行**（与实现一致）。

> 这两项不是"改数值"，是让规范追认已实施的 CR-39/CR-46 裁决，保持 G-06 的 token 名集合一致。请确认是否同意删除规范中的废弃 token 行。

## 五、你的裁决（请填写）

- 12 处间距：方案 A / B / C / 逐项指定（请注明编号）：________
- 废弃 token 删除（--ui-titlebar-h、--shadow-divider-*）：同意 / 不同意：________
