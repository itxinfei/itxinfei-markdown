# CR-84 偏好设置布局与样式调优

- 日期：2026-11-27
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780，CDP `:9222`
- 命令：`node scripts/verify-cr84.mjs`
- 结论：**7/7 pass**；CR-36 偏好中心回归 **7/7 pass**；`pnpm build`、`pnpm gates:ui` 通过。

## 1. 基线问题（改前实测）

在真实窗口中打开偏好设置后测得：

| 项 | 改前 | 问题 |
| --- | --- | --- |
| 面板高度 | 460px | 外观页 `scrollHeight=542`、`clientHeight=407`，首屏被裁 135px，右侧出现滚动条 |
| 标签列 | 168px | 与 UI-S07 / UI-W06 要求的 160px 不符；设置行是「标题在上、控件在下」，与输入行左边界不齐 |
| 外观页 CSS 输入 | 标签 168px + 16px 间距后的 330px 宽文本框 | 160px 空槽把编辑器挤到右侧，长 CSS 难读 |
| 说明文字 | `line-height: 0.8em`（12px 字实际 9.6px） | 多行提示互相压字，编辑页「崩溃恢复草稿」说明明显重叠 |
| 开关行 | 整行 32px、上下 4px 内边距 | 与 28px 控件体系不一致，文案左边界随 padding 偏移 |
| 切页 | 共用一个滚动容器，不重置 `scrollTop` | 从插件页滚到底切回外观，会停在半截 |
| 导航 / 标题 | 34px 行高、8px 圆角、标题 600 | 与模态 3.1 的 700 标题、控件 28px 体系不齐 |

## 2. 本轮改动

### 布局

1. 外观 / 编辑 / 导出 / 图片与安全页的简单设置改为 **160px 标签列 + 控件列** 的网格行（`.prefs-group--row`）：主题、写作预设、编辑辅助、自动保存/编辑区、侧栏默认视图、默认导出目录、导出后动作、导出高级、嵌入内容安全均按同一左边界排列。
2. 输入行 `.prefs-field` 标签列由 168px 收到 160px；图片页的图床上传三选一也缩进到控件列，11 行控件左边界实测全部为 `597px`（偏差 0）。
3. 多行 CSS 编辑器改为「标签在上、文本框占满整列」（`.prefs-field--stack`），不再保留 160px 空槽；同时把内层标题从「主题 CSS」改为「CSS 代码」，避免与分组标题重复。
4. 面板固定高度 460 → **540px**（`--ui-prefs-h`），外观页 `scrollHeight=485 = clientHeight`，首屏无滚动；插件 / 多导出条目仍按内容滚动。

> CR-88（2026-11-28）只收紧内部间距（24/16/12 → 16/12/8 等档），面板仍为固定 540px；按用户要求保留“切页不跳高”，图片 / 编辑短页的底部留白继续存在。

### 样式

1. 标题字重 600 → 700（`--fw-heading`），关闭键 26 → 28px，导航行高 34 → 32px、圆角 8 → 6px、内边距 6 → 12/8px。
2. 选项药丸、输入框、导出小按钮统一 28px 高、1px `--border`、`--radius-control`；开关行高收到 28px、去掉上下 4px 补丁。
3. 修复说明文字行高：`--sp-paragraph`（0.8em，本是段距）误当行高 → `--lh-sidebar`（1.5），12px 字行高 18px，多行不再压字。
4. 面板滚动条按 UI-W07 改为 10px 灰阶细滚动条（轨道透明、`--border` 滑块）。
5. 新增统一 `:focus-visible` 聚焦环（导航、药丸、开关、输入、CSS 框、关闭键、新增/导出小按钮），复用 `--focus-ring`。
6. 新增 token：`--ui-prefs-w: 760px`、`--ui-prefs-nav-w: 176px`、`--ui-prefs-label-w: 160px`、`--ui-prefs-h: 540px`（`src/styles/tokens.css`）。
7. 切页 / 重新打开时 `bodyEl.scrollTop = 0`；键盘 ↑↓/Home/End 切页同样归顶。

### 未改

- 五个分类、全部 `data-pref` 钩子、`.prefs-dialog / .prefs-group / .prefs-label / .prefs-option / .prefs-switch / .prefs-close` 选择器保持不变，`verify-cr36.mjs` / `audit-ui-walk.mjs` / `verify-cr23.mjs` 可直接复用。
- 偏好读写逻辑、localStorage key、菜单 / 快捷键均未改。

## 3. 真实窗口验证

`node scripts/verify-cr84.mjs` 产出 `ui-cr84-verification.json`：

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| 面板 760×540、光学居中、5 分类 | `w=760 h=540 dx=0 dy=0 tabs=5` | pass |
| 标签列 160px | 12 个行式分组 / 输入行首列全部 `160px` | pass |
| 控件左边界 | 11 行，`spread=0px`，全部 `x=597` | pass |
| 外观页首屏 | `scrollHeight=485`、`clientHeight=485` | pass |
| 切页回顶 | 插件页滚到底 `before=74`，切外观 `after=0` | pass |
| 多行说明行高 | `lineHeight=18px`、`fontSize=12px` | pass |
| 深色切换 | `theme=dark`，四页截图可读 | pass |

回归：

- `node scripts/verify-cr36.mjs` → **7/7 PASS**（打开 / 居中 / 14 组基线 / 深→浅 / autosave / Ctrl+滚轮 / 默认视图 / Escape）。
- `pnpm build` → vue-tsc + vite build 通过（KaTeX 主包 955.16 kB 的既有体积警告未变）。
- `pnpm gates:ui` → G-01/02/03/06 PASS，G-06 裸值 0、非刻度间距 0。

## 4. 证据截图

均为 1200×780 真实窗口、2 倍像素（2400×1560）：

- `ui-cr84-prefs-light.png`：外观页浅色，160px 标签列、28px 控件、全宽 CSS 编辑框。
- `ui-cr84-prefs-assets.png`：图片与安全页，输入 / 图床 / 安全开关同左边界。
- `ui-cr84-prefs-export.png`：导出页，三组选项与导出开关对齐。
- `ui-cr84-prefs-dark.png`：深色外观页，导航选中、药丸、输入框、开关对比度可读。

## 5. 已知边界

1. 面板仍为固定高度 540px：编辑 / 图片与安全 / 导出短页底部留白较多；插件页与多导出条目按内容滚动（插件页实测 74px）。未改为按页自适应高度，避免切页时窗口尺寸跳动。**CR-88 仅压缩内部密度，固定高度与短页留白均按此边界保留。**
2. 自定义 CSS 编辑器是「整列宽」控件，不参与 160px 控件列对齐（否则宽度只剩约 350px）；UI-S07 的 10 行度量取标准输入 / 选项 / 开关行。
3. 本轮不改信息架构（仍是 5 页竖排分组），不把偏好面板并入 3.1 的图标头部 / 信息卡体系；依据 UI 设计规范 3.1 的「偏好设置为既有独立档位」。
4. 插件页 4 张卡片的滚动条在 540px 下仍会出现，属于长内容页的正常滚动，未新增折叠 / 分页。
