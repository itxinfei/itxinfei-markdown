# Typora 0.9.48 布局 CSS 真值（文本证据）

> 采集时间：2026-11-21
> 来源：本机 `D:\Program Files\Typora\resources\app\style\` 下的 **CSS 原文**，非 CDP 度量。
> 用途：纠正 CR-18 基于 `file://` CDP 度量产生的偏差（该度量受注入主题与隐藏节点干扰）。
> 口径：用户裁决对标基线锁 0.9.98；本机实测 0.9.48，0.9.x 布局骨架一致，故以本机 CSS 原文为布局真值。

## 关键规则原文

| 元素 | 选择器 | 原文规则 | 真值 |
| --- | --- | --- | --- |
| 标题栏 | `#top-titlebar` | `left:0;top:4px;position:absolute;right:0;font-family:Verdana,sans-serif;padding:0;box-sizing:border-box;height:24px` | **高 24px，距顶 4px，绝对定位横跨全宽** |
| 底栏 | `footer` | `display:none;position:fixed;left:0;right:0;bottom:0;font-size:12px;padding-bottom:2px;padding-top:2px;padding-right:4px;height:30px;border-top:1px solid #ddd;z-index:2` | **高 30px，默认 display:none** |
| 底栏显示 | `.show-footer footer` | `display:block;z-index:4` | 需 `.show-footer` 才显示 |
| 底栏 hover | `footer:hover .footer-btn` | `display:inline-block` | hover 才展开全部图标 |
| 底栏按钮 | `.footer-item` | `margin-bottom:-2px;margin-top:-2px;line-height:30px` | 行高 30px |
| 内容区 | `#write`（base-control.css） | `position:relative;min-height:100vh;padding-left:30px;padding-right:30px;padding-top:10px` | 左右 30px，上 10px（被主题覆盖） |
| 内容区下留白 | `#write`（base.css） | `margin:0 auto;padding-bottom:70px` | **下 70px** |
| 内容区主题 | `#write`（github.css） | `max-width:860px;padding:20px 30px` | 上 20px，左右 30px，最大宽 860px |
| 侧栏 tab | window.html | `Files` / `Outline` 两个 info-panel-tab | 顶部分段标签 |
| 侧栏宽 | CSS 变量 | `--sidebar-width`（窗口级） | 由窗口管理，pin 时 right 让位 |
| pin 标题栏 | `.pin-outline #top-titlebar` | `left:var(--sidebar-width);transition:.3s` | 侧栏固定时标题栏左移让位 |

## 底栏内的 5 个功能按钮（footer 内 id）

`outline-btn`（侧栏开关）、`toggle-sourceview-btn`（源码模式）、`footer-more-btn`（更多）、
`toggle-focus-mode-btn`（专注模式）、`toggle-typewriter-mode-btn`（打字机模式），
右侧 `footer-word-count`（字数）。默认仅 `outline-btn` 与 `footer-more-btn` 可见，hover 展开全部。

## 对 CR-18 的纠正

| 项 | CR-18 采用（CDP 度量） | 本真值（CSS 原文） | 处置 |
| --- | --- | --- | --- |
| 底栏高度 | 50px | **30px** | 待修正 |
| 底栏默认态 | 常驻 | **display:none，hover 显示** | 待决策 |
| 内容下留白 | 100px | **70px** | 待修正 |
| 内容上留白 | 20px | 20px | 一致 |
| 内容左右 | 30px | 30px | 一致 |
| 内容最大宽 | 860px | 860px | 一致 |
| 顶部标题栏 | 无 | **24px 存在** | 待决策（最大视觉差距） |
| 侧栏宽 | 270px | 窗口变量（实测约 240px） | 待核 |

## 证据链

- 截图：`typora-clean-default.png`（侧栏隐藏态）、`typora-clean-pinned.png`（侧栏固定态）
- 采集脚本：`scripts/capture-typora-clean.mjs`（Edge headless 加载真实 window.html + 本地 CSS，注入规则隐藏缺 JS 暴露的弹窗模板）
- CSS 原文路径：`D:\Program Files\Typora\resources\app\style\{window.css,base.css,base-control.css,themes\github.css}`
