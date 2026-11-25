# CR-64 模态统一布局规范证据

> 用户指派（2026-11-25）：「这个风险未保存的页面设计不好看啊，要规范一点吧。制定统一的样式布局规范吧。按惯例走一轮登记，CR-64 加验证再提交推送。」
> 本文件只登记观测事实与改动边界；**不新增 UI-xxx 编号、不打勾、不改门禁判据**。

## 1. 问题与规范层

崩溃恢复面板原实现卡片四周只用 `--sp-btn-pad-x`（10px），标题与描述同为 13px / 12px，按钮垂直 padding 仅 4px，主按钮与危险按钮都只是「描边变色」，层级弱且拥挤。冲突面板同族但各写一套数值。

按 `docs/UI设计规范.md` 8.2 规则 2「新 token 必须先改规范层，再改 `tokens.css`，最后组件引用」，本批顺序：

1. 规范层：UI 规范新增 **3.1 模态对话框统一布局规范**（遮罩 / 卡片 / 标题 / 描述 / 条目区 / 动作按钮 / 页脚 / 居中八部件 + 四级按钮层级）；1.1 / 1.2 / 1.3 同步登记 6 个 token。
2. 机读层：`src/styles/tokens.css` 新增 `--ui-modal-w-compact: 480px`、`--ui-modal-w-default: 560px`、`--fs-dialog-title: 16px`、`--sp-modal-pad: 24px`、`--sp-modal-gap: 16px`、`--fg-on-accent`（浅 `#ffffff` / 深 `#1a1f24`）。全部标 `[目标]`，480/560/16/24/16px 均属 8.2 规则 1 合法刻度。
3. 实现层：`RecoveryPanel.vue` / `ConflictDialog.vue` 按规范重排，**DOM 结构、`data-*` 钩子与 emit 行为不变**。

## 2. 四级按钮层级（唯一入口）

| 层级 | 实测计算样式（浅色） | 用途 |
|---|---|---|
| `primary` | 实心底 `rgb(58,118,179)` + 白字 + 同色描边，高 28px，圆角 6px | 恢复草稿 |
| `secondary` | `rgb(250,250,250)` 底 + `rgb(231,231,231)` 描边 + 深字 | 用磁盘版本 |
| `danger` | 透明底 + `rgb(207,34,46)` 描边与文字 | 丢弃草稿 |
| `quiet` | 透明底 + 灰字，无边框 | 稍后决定 |

深色主题：`primary` 亮蓝底 `rgb(109,193,231)` + 深字 `rgb(26,31,36)`；`danger` `rgb(248,81,73)`；卡片底 `rgb(58,63,68)`。主按钮 hover 保持强调底，避免白字落在 `--bg-menu-hover` 上失对比。

## 3. 真实窗口验证（CDP 9222，Tauri dev）

采集脚本：`scripts/verify-modal-layout.mjs`；原始数据：`docs/benchmarks/ui-contrast/ui-cr64-modal-layout.json`。

- **几何居中**：遮罩中心与卡片内容盒中心偏差 **δX = 0px、δY = 0.0078125px**，远低于 UI 规范 8.2 规则 7 的 0.5px 过线值。
- **放大截图目测**：`ui-cr64-recovery-2x.png`（浅色）与 `ui-cr64-recovery-dark-2x.png`（深色），均为 deviceScaleFactor=2。两张均肉眼居中，标题层级清晰，三级动作按钮区分明显，无拥挤 / 错位。
- 几何 + 放大目测双确认，符合用户「光学居中」硬性要求。

## 4. 边界与未动项

- `scripts/check-gates.mjs` 未改，G-01～G-15 阈值、白名单与判据未动。
- UI 61 条 / 12 硬约束 / 16 反模式的状态列**未打勾**，G-08 打勾数不变。
- S-02（人工断电签字）、S-05（完整四类证据）、S-07（R3 签字）状态未动；G-13 仍 FAIL，G-12 仍 BLOCK。
- 未借改样式夹带业务行为变更：`RecoveryPanel` 的 `restore/use-disk/discard/later`、`ConflictDialog` 的 `use-disk/save-as/keep-local/cancel` 事件与 `data-*` 钩子全部保留。
