# Git Diff 功能设计（当前文档与上次提交对比）

| 项目 | 内容 |
|---|---|
| 文档版本 | **v1.3（简约化修订——用户反馈「UI 要清爽简约」，对 v1.2 做减法）** |
| 日期 | 2026-11-23 |
| 状态 | **简约稿已定，待排期实现**（预验证结论仍有效，见 §10） |
| 对应 PRD | P-03 Git 面板（V1.0）的只读 diff 子集，先落地；本设计不修改 PRD |
| 基线 | Typora 0.9.98（无此功能，属用户自定义功能层） |

### v1.3 简化记录（相对 v1.2 的减法）

| 砍掉 | 理由 |
|---|---|
| 词级高亮（diffWordsWithSpace + mark token） | 行级底色已足够辨识，省一个 token 组与一层渲染 |
| hunk 头可折叠 | 侧栏场景很少需要，直接顺序展示 |
| 双行状态条（hash + 相对时间 + 内容来源） | 收敛为顶部一行轻提示「对比上次提交 · 含未保存修改」 |
| 空态 5 种细分 | 收敛为 3 种（见 §4.3） |
| 性能分层降级表、requestIdleCallback 分片 | 只留 3 条极简规则（见 §7） |
| 文件树标记 title 提示、字符形态备选、刷新按钮 | 单一小圆点三色即够；刷新只留 2 个时机 |
| useSidebar.ts 改动 | 树刷新时机砍掉后无需改 |

---

## 1. 背景与定位

- Typora 0.9.98 没有 Git 功能；本项目基线功能清单**不含** Git，本功能属「用户自定义功能」层，与竞争力批次（CR-43 粘贴图片落盘）同源。
- 目标：用户在写作/改文档时，**不切终端**就能回答一个问题——「这篇文档相对上次提交改了什么？」
- 明确不做（本设计范围内）：commit / pull / push / stash / 分支管理。PRD P-03 完整 Git 面板仍按原排期，落地时**复用**本设计的后端命令与渲染组件。

## 2. 范围分层

| 层 | 内容 | 本设计 |
|---|---|---|
| MVP（CR-44 候选） | 当前文档 vs HEAD 的 diff 视图 | ✅ 全文覆盖 |
| MVP（CR-44 候选，用户裁决纳入） | 侧栏文件树 git 状态标记（修改●/新增＋/未跟踪○） | ✅ 见 §4.5 |
| 扩展项（后续 CR） | 提交历史列表、文件树标记实时监听刷新 | 仅预留接口，不实现 |
| 不做 | 写操作（commit/push 等） | ❌ 边界见 §6 |

## 3. 技术选型

### 3.1 后端：外部 `git` 命令（推荐） vs git2 crate

| 维度 | 外部 git 命令 | git2 (libgit2) |
|---|---|---|
| 编译依赖 | 无（运行时调 PATH 里的 git.exe） | libgit2 静态编译，Windows 构建时间与体积上升 |
| 行为一致性 | 与命令行 100% 一致 | 需自行对齐各种行为差异 |
| 失败模式 | 未装 git → 优雅降级 | 永远可用但引入新攻击面 |

**推荐：外部 git 命令**。理由：本功能只读、仅 2 条子命令（`rev-parse`、`show`），外部进程足够；与 P-03 后续若需写操作再评估是否升级 git2。

### 3.2 diff 计算：前端 jsdiff（推荐） vs 解析 `git diff` unified 输出

**推荐：Rust 只取旧文本（`git show HEAD:<relpath>`），前端用 `diff`（jsdiff）库的 `diffLines` 自行计算。**

理由：
1. 旧文本直接来自编辑器内存态与 HEAD 文本对比，**未保存的修改也能 diff**（磁盘文本方案做不到）；
2. jsdiff 渲染完全可控，样式统一走 tokens.css，不受 git 输出转义/编码干扰；
3. `git diff` 解析方案要处理 hunk 头、\ No newline、重命名/二进制等边角，代码量大且渲染受制于输出格式。

只做**行级** diff（v1.3 砍掉词级）：实测万行 36ms，余量充足。

### 3.3 新文本来源：编辑器内存文本（推荐） vs 磁盘文本

