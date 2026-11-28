# UI-K05 用户 CSS 作用域隔离反证

- 日期：2026-11-28
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780，CDP `:9333`
- 命令：`node scripts/verify-k05.mjs`
- 结论：**5/5 pass**；chrome 顶栏/侧栏红像素 0，注入前后像素差 0；default/github/gitee 三预设 chrome 差 0。

## 1. 验证方法

1. 打开 2 个文档让标签栏出现，基线截图：顶部 chrome（0,0,1200,32）+ 侧栏（按真实 `.sidebar` 宽度裁剪，本次 270px）。
2. 写入 `* { color: red; }`，发 `xinfeimd:editor-css-change` 走真实注入链路。
3. 检查注入后的 `<style id="xinfeimd-scoped-editor-css">` 文本、编辑区文字颜色、chrome 文字颜色。
4. 用同一窗口截图做像素统计：chrome 红色像素数、注入前后像素差。
5. 清空用户 CSS，依次切 default / github / gitee，重复顶部与侧栏截图对比。
6. 所有截图在 DPR=2 的真实窗口抓取；chrome 对比图用 `scale:0.5` 回到 1x 精确裁剪，避免把编辑区像素算进侧栏。

## 2. 结果

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| `* { color:red }` 作用域 | 注入文本为 `.editor-content * { color: red !important }`；编辑区 `p` 颜色 `rgb(255,0,0)` | pass |
| chrome 红像素 | 顶栏 `0 / 1200×32`；侧栏 `0 / 270×780` | pass |
| 注入前后 chrome 像素差 | 顶栏 `0`；侧栏 `0` | pass |
| default / github / gitee | 三组 top diff 0、side diff 0；选择器均带 `.editor-content`，无未作用域的 `html/body` 规则 | pass |
| 异常 | 无未捕获异常、无 console error | pass |

chrome 计算色同时复核：`.sidebar` `rgb(51,51,51)`、`.status-note` `rgb(107,107,107)`、`.doc-tab.active` `rgb(51,51,51)`，均未变红。

## 3. 证据截图

1200×780 真实窗口、2 倍像素（2400×1560）：

- `ui-k05-red-injection.png`：注入 `* { color:red }` 后编辑区全红，侧栏/标签栏/底栏仍是黑灰。
- `ui-k05-github.png`：github 预设，仅编辑区标题下边框等变化，chrome 不变。
- `ui-k05-gitee.png`：gitee 预设，同样只影响编辑区。

## 4. 边界

1. 该反证覆盖 `*` 通配、根选择器重绑（`body/html/:root`）与平台预设，但不等价于所有恶意 CSS：`@import`/`@font-face`/`@keyframes` 已被丢弃，条件块会被提升；未测试超长 CSS 的截断（上限 20,000 字符）。
2. chrome 像素统计只覆盖顶栏 32px 与左侧栏（本次 270px）；状态栏默认隐藏，用计算色复核，不纳入像素裁剪。
3. `!important` 会压过编辑区基础样式，这是预期行为；用户 CSS 仍无法越过 `.editor-content` 边界。
