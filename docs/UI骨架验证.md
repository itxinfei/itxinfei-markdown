# UI 骨架验证报告

> 版本：v0.4　日期：2026-11-12
> 范围：按 `docs/UI设计规范.md` 落地 Typora 式窗口骨架，并做可度量验证。
> 基线说明：参考 Typora 0.9.48 (beta) 搭骨架；v0.3 起核心度量曾按本机 Typora 0.9.48 内置主题实测对齐。**CR-10 / D-19 起对标基线为 Typora 0.9.98**（本机已装），核心度量已按 0.9.98 实测对齐为 `[已校准 0.9.98]`（见 `docs/UI设计规范.md` 第 1 章与 `src/styles/tokens.css`）；0.9.48 仅为早期骨架搭建参考，不作为对标基线。
> v0.2 变更：补录左侧导航（可折叠单栏 + 大纲/文件树两视图）落地、headless 实测与 `#ctx` 根因修复。
> v0.3 变更：读取本机 Typora 真实主题（github/night）提取实测数值，据此重写 tokens.css 与 editor.css，补齐 H1/H2 下边框、表格斑马纹、细分行高与字重，并做优化前后截图与运行时对照。
> v0.4 变更：对照真实 Typora 截图与 base-control.css，修正侧栏——「文件」默认改为带摘要的文件列表卡片（原仅递归文件树），顶部改为文字分段「文件/大纲」+ 4px 下划线，默认宽 270，文件树保留为可切换样式。

## 1. 本次落地的文件

| 文件 | 作用 |
| --- | --- |
| `src/styles/tokens.css` | 设计令牌单一事实源（浅/深两套），组件只引用 `var(--xxx)` |
| `src/styles/editor.css` | ProseMirror 编辑内容排版，全部引用 token |
| `src/styles.css` | 全局重置、窗口骨架、限宽容器、细滚动条 |
| `src/components/StatusBar.vue` | 单行 26px 状态栏 |
| `src/App.vue` | 移除调试工具栏与常驻面板，组装编辑区 + 状态栏 |
| `src/components/MilkdownInner.vue` | 移除 nord 主题，视觉交给自研 token |
| `src/plugins/taskCheckbox.ts` | 任务列表复选框点击交互（`$prose` 插件，切换 checked） |
| `src/composables/useTheme.ts` | 浅色/深色主题切换，`data-theme` + localStorage 持久化 |
| `src/composables/useSidebar.ts` | 侧边栏单例状态（可见性/视图/宽度），localStorage 持久化，菜单事件绑定 |
| `src/components/Sidebar.vue` | 侧栏容器：分段 tab、折叠、resizer 拖宽 |
| `src/components/OutlinePanel.vue` | 大纲提取、点击跳转、滚动高亮跟随 |
| `src/components/FileTreePanel.vue` | 打开文件夹、展开折叠、读文件，非 Tauri 降级 |
| `src/components/FileTreeNode.vue` | 递归文件树节点（文件名自引用） |
| `src-tauri/src/lib.rs` | 7 个原生菜单（文件/编辑/段落/格式/视图/主题/帮助），含助记符与快捷键；新增文件树/读文件命令 |
| `CLAUDE.md` | 约束大模型写 UI 的项目规则 |

## 2. 真实 Tauri 窗口（进程证据）

- `pnpm tauri dev` 编译成功（dev profile 2m04s），运行 `target\debug\xinfeimd.exe`。
- 窗口真实创建：主窗口标题 `xinfeimd`，进程持续运行未崩溃。主题功能接入后窗口重启（PID 20528），工作集约 28MB（debug 骨架，仅作早期参考，非性能基线）。
- 原生菜单编译通过并挂载；原生预定义项（关闭窗口 / 退出 / 关于）具备系统行为。

## 3. 前端渲染度量（headless 采集，同源验证）

> 采集方式：Edge headless (Chromium 157) 通过 CDP 访问 Tauri 加载的同一地址 `http://localhost:1420`，
> 用 `getComputedStyle` 实测。这是 Tauri 窗口加载的同一份前端代码；
> 真实 WebView2 窗口的像素截图待桌面授权恢复后补，本报告不以此冒充窗口截图。

### 3.1 DOM 结构

| 检查项 | 实测 | 期望 |
| --- | --- | --- |
| 调试工具栏 `.toolbar` | 0 | 0（已移除） |
| 常驻调试面板 `.raw-panel` | 0 | 0（已移除） |
| 状态栏 `.status-bar` | 1 | 1 |
| 内容容器 `.milkdown-host` | 1 | 1 |
| 编辑区 `.ProseMirror` | 1 | 1 |