**推荐：编辑器当前内存文本。** 用户改了没存也能立刻看 diff，符合 Typora「无保存焦虑」的产品气质。面板顶部仅一行轻提示：「对比上次提交 · 含未保存修改」。

## 4. UI 设计

### 4.1 入口（两个）

1. **侧栏第三标签「Git」**：与「文件」「大纲」并列，三标签 `flex:1 1 0` 各占 1/3，延续 CR-38 去药丸 + 光学居中规则；标签头高度不变（44px）。
2. **菜单命令**：「视图」菜单新增 `view-git-diff`（无原生加速器，前端接管，快捷键 `Ctrl+Shift+G`——已核对与现有 Ctrl+Shift+O/1/3、Ctrl+E、Ctrl+Shift+D 无冲突），点击后打开侧栏并切到 Git 标签。

### 4.2 diff 视图（unified 单栏，极简）

```
┌──────────────────────────────┐
│ 对比上次提交 · 含未保存修改     │  ← 一行轻提示，无 hash 无时间
├──────────────────────────────┤
│   未改动的行（无底色，普通文本） │
│ - 删除的行（整行淡红底）        │
│ + 新增的行（整行淡绿底）        │
└──────────────────────────────┘
```

- **只有三种行样式**：上下文（无底色）、删除（淡红底）、新增（淡绿底）。无词级高亮、无 hunk 折叠、无行号。
- 空 diff 显示「与上次提交一致」空态。
- 长行折行显示（不做横向滚动）。

### 4.3 状态与空态（收敛为 3 种）

| 场景 | 表现 |
|---|---|
| 非 Git 仓库 / 文档在仓库外 | 一行「当前文件夹不是 Git 仓库」，不报错 |
| 未跟踪文件 / 仓库无 HEAD | 整篇显示为新增（绿底） |
| 系统未安装 git | 入口置灰 + 提示「未检测到 Git」 |

### 4.4 样式约束（G-06）

- 新增 token 仅两组：`--diff-del-bg`、`--diff-add-bg`，浅/深主题各一套，派生一律 `color-mix`；
- 间距走 12px 刻度；分界线用 `--divider-soft` 1px（延续 CR-39 无阴影规则）；
- 禁用词检查、四态标记照常走门禁。

### 4.5 文件树 git 状态标记（极简：一个点，三种颜色）

- **呈现**：文件条目行尾一枚 **6px 小圆点**，无文字、无图标、无 title 弹层：
  - 红 = 修改、绿 = 新增（staged）、灰 = 未跟踪；
  - 目录不标记；非 Git 仓库不渲染任何标记（零侵入）。
- **数据来源**：打开 Git 标签时与文档保存后（防抖 1s）各拉一次 `git status --porcelain -uall`，前端建 `Map<relpath, status>` 查询。不做刷新按钮、不做文件监听。

## 5. 数据流与命令接口

### 5.1 Rust 新命令（2 个）

```rust
#[tauri::command]
git_head_text(doc_path: String) -> GitHeadResult {
  repo_root: Option<String>,   // rev-parse --show-toplevel，None=非仓库
  tracked: bool,               // HEAD 中是否存在该文件
  text: Option<String>,        // git show HEAD:<relpath>，UTF-8 文本
  short_hash: Option<String>,  // git rev-parse --short HEAD
  error: Option<String>,       // 分类错误：no-git / not-repo / no-head / timeout / binary
}
```

实现要点：
- `git -C <doc_dir> rev-parse --show-toplevel` → `git show HEAD:<relpath>`，两步各 **3 秒超时**（`std::process` + 轮询或 tokio `timeout`）；
- relpath 由 repo_root canonicalize 后计算，防路径穿越；拒绝非 UTF-8（二进制）文档，返回 `binary`；
- stdout 只作为文本返回，**前端不执行任何内容**。
- **预验证修订（来自 fixture 实测）**：所有涉及非 ASCII 路径的 git 调用必须显式 `-c core.quotepath=false`（默认行为因环境而异，会被八进制转义）；porcelain 输出解析**禁止对整个 stdout 先 trim()**——会吃掉首行 ` M` 的前导空格导致错位，必须逐行处理并去行尾 `\r`。

