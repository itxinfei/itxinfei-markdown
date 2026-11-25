# Typora 0.9.48 布局 CSS 真值（文本证据 + CDP 交叉验证）

> 采集时间：2026-11-21（CR-19 初采） / 2026-11-22（CR-20 补全修正）
> 来源：本机 `D:\Program Files\Typora\resources\app\style\` 下的 **CSS 原文**，并以 `file://` CDP 度量交叉验证。
> 口径：用户裁决对标基线锁 0.9.98；本机实测 0.9.48，0.9.x 布局骨架一致，故以本机 CSS 原文为布局真值。
> **CR-20 修订**：CR-19 初版摘录 github.css 时截断了 `padding` 规则，误判下留白为 70px。本版补全完整规则并交叉验证，确认下留白为 **100px**。

## 关键规则原文（完整摘录，不截断）

| 元素 | 选择器 / 文件 | 原文规则（完整） | 真值 |
| --- | --- | --- | --- |
| 标题栏 | `#top-titlebar`（window.css） | `left:0;top:4px;position:absolute;right:0;font-family:Verdana,sans-serif;padding:0;box-sizing:border-box;height:24px` | **高 24px，距顶 4px，绝对定位横跨全宽** |
| 底栏 | `footer`（window.css） | `display:none;position:fixed;left:0;right:0;bottom:0;font-size:12px;padding-bottom:2px;padding-top:2px;padding-right:4px;height:30px;border-top:1px solid #ddd;z-index:2` | **高 30px，默认 display:none** |
| 底栏显示 | `.show-footer footer`（window.css） | `display:block;z-index:4` | 需 `.show-footer` 才显示 |
| 底栏 hover | `footer:hover .footer-btn`（window.css） | `display:inline-block` | hover 才展开全部图标 |
| 底栏按钮 | `.footer-item`（window.css） | `margin-bottom:-2px;margin-top:-2px;line-height:30px` | 行高 30px |
| 内容区基础 | `#write`（base-control.css） | `position:relative;min-height:100vh;padding-left:30px;padding-right:30px;padding-top:10px;white-space:pre-wrap` | 左右 30px，上 10px（被主题覆盖） |
| 内容区基础下留白 | `#write`（base.css） | `margin:0 auto;padding-bottom:70px` | 70px（**被 github.css 覆盖**） |
| **内容区主题（完整）** | `#write`（themes/github.css） | `max-width:860px; margin:0 auto; padding:20px 30px 40px 30px; padding-top:20px; padding-bottom:100px` | **上 20px、左右 30px、下 100px、最大宽 860px** |
| 侧栏 tab | window.html | `Files` / `Outline` 两个 info-panel-tab | 顶部分段标签 |
| 侧栏背景 | `#typora-sidebar`（CDP 实测 computed） | `background-color: rgb(250,250,250)` | **#FAFAFA 浅灰**，与白色编辑区分色 |
| 侧栏宽 | CDP 实测 pinned 态 | `width:270px` | **270px**（宽屏；窄屏可降 240） |
| pin 标题栏 | `.pin-outline #top-titlebar`（window.css） | `left:var(--sidebar-width);transition:.3s` | 侧栏固定时标题栏左移让位 |

### CSS 层叠说明（下留白为何是 100px）

`window.html` 的样式加载顺序：base.css → base-control.css → window.css → `typora://userData/themes/current-theme.css`（即 github.css）。
github.css 在后，其 `#write{padding-bottom:100px}` **覆盖** base.css 的 `#write{padding-bottom:70px}`。
CDP 度量 `typora-0.9.48-layout.json` 的 `write.padding = "20px 30px 100px"` 独立印证此结论。

## 底栏内的 5 个功能按钮（footer 内 id）

`outline-btn`（侧栏开关）、`toggle-sourceview-btn`（源码模式）、`footer-more-btn`（更多）、
`toggle-focus-mode-btn`（专注模式）、`toggle-typewriter-mode-btn`（打字机模式），
右侧 `footer-word-count`（字数）。默认仅 `outline-btn` 与 `footer-more-btn` 可见，hover 展开全部。

## 历次校准对照（诚实留痕）

| 项 | Typora 真值 | CR-18 | CR-19 | CR-20（当前） |
| --- | --- | --- | --- | --- |
| 底栏高度 | 30px | 50px ✗ | 30px ✓ | 30px ✓ |
| 底栏默认态 | display:none + hover | 常驻 ✗ | 隐藏+hover ✓ | 隐藏+hover ✓ |
| 顶部标题栏 | 24px 存在 | 无 ✗ | 24px ✓ | 24px ✓ |
| **内容下留白** | **100px** | 100px ✓ | 70px ✗ | **100px ✓** |
| 内容上留白 | 20px | 20px ✓ | 20px ✓ | 20px ✓ |
| 内容左右 | 30px | 30px ✓ | 30px ✓ | 30px ✓ |
| 内容最大宽 | 860px | 860px ✓ | 860px ✓ | 860px ✓ |
| 侧栏宽 | 270px | 270px ✓ | 270px ✓ | 270px ✓ |
| 侧栏背景 | #FAFAFA | 未处理 | 未处理 | 见下方待办 |

## 方法论教训（防止第三次错误）

1. **CDP 度量对可见元素可信、对隐藏/模板节点不可信**：CR-18 的 footer 抓到了 `display:none` 的模板节点（度量 `footer.w=0` 却推出 50px），但 #write 是可见元素，其 `padding=20px 30px 100px` 可信。CR-19 因 footer 一度不可信而全盘否定 CDP，连带否定了 #write 的正确度量。
2. **CSS 摘录必须取完整规则块**：CR-19 只摘了 github.css 的 `padding:20px 30px`，截断同一规则块后面的 `padding-top:20px; padding-bottom:100px`，导致误判。凡涉及 `padding`/`margin` 简写，必须展开核对四边与后续覆盖声明。
3. **多来源交叉验证**：真值结论应有 ≥2 个独立证据（CSS 原文 + CDP 度量）；两者冲突时先查层叠顺序与选择器匹配，而非简单二选一。

## 证据链

- 截图：`typora-clean-default.png`（侧栏隐藏态）、`typora-clean-pinned.png`（侧栏固定态）
- CDP 度量：`typora-0.9.48-layout.json`（#write padding、sidebar 几何与背景色）
- 采集脚本：`scripts/capture-typora-clean.mjs`（Edge headless 加载真实 window.html + 本地 CSS，注入规则隐藏缺 JS 暴露的弹窗模板）、`scripts/capture-typora-layout.mjs`（几何度量）
- CSS 原文路径：`D:\Program Files\Typora\resources\app\style\{window.css,base.css,base-control.css,themes\github.css}`

> 本证据文档为布局复刻真值参考，具体实施结合项目契约确认。
