# CR-81 证据：P0 三项（公式渲染 / 重新打开入菜单 / 菜单勾选态）

## 1. 范围

用户在对上一轮「还有哪些菜单没做」盘点后只回一个词「P0」，即批准先做以下三项，其余 P1 不动：

| 项 | 此前状态 | 本批结果 |
|---|---|---|
| 公式渲染 | 段落→公式块只插入 ```` ```math ```` 围栏，无 KaTeX/MathJax，源码裸奔 | `$...$` 行内、整段 `$$...$$`、```` ```math ```` 三种按 KaTeX 渲染 |
| 重新打开已关闭文件 | 前端有 case，但不在原生菜单，只有 Ctrl+Shift+T 键盘路径 | 文件菜单新增「重新打开已关闭文件(&R)  Ctrl+Shift+T」，位于「快速打开」之后 |
| 菜单勾选态 | 视图/主题无任何勾选回显 | 8 个视图项 + 浅色/深色改为 `CheckMenuItem`，前端状态变更即回写 |

未新增 F/M/T 编号、未改 UI 判据与阈值、未改 `docs/PRD.md` / `CLAUDE.md` / UI 规范等基线文档。

## 2. 实现要点

### 2.1 公式渲染（视图层，不碰 schema 与序列化）

- 新增 `src/plugins/mathRender.ts`，以 ProseMirror 装饰实现三种公式的渲染，KaTeX 参数 `displayMode`、`throwOnError:false`、`strict:"ignore"`、`trust:false`。
- 本项目锁定的 `prosemirror-view@1.42.9` 已删除 `Decoration.replace` 与 `WidgetType` 导出（`@milkdown/kit/prose/view` 只是 re-export），因此放弃「替换源码为渲染节点」，改为 **widget 展示渲染结果 + 源码视觉折叠**：源码仍在文档模型中，只给对应文本加 `.math-source-hidden`（`display:none`），保存、复制、撤销、Round-Trip 都不受装饰影响。
- 光标进入公式范围时跳过该条装饰，露出源码可编辑；鼠标命中 `.math-widget` 时按 `data-math-from/to` 把光标放到 `from+1`，实现「点公式 → 回源码」。
- 行内扫描跳过 `\$`、`$$` 与换行；`inlineCode` 标记内的 `$...$` 不渲染（实测 KaTeX DOM 为 0）。
- 接入：`MilkdownInner.vue` 在 `embedSafetyPlugin` 之后 `.use(mathRenderPlugin)`；`main.ts` 引入 `katex/dist/katex.min.css`；`editor.css` 用既有 token（`--sp-code-block-margin-y` 等）排公式版式；依赖新增 `katex@0.19.1`。

### 2.2 重新打开进原生菜单

- `lib.rs` 文件子菜单在「快速打开」后插入 `file-reopen`，文案「重新打开已关闭文件(&R)」，加速器 `CmdOrCtrl+Shift+T`，并加入 `file` 的 items 数组。
- 前端全局键盘兜底改为 `preventDefault()` 后 `if (!isTauri()) void reopenLastFile()`：Tauri 下交给原生加速器，避免与菜单双触发；原有 `dispatchMenu("file-reopen")` case 保留。

### 2.3 菜单勾选态

- `view-sidebar / view-outline / view-files / view-git-diff / view-focus / view-typewriter / view-fullscreen / view-source` 与 `theme-light / theme-dark` 改为 `CheckMenuItem`（初值 false，由前端挂载后对齐）。
- 新增命令 `set_menu_checked(id, checked)`；新增递归 `find_menu_item`。**Tauri 的 `Menu::get` 只查直接子项**，文件/视图/主题都在子菜单里，原写法取不到——这也是此前「无 Pandoc 禁用导入」从未生效的根因之一。
- 前端：`useTheme.ts` 导出响应式 `currentTheme`；`App.vue` 增加 `setMenuCheck / syncViewMenuChecks / syncThemeMenuChecks / syncMenuChecks`，`watch` 视图状态、侧栏可见性/当前视图、Git 浮层、主题，挂载后全量对齐。大纲/文件树互斥，侧栏收起时都不勾。

### 2.4 顺带修掉的导入置灰失效

盘点与实现过程中发现：`导入` 在无 Pandoc 的本机仍可点。定位到两层原因——`Menu::get` 不递归；以及 **setup 阶段给菜单项写 `MF_DISABLED` 会被窗口装挂菜单的过程丢掉**（实测 setup 内 `is_enabled()==false`，但原生 `fState` 仍是 0）。处理：

- 去掉 setup 里那次无效写入；新增 `set_menu_enabled(id, enabled)`。
- 前端挂载后按 `pandoc_available` 的真实结果补写一次；`sync_custom_exports` 会整张重建菜单，重建返回后同样补写勾选态与可用性（新增 `syncImportMenu`，`onMounted` 与自定义导出变更回调都走「重建 → 补写」）。
- 取证：原生 `fState=0x2`（MFS_DISABLED），菜单项不可选。

## 3. 验证

### 3.1 静态与构建

```powershell
pnpm build      # vue-tsc --noEmit + vite build，通过
cargo check     # 通过
pnpm gates      # stage=doc：PASS 4 / FAIL 0 / BLOCK 0 / SKIP 11
pnpm gates:ui   # G-06 PASS（顺带把 Sidebar 的 gap:2px 收进 --sp-seg-gap）
pnpm gates:ui-evidence  # G-06 / G-07 PASS
```

