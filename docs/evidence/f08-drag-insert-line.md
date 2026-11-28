# UI-F08 拖拽插入线

- 日期：2026-11-28
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780，CDP `:9333`
- 命令：`node scripts/verify-f08.mjs`
- 结论：**6/6 pass**；`pnpm gates:ui` PASS 4 / FAIL 0 / BLOCK 0；`pnpm build` 通过。
- 状态：证据齐，**UI 规范勾选仍保持原状，等待人工复核**。

## 1. 实现

1. **文件/图片拖入正文**：`dragover` 时只在落点显示 1 条 1px `--accent` 横线，全宽 800px；不使用整块高亮、阴影或第二种 overlay。`dragleave`/`drop` 后立即隐藏。
2. **落点插入**：drop 时把光标落到鼠标位置；图片/视频插到该处，不再插在旧的 selection。
3. **拖入 `.md`**：读 `File.text()`，经 `xinfeimd:drop-markdown` 新建未保存标签（不覆盖源文件），状态栏提示「记得另存」。
4. **表格列宽**：接入 `prosemirror-tables` 的 `columnResizing`（GFM 已注册 `tableEditing`，复用同一状态）；插件会在每个单元格内各放一个 `.column-resize-handle`，视觉重复，因此隐藏插件 handle，改用唯一一个 `.table-resize-line` 竖线：1px `--accent`、无阴影。
5. 表格拖拽后列宽写入 `colwidth` 属性，真实改变首列宽度；`resize-cursor` 保持 `col-resize` 光标。

## 2. 真实窗口验证

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| 文件拖拽线 | 1 个 `.drop-insert-line`，高 1px、宽 800px、`rgb(58,118,179)`、`box-shadow:none`、大色块节点 0 | pass |
| 图片拖入线 | 仍是 1 个、高 1px、无阴影、大色块 0 | pass |
| dragleave / drop | 线 `display:none`；拖入 `dropped.md` 后 1→2 标签，正文载入 `# Dropped` | pass |
| 表格拖拽线 | 1 个 `.table-resize-line`，宽 1px、`rgb(58,118,179)`、无阴影；可见插件 handle 0；光标 `resize-cursor` | pass |
| 表格真实拖拽 | 首列 100→180px，拖拽中仍只有 1 条线 | pass |
| 异常 | 无未捕获异常、无 console error | pass |

## 3. 回归

- `pnpm build`：410 modules，JS 1,131.53 kB、CSS 88.74 kB，仅既有 chunk >500kB 警告。
- `pnpm gates:ui`：G-01/02/03/06 PASS，G-06 非刻度间距 0。
- 依赖：新增直接依赖 `prosemirror-tables@1.8.5`（项目已有 GFM 表编辑，复用其 tableEditing）。

## 4. 证据截图

1200×780 真实窗口、2 倍像素（2400×1560）：

- `ui-f08-file-drag.png`：拖入 `.md` 时第二段上方的 1px 全宽线。
- `ui-f08-image-drag.png`：拖入 PNG 时复用同一条线。
- `ui-f08-table-drag.png`：3 列表格，首列拖拽中，列边界只有 1px 蓝线，无大色块。

## 5. 边界

1. 表格列宽存于 ProseMirror 的 `colwidth` 属性，**不写入 Markdown 围栏/表格源码**；保存后重新打开宽度会回到内容自适应。若要求持久化，需要扩展 GFM 序列化或在 HTML 导出中写 col 宽，属独立 CR。
2. 拖入非 `.md` 普通文件目前只显示插入线，不自动建链接；图片/视频/网络图片/`.md` 已按既有链路处理。
3. 拖拽线用 `position:fixed`，依赖拖拽期间窗口不滚动；长文档拖到屏幕边缘自动滚动时，线会在下一次 `dragover` 重新定位。
4. 表格插件隐藏 handle 只影响视觉；拖拽逻辑、列宽更新仍由 `prosemirror-tables` 负责。
