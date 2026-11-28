# CR-87 代码块语言切换与多语言高亮

- 日期：2026-11-28
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780，CDP `:9333`
- 命令：`node scripts/verify-cr87.mjs`
- 结论：**8/8 pass**；`pnpm build`、`pnpm gates:ui` 通过。

## 1. 本轮改动

1. 每个代码块右上角增加语言选择器，覆盖 39 项：纯文本 + JavaScript / TypeScript / HTML / CSS / SCSS / Less / JSON / YAML / TOML / Markdown / XML / SQL / GraphQL / Bash / Shell / PowerShell / Python / Java / Kotlin / Scala / Go / Rust / C / C++ / C# / PHP / Ruby / Swift / Dart / R / Lua / Perl / Objective-C / Dockerfile / Makefile / INI / Diff / Plain Text。
2. 切换语言只改 `code_block.language`，Markdown 围栏同步为 ` ```lang `；正文、撤销、复制、保存仍由 ProseMirror 管理，不被高亮改写。
3. 高亮使用 `highlight.js` 输出 token，再换算为 `hljs-*` 行内装饰；颜色走既有 `--code-hl-*` token，浅色/深色自动切换。单块超过 20000 字符不渲染高亮，避免大文件卡顿。
4. `math` 代码块由公式插件接管，不插入语言选择器，避免遮挡公式。
5. 常见围栏别名收敛：`js/mjs/cjs→javascript`、`ts/tsx→typescript`、`yml→yaml`、`md→markdown`、`py→python`、`sh/zsh→bash`、`rs→rust`、`cs→csharp` 等；`html/htm` 在选择器里保留 **HTML** 身份，只在引擎侧映射到 `xml` 语法。
6. 新增 `highlight.js@11.12.0`；`src/plugins/codeBlockLanguage.ts` 为插件本体，`MilkdownInner.vue` 接入，`editor.css` 增加 32px 头部预留、4/8px 定位与 token 配色。

## 2. 交互与样式

- 选择器高 22px、字号 11px、边框 `--border`、背景 `--bg-menu`，悬停边框转 `--accent`，聚焦显示统一 focus ring。
- `pre.has-code-lang` 预留 32px 顶部空间，选择器绝对定位 `top:4px; right:8px`；实测选择器底边 47、正文首行 55，间距 8px，不压首行代码。
- token 映射：keyword/built_in/type/literal 用 `--code-hl-keyword`，string/attribute 用 `--code-hl-string`，comment/meta 用 `--code-hl-comment`，number/symbol 用 `--code-hl-number`，title/function/attr 用 `--code-hl-func`。

## 3. 真实窗口验证

`node scripts/verify-cr87.mjs` 产出 `docs/benchmarks/ui-contrast/ui-cr87-verification.json`：

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| 真实编辑器写入 4 个代码块 | `ok=true`、文档 157 字符 | pass |
| 每块一个选择器、数学块除外 | `pre=4`、`pickers=3`、`mathPicker=false` | pass |
| 语言选项数量 | `options=39`，值 `javascript/python/toml` | pass |
| 三语言高亮 | `tokens=[6,4,2,0]`，keyword/string 均出现 | pass |
| 切换 Python | 首块围栏 ` ```python `、选择器值 `python`、token 2 | pass |
| HTML 身份与切回 JS | ` ```html ` 仍显示 `html`；切回 ` ```javascript ` | pass |
| 选择器不压正文 | `inside=true`，选择器底 47、正文顶 55、间距 8px | pass |
| 深色 token | `theme=dark`，keyword `rgb(163, 213, 254)` | pass |
| 异常 | 无未捕获异常、无 console error | pass |

回归：

- `pnpm build` → vue-tsc + vite build 通过（406 modules；JS 1,126.39 kB、CSS 86.72 kB，仅有既有 chunk >500kB 警告）。
- `pnpm gates:ui` → G-01/02/03/06 PASS，非刻度间距 0。
- `git diff --check` → 无空白错误。

## 4. 证据截图

均为 1200×780 真实窗口、2 倍像素（2400×1560）：

- `ui-cr87-code-light.png`：浅色，三个带选择器的代码块（JavaScript / Python / TOML）+ 数学块无选择器。
- `ui-cr87-code-dark.png`：深色，同一文档，选择器与 token 可读，keyword 为 `#a3d5fe`。

## 5. 已知边界

1. 高亮是视图装饰，不写入文档；导出 HTML 时仍按既有导出链路输出原始代码块，不额外嵌入 highlight.js 样式。
2. TOML 复用 highlight.js 的 INI 语法，键值、字符串、注释可着色，但 TOML 专有的表头嵌套不会比 INI 更精细。
3. 单块 20000 字符上限：超长代码块保留语言选择器，但不渲染 token，避免整篇重排卡顿。
4. 选择器为原生 `<select>`，下拉面板样式由系统 WebView2 决定，不跟随应用主题重绘。
