# UI-W03 浮动编辑器工具栏证据

- 日期：2026-11-29
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），CDP `:9333`
- 命令：`node scripts/verify-w03.mjs`
- 产物：`ui-w03-float-toolbar.png`、`ui-w03-verification.json`
- **结论：机器判据 6/6 pass；UQ-06 默认态人工签字仍为空。**

## 1. 本轮变更

- `toolbarEnabled` 默认值由「仅 `localStorage = 1` 时开启」改为「无记录或非 `0` 时开启」，即默认开启。
- 偏好设置「选中文字时显示浮动格式栏」无记录时显示为开；「恢复默认」同步回到开。
- 既有实现不变：仅真实选区出现、定位选区上方 8px、单行 32px 高、6 个格式动作，不新增编辑能力。

## 2. 验证结果

| 判据 | 实测 | 结果 |
| --- | --- | --- |
| 无记录时默认开启 | `toolbarEnabled=true`、localStorage 无记录 | pass |
| 选区出现工具栏 | 6 按钮、高 32px、位于选区上方（gap 8px） | pass |
| 加粗可执行 | 点击 `fmt-bold` 后选区文本进入 `strong` | pass |
| 偏好关闭即时生效 | `toolbarEnabled=false`、记录=`0`、工具栏消失 | pass |
| 清记录恢复默认 | 重载后工具栏再次出现 | pass |
| 折叠选区不出现 | DOM 中无 `.selection-toolbar` | pass |

合计 **6/6 pass**，console exception / error 均为 0。

## 3. 边界

1. 只覆盖 6 个格式动作中的加粗真实点击；斜体/下划线/删除线/行内代码/超链接仍由既有快捷键与命令路径承担，本轮未逐个点击。
2. 工具栏自身按钮的按下/禁用态未纳入 F02 矩阵；F02 当前矩阵范围仍为 7 类代表控件。
3. UQ-06「默认态是否开启」属人工确认项；本轮按用户持续推进指令实现默认开启，但未伪造签字。
4. 截图来自 `%TEMP%` 临时文档 `w03.md`，不改项目仓库内容。
