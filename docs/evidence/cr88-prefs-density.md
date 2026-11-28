# CR-88 偏好设置密度优化

- 日期：2026-11-28
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780；CDP `:9333`（dev 端口，`TAURI_CDP_PORT` 覆盖）
- 命令：`node scripts/verify-cr88.mjs`，回归 `node scripts/verify-cr84.mjs`
- 结论：**CR-88 5/5 pass**；CR-84 回归 **7/7 pass**。

## 1. 根因（按 triage 找三步，只改密度）

1. **双重 24px 留白**：内容区 `padding 24` 与分组间距 `gap 24` 叠加，短页像被“撑开”。
2. **行高与控件不同步**：导航行 32px，而选项 / 开关 / 输入统一 28px，侧栏比右侧控件松一档。
3. **固定 540px 高度**：编辑 / 图片页只有 300 多像素内容，底部会留出整块空白。按用户最终要求**保留固定 540px**（切页不跳高），只压缩内部密度，不再改为自适应高度。

间距只取 4/8/12/16/24/32 刻度，未改字号、颜色、圆角与信息架构。

## 2. 改动

### 令牌（`src/styles/tokens.css`）

- 新增 `--ui-prefs-pad: 16px`：偏好内容区、页眉/页脚横向内边距，同时作为组间距。
- 新增 `--ui-prefs-chrome-pad-y: 8px`：页眉/页脚纵向内边距。
- 面板宽度 760、导航 176、标签列 160、固定高度 540 均保持不变。

### 组件（`src/components/PreferencesModal.vue`）

- `.prefs-dialog`：保留 `height: min(var(--ui-prefs-h), calc(100vh - 64px))`，五页统一 540px。
- `.prefs-body`：padding `24 → 16`、gap `24 → 16`。
- `.prefs-header` / `.prefs-footer`：纵向 `12 → 8`，横向 `24 → 16`。
- `.prefs-nav`：padding 收到 8px；`.prefs-nav-item` 行高 `32 → 28`，与控件同一档。
- `.prefs-group--row` 与 `.prefs-field`：标签列到控件列 `16 → 12`；`prefs-options--indent`、`prefs-hint--field` 同步用 12，避免 4px 错位。
- `.prefs-option` 横向 padding `12 → 10`（`--sp-btn-pad-x`）。
- `.prefs-css-input` 最小高度 `96 → 80`（`calc(var(--ui-prefs-pad) * 5)`）。

### 验证脚本

- `scripts/verify-cr84.mjs`：CDP 端口改为 `TAURI_CDP_PORT` 可覆盖（默认 9222）；GEO 仍断言 `760×540`。
- 新增 `scripts/verify-cr88.mjs`：5 条断言，输出 `ui-cr88-verification.json` 与 2 张 2x 截图。

## 3. 真实窗口实测

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| 密度取值 | body pad/gap 16，nav 28，列距 12，CSS 框 80，页眉/页脚 8/16 | pass |
| 五页高度 | 外观 / 编辑 / 导出 / 图片 / 插件均 540，居中偏差 0 | pass |
| 短页不滚动 | 外观 / 编辑 / 图片均 `448/448`（内容不足一屏，底部留白保留） | pass |
| 长页仍滚动 | 导出 2302/448、插件 543/448 | pass |
| 标签列 | 40 行均 160px | pass |

CR-84 回归：面板 760×540、居中偏差 0；160px 标签列 40 行；11 行控件左边界 `x=585`、`spread=0`；外观页 `448/448`；切页回顶；说明行高 18px；深色可读。

## 4. 效果口径

- 间距密度提高：内容区/页眉/页脚/导航/列距均收紧一档。
- 面板高度保持 540：切页不跳高；图片与安全页底部仍保留固定高度带来的空白，这是按用户要求接受的代价。
- 未改宽度、导航宽度、160px 标签列、5 个分类和任何偏好读写逻辑。

## 5. 已知边界

1. **图片 / 编辑短页底部留白仍在**：固定 540px 的必然结果；不再用自适应高度消除它。
2. 导出页本身有 2302px 内容，540px 封顶后滚动属正常；本轮未做折叠或分页。
3. 自定义 CSS 编辑框仍是整列宽，不参与 160px 控件列对齐。