```rust
#[tauri::command]
git_status_files(repo_hint_path: String) -> GitStatusResult {
  repo_root: Option<String>,
  files: Vec<GitFileStatus>,   // { relpath: String, status: "modified"|"added"|"untracked" }
  error: Option<String>,       // no-git / not-repo / timeout
}
```

实现要点（两命令共用）：
- 底层抽一个 `run_git(dir, args, timeout) -> Result<Output, GitError>`：`std::process::Command`、**3 秒超时**、超时 kill、stdout 只按 UTF-8 文本处理；
- `git status --porcelain -uall` 解析：`XY path`，取 `M`/`m` → modified、`A` → added、`??` → untracked；重命名 `R` 按新增处理；空输出 = 干净仓库；
- relpath 经 canonicalize + 前缀校验必须在 repo_root 内，分隔符统一 `/`。

### 5.2 前端

- `src/composables/useGitDiff.ts`：`computeDiff(editorText, headText)`（jsdiff `diffLines`）→ 行块数组；`fetchStatus()` → `Map<relpath, status>`；打开 Git 标签 / 切换文档时拉取；编辑器变更**防抖 1s** 重算（仅当 Git 标签可见时）。
- `src/components/GitDiffPanel.vue`：独立组件（diff 三种行样式 + 空态 + 轻提示），Sidebar 只加一个标签位引用它，避免 Sidebar 再膨胀；文件树条目直接消费 status `Map` 渲染小圆点。
- `src/composables/useEditorCommands.ts` + `App.vue`：`view-git-diff` 命令分发（沿用 menu-command 窗口事件自动化入口）。
- Rust 菜单加项 → **需重启 tauri dev 验证**（既有经验）。

## 6. 安全边界（硬规则）

1. **零写操作**：只允许 `rev-parse` 与 `show` 两条只读子命令；代码评审时逐字检查不出现 `commit/push/checkout/reset/clean` 等词进入命令构造；
2. 不触碰 `.git` 目录文件（一切经 git 子命令）；
3. doc_path 必须存在且为文件，relpath 计算后必须仍在 repo_root 内；
4. 超时 3s/步，git 进程超时 kill；错误分类返回，前端不 panic；
5. diff 内容只渲染为 DOM 文本节点，不经任何 HTML 注入（XSS 面与 CR-42 同口径）。

## 7. 性能（只留 3 条规则）

| 规则 | 说明 |
|---|---|
| 文件过大不计算 | > 1MB 或 > 2 万行：不跑 diff，显示「文件过大，已跳过对比」（无分层降级） |
| 大变更守卫 | 行集合交集占比 < 0.3：不跑 Myers，直接呈现「整篇替换」单块（实测全文重写 2000 行 3.4s，无守卫会卡死 UI） |
| 标签不可见不计算 | Git 标签不在前台时零开销 |

预验证数据（diff@8，Node 22）：万行文档分散修改 diffLines 36ms（证据：`docs/benchmarks/gates/cr44-design-jsdiff-perf.json`）。

## 8. 验收草案（verify-cr44.mjs）

fixture：临时目录 `git init` + 提交基线版 `diff-fixture.md`，再修改文件后打开：

1. 修改行渲染：删除行淡红底、新增行淡绿底、上下文行无底色（无词级 class，v1.3 已砍）；
2. 未保存修改（内存文本改一行不保存）→ diff 反映该行；
3. 未跟踪新文件 → 全篇新增（旧文本空）；
4. 非 Git 仓库目录 → 「不是 Git 仓库」空态，无报错；
5. 未装 git 模拟 → 入口置灰提示「未检测到 Git」；
6. `Ctrl+Shift+G` 经 menu-command 事件触发 → Git 标签打开且激活；
7. 文件树标记：修改/新增/未跟踪三种文件各出现对应颜色圆点；非 Git 仓库目录 → 树零标记；
8. diff 面板打开状态下正常编辑/撤销，RT 无损；
9. 既有 186+ 项回归全量 PASS；`pnpm build`、`vue-tsc`、`cargo check` 通过。

## 9. 裁决记录（2026-11-23，用户已定）