### 3.2 真实 Tauri 窗口（CDP 9222）

命令：`node scripts/verify-cr81.mjs`（dev 真实窗口，非浏览器预览；截图前把光标移出公式，避免用「点进公式露出源码」的状态冒充渲染态）。

机读结果：`docs/benchmarks/ui-contrast/ui-cr81-verification.json`，4/4 pass：

| 断言 | 实测 |
|---|---|
| CR-81-MATH | 行内 1（KaTeX 1）、块级 2（KaTeX 2）、折叠源码 3 且 `display:none`、行内代码内公式渲染 0 |
| CR-81-MATH-EDIT | 点击行内公式后 widget 0、折叠源码 3→2（该条装饰撤掉，其余不动） |
| CR-81-RT | 源码往返后 `$x^2 + y^2 = z^2$`、`$$E = mc^2$$`、```` ```math ```` 原样保留（长度 125） |
| CR-81-REOPEN | 空关闭栈时提示「无最近关闭文件」 |

截图：`docs/benchmarks/ui-contrast/ui-cr81-math.png`（1200×780 真实窗口）。行内 `x²+y²=z²` 已渲染，`E=mc²` 与 `∫₀¹x²dx=1/3` 两个块级公式居中渲染，`code $not$` 保持原文。

另：Ctrl+Shift+T 由原生菜单 accelerator 承载（菜单项 dump 里可见该加速器文本），前端只保留非 Tauri 环境的键盘兜底，避免双触发；空栈提示路径由 CR-81-REOPEN 断言覆盖。系统级按键注入本轮只做过一次探索性验证（窗口载入了此前关闭的 `beta-cr81.md`），不作为正式断言记录。

### 3.3 原生菜单结构/勾选态（Win32）

命令：`powershell -ExecutionPolicy Bypass -File scripts/dump-menu-state.ps1 -Raw`，取证文件 `docs/benchmarks/ui-contrast/ui-cr81-menu-native.txt`。状态位取 `GetMenuItemInfoW` 的 `fState`（与 muda/tauri 内部判定同一 API）；不能用 `GetMenuState`——它对 `MF_DISABLED` 返回 0，会给出假阴性（本轮踩过）。

| 时段 | 操作 | 原生实测 |
|---|---|---|
| A | 挂载后（浅色 + 文件树） | 文件树、侧边栏、浅色 `[选中]`（0x8）；大纲、深色未选；导入 `[禁用]`（0x2）；文件菜单含「重新打开已关闭文件(&R) Ctrl+Shift+T」 |
| B | 切深色并重载 | 深色 `[选中]`、浅色清除（挂载时按持久化状态自动对齐，无需用户再点） |
| C | 打开专注模式 | 专注模式 `[选中]`，打字机/全屏仍 0 |
| D | 再关专注模式 | 专注模式清除回 0 |

视图互斥另测：文件树选中时大纲为 0；切到大纲后文件树清零（见 A 与切换记录的同一份 dump）。

## 4. 验证载体局限（如实登记）

1. **本机 Typora 0.9.98 启动即退出**，枚举不到窗口/菜单，菜单对标依据仍是官方 `Menu.json` 词条 + 仓库 `docs/Typora功能清单.md` / `docs/PRD.md` 4.7 / `menu-zh-native.txt`，没有真实 Typora 菜单树复核。
2. **`$$` 只支持「整段单段落」与 ```` ```math ````**；Typora 那种跨多段的 `$$` 块本批不渲染（不在 P0 判据内）。
3. **公式是装饰层不是 schema 节点**：公式内不做逐字符编辑，点击先回源码；`$...$` 的边界启发式仍可能把「两个美元符号夹一段文字」误判为公式（Typora 同样有此类取舍）。
4. **代码块无语法高亮**（既有缺口，不在 P0）。
5. **导入项是「不可选」而非「灰化」**：muda 只写 `MF_DISABLED`（0x2）不写 `MF_GRAYED`，Windows 可能仍按正常颜色绘制，但点击不会触发；要真正灰化需平台侧补 `MF_GRAYED`，本批未做。
6. **KaTeX 进主包**：`index-*.js` 954.72 kB、CSS 80.87 kB，出现既有 >500 kB 警告；桌面端可接受，未做按需拆包。
7. **未宣称门禁全绿**：默认与 ui / ui-evidence 阶段通过；G-08 的 Round-Trip 100+ 样本、G-10 构建证据等仍按各自阶段 SKIP，不在本批结论内。

## 5. 证据文件

- `docs/benchmarks/ui-contrast/ui-cr81-verification.json`（4 条机读断言，G-08）
- `docs/benchmarks/ui-contrast/ui-cr81-math.png`（真实窗口截图）
- `docs/benchmarks/ui-contrast/ui-cr81-menu-native.txt`（A/B/C/D 四段原生菜单 dump）
- `scripts/verify-cr81.mjs`（可复跑：先起 dev 窗口 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`，再 `node scripts/verify-cr81.mjs`）
- `scripts/dump-menu-state.ps1`（Win32 菜单文字 + 勾选/禁用态）