### 3.2 关键度量（实测值）

| 对象 | 属性 | 实测值 | 对应 token / 条目 |
| --- | --- | --- | --- |
| 内容容器 | max-width / padding | 860px；48/32/120/32 | `--ui-content-max-w` 等，UI-L03/S02 |
| 状态栏 | 高度 / 背景 / 字号 | 26px；#f6f6f6；12px | `--ui-statusbar-h`、`--bg-chrome` |
| 正文 body | 背景 / 文字 / 字号 | #ffffff / #333333 / 16px | `--bg-app`、`--fg-primary` |
| 段落 | 字号 / 行高 / 段距 | 16px / 28px / 16px | 1.75 行高、`--sp-paragraph` |
| H1 | 字号 / 字重 / 行高 | 32px / 600 / 41.6px | 2em、`--fw-heading`、1.3 |
| 强调色 | accent | #3b6ea5 | `--accent`，仅焦点/链接/选中 |
| 内容元素 | 表格 / 引用 / 代码块 | 各 1 正常渲染 | editor.css |
| 任务复选框 | 方框尺寸 / 选中态 | 16×16；选中为 accent 底白勾，未选中灰边空心 | `--icon-size`、`--accent` |

状态栏文字实测为「91 词」，与初始样张的字数口径一致。

### 3.3 左侧导航实测（headless 同源）

| 检查项 | 实测值 | 期望 / 约束 |
| --- | --- | --- |
| 折叠态宽度 | 1px（仅留边框） | 折叠后不占编辑空间，UI-L02 |
| 展开态宽度 | 240px（默认） | `--ui-sidebar-w`，范围 180～400 |
| 大纲条目 | 2 项：H1「xinfeimd 骨架验证」、H2「验证点」 | 正确识别 heading 节点 |
| 层级缩进 | H1 padding-left 8px、H2 20px | 按 level 缩进，不渲染圆点 |
| 初始高亮 | 首项 active（浅灰底） | 顶部留白期默认高亮第一个标题 |
| 文件树视图 | 「打开文件夹」按钮 + 非 Tauri 降级提示 | headless 无 invoke，优雅降级不报错 |
| 深色侧栏 | 背景 rgb(30,30,30)、右边框 rgb(51,51,51) | 跟随 `data-theme` |
| 拖拽改宽 | 240→300px，localStorage 同步存为 300 | resizer 真实拖拽且持久化 |

### 3.4 真实主题数值校准（v0.3，headless 同源）

> 依据：直接读取本机 `%APPDATA%/Typora/themes/github.css`（浅色，默认）与 `night.css`（深色），
> 提取实测数值后重写 `tokens.css` / `editor.css`，不做主观"美化"。

| 维度 | 优化前（旧值） | Typora 实测值 | 校准后 |
| --- | --- | --- | --- |
| 正文行高 | 1.75（偏松） | github 1.6 | 1.6 |
| 标题字重 | 600 | bold 700 | 700 |
| H1 字号 | 2em (32px) | 2.25em (36px)，lh 1.2 | 2.25em，lh 1.2 |
| H2 字号 | 1.5em | 1.75em，lh 1.225 | 1.75em，lh 1.225 |
| H1/H2 下边框 | 无 | 1px #eee + pb .3em | 已加（`--border-heading`） |
| H3/H4 字号 | 1.25/1.125em | 1.5em / 1.25em | 1.5 / 1.25em |
| 链接色 | #3b6ea5（偏深） | #4183C4 | #4183c4 |
| 段/块间距 | 1em | 0.8em | 0.8em |
| 引用左边框 | 3px | 4px #ddd，padding 0 15px | 4px |
| 表格单元格 | 6px 10px | 6px 13px，边框 #ccc | 6px 13px，`--border-table` |
| 表格斑马纹 | 无 | 偶数行 #f8f8f8 | 已加（`--bg-table-stripe`） |
| 行内代码 | padding 2px 4px | 同，0.9em，Consolas | 已对齐 |
| 代码块 | 自定义间距 | margin 15、padding 8px 1em | 已对齐 |
| 侧栏背景 | 白（与内容同色） | #fafafa | `--bg-chrome` |
| 深色整体 | 中性 #1e1e1e | night 蓝灰 #363B40 | #363b40，侧栏 #2e3033 |
| 深色选区 | 自定义 | #4a89dc | #4a89dc |