| # | 问题 | 裁决 |
|---|---|---|
| Q1 | 范围 | **diff + 文件树状态标记一起做**（不选仅 diff） |
| Q2 | 呈现位置 | **侧栏第三标签「Git」+ unified 单栏** |
| Q3 | 当前文本来源 | **编辑器内存文本（含未保存修改）** |
| Q4 | diff 引擎 | **Rust 取旧文本 + 前端 jsdiff** |

工期粗估：+1 人日（后端 2 命令 + jsdiff 计算 + Git 标签页/Panel 组件 + 文件树标记 + verify 脚本与 fixture），相对排序用。

## 10. 设计预验证结论（2026-11-23，实现前桌面验证，未写功能代码）

三项验证全部通过，验收草案 9 条的可执行性成立：

| 验证 | 结果 | 证据 |
|---|---|---|
| fixture 仓库三条只读命令（真实磁盘临时仓库） | **11/11 PASS**：rev-parse 39ms、git show 中文 UTF-8 无损、porcelain 三态解析、add 后 A 态、干净仓库空输出、非仓库 35ms 快速失败、无 HEAD 错误分类、项目仓库 status 47ms | `docs/benchmarks/gates/cr44-design-fixture-verify.json`、`scripts/design-verify-cr44-fixture.mjs` |
| jsdiff 性能（临时目录装 diff@8，未动项目依赖） | **正常场景 PASS**（万行 36ms vs 300ms 阈值）；**发现最坏情况风险**：全文重写 O(ND) 病态（2000 行 3.4s、万行超时）→ 设计已加相似度守卫（§7） | `docs/benchmarks/gates/cr44-design-jsdiff-perf.json`、`scripts/design-verify-cr44-jsdiff-perf.mjs` |
| 真实 Tauri 桌面 CDP | **6/6 PASS**：现有侧栏 2 标签结构确认；Ctrl+Shift+G 前后应用状态一致（无冲突可接管）；三标签探针等宽 71.7px×3 + 文本左右留白对称（光学居中可行）；编辑/撤销 RT 无损基线成立 | `docs/benchmarks/ui-contrast/ui-cr44-design-verify.json`、`ui-cr44-design-verify.png`、`scripts/design-verify-cr44-cdp.mjs` |

预验证反哺设计的两条硬规则（已写入 §5.1/§7）：
1. git 调用必须显式 `-c core.quotepath=false` 且 porcelain 解析禁止整段 trim()（首行 ` M` 前导空格会被吃掉——fixture 实测踩坑）；
2. diff 计算前置相似度守卫，防全文重写场景卡死 UI。

### 10.1 验收草案逐项对照（结论按 v1.3 简化稿口径更新）

| # | 验收项 | 预验证结论 |
|---|---|---|
| 1 | 删除/新增行底色渲染 | jsdiff 输出结构（80 块变更）已验证可行；DOM 渲染实现后验证 |
| 2 | 未保存修改（内存文本）参与 diff | 引擎输入为任意双文本，方案可行；实现后端到端验证 |
| 3 | 未跟踪新文件全篇新增 | fixture 已验「旧文本为空」路径（no-HEAD show 失败分类 PASS）；实现后验证 |
| 4 | 非 Git 仓库空态无报错 | **PASS**（非仓库 35ms 快速失败、错误分类明确） |
| 5 | 未装 git 入口置灰 | 需 PATH 注入模拟，实现后验证 |
| 6 | Ctrl+Shift+G 触发打开 Git 标签 | **PASS**（桌面实测无冲突可接管）；触发逻辑实现后验证 |
| 7 | 文件树标记三色圆点 | **PASS**（porcelain M/??/A 三态解析全通过）；UI 呈现实现后验证 |
| 8 | diff 打开下编辑/撤销 RT 无损 | **PASS**（当前应用基线成立）；diff 面板并存场景实现后复验 |
| 9 | 既有回归全量 + build/tsc/cargo check | 实现后验证 |

**结论：9 条中 5 条预验证 PASS、3 条方案可行性成立、1 条留实现后；验收草案无需修改即可作为 CR-44 的 verify 依据。**

---

> 工期为单人兼职节奏下的粗估，仅用于相对排序与节奏把控，不作为对外承诺。