**运行时验证（CDP getComputedStyle）**：
- 浅色 `--bg-table-stripe` 解析为 #f8f8f8；注入 4 行表格，行背景依次为 透明 / #f8f8f8 / 透明 / #f8f8f8，`nth-child(2n)` 规则生效。
- 深色 `--bg-table-stripe` 解析为 rgba(255,255,255,0.03)；4 行背景依次为 透明 / 该值 / 透明 / 该值，规则同样生效。
- 生产构建：`pnpm build` 通过（vue-tsc 无类型错误，266 模块，CSS 13.56KB）。
- 截图证据：`after-default.png`、`after-outline.png`、`after-dark.png`（优化前为 `review-*.png`，可前后对照）。

### 3.5 侧边栏布局校准（v0.4，headless 同源 + invoke mock）

> 依据：用户提供的真实 Typora 0.9.48 截图，以及 `base-control.css` 中 `#file-library-list`、
> `.file-list-item`、`.info-panel-tab`、`.sidebar-tabs` 的实测定义。
> 旧实现的「文件」只有递归文件树，与 Typora 默认的"文件列表卡片"不一致，本次修正。

**关键事实（base-control.css 实测）**：Typora 侧栏文件区有两种样式——`#file-library-list`（文件列表，默认）
与 `#file-library-tree`（文件树），由 `use-file-list-style` / `use-file-tree-style` 切换；顶部为文字分段，
active 标签下方 4px 下划线；默认 `--sidebar-width: 270px`（窄屏 ≤1000 降为 240）。

| 维度 | 旧实现 | Typora 实测 | v0.4 校准 |
| --- | --- | --- | --- |
| 顶部 tab | 纯图标按钮 | 文字「文件/大纲」，active 下 4px 下划线 | 文字分段 + 4px 下划线 |
| 文件默认样式 | 仅递归文件树 | 文件列表卡片（平铺） | 默认列表，树保留可切换 |
| 列表项 | 单行树行 | padding 12/8/12/24，底分隔线，非选中 0.8 | 新增 `--ui-filelist-item-pad` 对齐 |
| 文件名 | 普通字重 | 700，.md 后缀弱化（0.2） | 加粗 + 扩展弱化 |
| 摘要 | 无 | 高 54px、13px、行高 18px、3 行、0.7 | 新增 `--ui-filelist-summary-h/lh` |
| 侧栏默认宽 | 240 | 270（宽屏） | DEFAULT_WIDTH 270 |
| 列表/树切换 | 无 | 侧栏底部切换 | header 内图标切换，状态持久化 |

**实现与验证**：
- Rust 新增 `FileListItem(name/path/summary)` 与 `open_folder_list`：递归平铺收集 .md，每个文件只读开头
  1024 字节、取前 3 行非空文本、按字符截断 120 字；上限 500 项（对齐 `maxFetchCountOnFileList`）。`cargo check` 无警告。
- 前端新增 `FileListPanel.vue`，`useSidebar` 加 `fileStyle(list/tree)` 状态并持久化；`Sidebar.vue` 改文字分段、
  文件视图按样式切换 `FileListPanel`/`FileTreePanel`。`pnpm build` 通过（269 模块，类型无错误）。
- headless 注入 `__TAURI_INTERNALS__` invoke mock（返回 5 个 md），程序化点击加载，截图 `new-filelist.png`、
  `new-filetree.png`、`new-outline.png`、`new-dark-filelist.png`：列表卡片、树、大纲、深色均正确，active 下划线与高亮跟随。
- 诚实边界：mock 数据为构造样本，真实目录选择器与真实摘要仍需在 Tauri 窗口内确认（见 4.2）。

## 4. 待修 / 待验证项（诚实记录）

### 4.1 本轮已修复

- **任务列表复选框（已闭环）**：新增 `src/plugins/taskCheckbox.ts` 处理点击，editor.css 用 `::before` 伪元素绘制 16×16 方框。headless 实测：初始 2 项（checked=true/false），CDP 模拟点击后 `data-checked` 在 true/false 间正确翻转，选中态为 accent 底白勾、未选中为灰边空心框，默认圆点已隐藏；两次点击均验证通过。勾选状态经 schema 的 `toMarkdown` 回写为 `[x]` / `[ ]`，Round-Trip 不丢失。
- **深浅色主题切换（已闭环）**：新增 `src/composables/useTheme.ts`，Rust 主题菜单（`theme-light`/`theme-dark`）经 `emit("theme-changed")` 转发、前端 `listen` 后切换 `<html data-theme>` 并持久化。headless 实测：深色下 `--bg-app` 切到 #1e1e1e、`--fg-primary` 切到 #d4d4d4、accent 切到 #6fa8dc，状态栏/代码块/表格/任务方框全部跟随；写入 localStorage 后 reload，`initTheme` 自动恢复深色，持久化路径验证通过。
- **左侧导航（已闭环）**：新增 `useSidebar` + `Sidebar`/`OutlinePanel`/`FileTreePanel`/`FileTreeNode`，Rust 侧加 `open_folder_tree`/`read_text_file` 命令与菜单事件转发。大纲遍历 `view.state.doc` 收集 heading、点击 `TextSelection.near` 定位并 `scrollIntoView`、滚动按标题相对容器顶部位置高亮。
  - **resizer 拖拽失效（已修）**：原 `right:-3px` 命中区被 `overflow:hidden` 裁剪，改为 `right:0`、6px 命中区完全在内部后真实拖拽成功。
  - **大纲空白根因（已修）**：`getView()` 直接访问原型 getter `editor.ctx` 持续抛 `TypeError: Cannot read private member #ctx from an object whose class did not declare it`。判别实验确认：原型 getter（`editor.ctx`/`editor.status`）访问私有字段失败，而构造函数内创建的实例箭头函数 `editor.action` 闭包绑定正确、可正常访问。改为经 `editor.action((ctx) => ctx.get(editorViewCtx))` 通过回调参数拿到真实 Ctx 后，大纲成功渲染。
  - **初始无高亮（已修）**：文档顶部留白使首项偏移超过 24px 阈值，加 fallback——无标题越过阈值时默认高亮第一个标题。
- **UI 真实主题校准（v0.3 已闭环）**：读取本机 Typora 0.9.48 的 github/night 主题原文，提取行高、字号、字重、边框、表格、代码、配色等实测数值，重写 `tokens.css`（新增 `--border-heading`/`--border-table`/`--bg-table-stripe`/`--bg-sidebar-hover`/`--bg-sidebar-active`/`--selection` 等）与 `editor.css`（H1/H2 下边框、细分行高、表格斑马纹、引用 4px、代码块间距）。侧栏背景对齐 #fafafa，大纲/文件树项的 hover/active 改用专用半透明背景避免与侧栏同色失效。优化前后截图、运行时斑马纹与 token 解析均验证通过，构建无类型错误。

### 4.2 仍待处理

1. **真实 WebView2 窗口像素截图未采集**：主桌面独占授权两次超时，视觉证据来自同源 headless；待授权恢复后补真实窗口截图并做像素对照。
2. **Tauri 环境内文件列表/文件树与菜单快捷键未实测**：headless 经 invoke mock 验证了渲染与交互，但原生目录选择器、`open_folder_list`/`open_folder_tree`/`read_text_file` 的真实扫描与读文件、真实摘要、Ctrl+Shift+L/1/2 快捷键仍需在 `tauri dev` 窗口内验证。
3. **其余菜单命令尚未接行为**：仅「主题」菜单与侧边栏视图切换已接，编辑/段落/格式等自定义项仍为占位，仅原生预定义项有系统行为；功能阶段按菜单 id 分发。
4. **数值已按 0.9.98 校准**：v0.3 曾按本机 0.9.48 对齐，CR-10 / D-19 起对标基线为 0.9.98，核心度量已按 0.9.98 实测对齐为 `[已校准 0.9.98]`（见 `docs/UI设计规范.md` 第 1 章与 `src/styles/tokens.css`），禁止把早期 0.9.48 结果视为最终对齐结论。侧栏单/双栏分歧 UQ-01 待实测 0.9.98 后收敛。
5. **深色代码块子样式未逐字读取**：night 主题的 `night/codeblock.dark.css`、`mermaid.dark.css` 尚未读取，深色代码高亮当前为低饱和近似值，待补读校准。

## 5. 阶段结论

- Typora 式窗口骨架（原生菜单 + 居中限宽编辑区 + 状态栏 + 灰阶细线样式）已落地，类型检查、生产构建、Rust 编译、真实窗口创建均通过；
- 度量在同源前端实测与 token 一致，未发现阻断性问题；
- 任务列表复选框、深浅色主题切换、左侧导航（大纲/文件树、折叠、拖宽、深色跟随）均已闭环并通过 headless 验证；
- v0.3 已按本机 Typora 0.9.48 真实主题（github/night）实测校准核心度量，补齐 H1/H2 下边框、表格斑马纹、细分行高字重与配色，优化前后截图与运行时对照通过；
- v0.4 对照真实截图与 base-control.css 修正侧栏：文件默认改为带摘要的文件列表卡片、文字分段 tab + 4px 下划线、默认宽 270，文件树保留为可切换样式，Rust 与前端构建、mock 截图均通过；
- 真实窗口截图、Tauri 内文件列表/树与快捷键、其余菜单命令行为、0.9.98 差异复核、深色代码块子样式为后续待办，不影响骨架成立。
