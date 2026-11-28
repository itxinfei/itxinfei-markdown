# P-02 工作区全文检索

- 日期：2026-11-28
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780，CDP `:9333`，dev
- 命令：`node scripts/verify-p02.mjs`；`cargo test --lib search`；`pnpm build`
- 结论：机器验证 **5/5 pass**，Rust 单测 **4/4 pass**，构建通过；人工验收待签字。

## 1. 范围

P-02（F-26 官方插件集）要求在工作区内按**正文**检索 Markdown 文件，而不是只按文件名过滤。本轮交付：

1. Rust 侧倒排索引：CJK 按连续汉字生成二元组，英文 / 数字按长度 ≥2 的单词切分，文件路径也进入倒排表。
2. 磁盘持久化：索引按根目录 canonical hash 落到 `%APPDATA%\com.xinfeimd.app\search-index\<hash>.json`，先写临时文件再替换。
3. 增量刷新：以 `mtime + size` 判定变化，只重算变化文件；删除文件时先摘除 postings，再清理文件条目。
4. 前端双模式：快速打开面板增加「文件 / 正文」标签；正文查询 180ms 防抖，显示命中文件、1-based 行号、相对路径与单行片段。
5. 命中定位：选择正文结果后读取文件，用 ProseMirror 文本节点定位第一处匹配，设置选区并滚动到可视区。

## 2. 实现

### Rust

- 新增 `src-tauri/src/search.rs`。
- `SearchFile { path, mtime_ms, size, terms, preview }` 保存文件元数据与词频；`postings: HashMap<String, Vec<(file_id, term_count)>>` 保存倒排表。
- 查询对多个 term 取候选交集，按词频与路径命中加权排序；命中后读取候选文件生成 snippet、行号、列号。
- 单字中文查询没有二元组，走一次受限线性扫描，保证可用性。
- 命令：`workspace_search(root, query, limit?)`、`rebuild_workspace_index(root)`；返回 `indexed / changed / removed / tookMs / results`，结果字段 `path / name / line / column / snippet / score`。
- `src-tauri/src/lib.rs` 注册 `mod search`、两个命令，并在 setup 中 `app.manage(search::SearchState::default())`。

### 前端

- `src/composables/useQuickOpen.ts`：新增 `mode: "files" | "content"`、`contentResults`、`contentMeta`、`activeCount`、`setMode`、`rebuildIndex`；正文查询防抖 180ms，最多 50 条。
- `src/components/QuickOpen.vue`：增加「文件 / 正文」标签、正文结果列表（文件名、第 N 行、相对路径、片段）、索引状态与「重建索引」按钮。
- `src/App.vue`：`onOpenFile(path, content, match?)` 增加可选命中参数；`locateMatch` 遍历 `textblock` 及子文本节点换算位置，`revealMatch` 设置选区并 `scrollIntoView`，不依赖源码行号。
- `src/styles.css`：新增 `.quick-open-head / .quick-open-tabs / .quick-open-tab / .quick-open-meta / .quick-open-line / .quick-open-snippet`，全部引用既有 token。

## 3. 真实窗口验证

### 3.1 命令与增量

`node scripts/verify-p02.mjs` 产出 `ui-p02-verification.json`：

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| P-02-CMD | docs 根 66 篇（含本文档），热索引 `changed=0`、`tookMs≈48`；命中 `PRD.md` 第 406 行、列 3，score 91 | pass |
| P-02-INCREMENTAL | 首次 `indexed=2, changed=2`；改一个文件后 `changed=1`，新词命中 1，旧词 0 | pass |
| P-02-DELETE | 删除后 `indexed=1, removed=1`，被删正文 0 命中 | pass |
| P-02-UI | 「文件 / 正文」标签可见；正文页 2 条命中（PRD.md、本文档）；meta「索引 66 篇 · 47–48 ms」 | pass |
| P-02-OPEN | 点击命中后编辑器选区为「工作区全文检索」 | pass |

补充：单标签时标签栏按 UI-L06 隐藏，`.doc-tab.active` 为空，因此 P-02-OPEN 以编辑器选区为准。

### 3.2 单测与构建

- `cargo test --lib search -- --nocapture`：4/4 pass，覆盖 CJK 二元组、建索引检索、两文件增量只重算变化文件、删除文件摘除。
- `pnpm build`：vue-tsc + vite build 通过，410 modules，JS `1,138.55 kB`、CSS `91.89 kB`；仅既有 chunk >500kB 警告。

### 3.3 截图

`ui-p02-workspace-search.png`：1200×780 真实窗口，2 倍像素；正文搜索浮层显示「文件 / 正文」、命中 `PRD.md` 第 406 行与本文档、单行片段、相对路径、索引 66 篇与耗时；恢复草稿弹窗已关闭，无遮挡。

## 4. 已修问题

1. `refresh` 原在 `index.files.iter_mut()` 内调用 `remove_postings(index)`，双重可变借用；改为先收集 `removed_ids`，循环结束后再摘 postings、清 entry。
2. Windows `Path::canonicalize()` 返回 `\\?\E:\...`；`rebuild` 原把 `index.root` 写成未规范化路径，而 `ensure_index` 用 canonical 比较，导致每次查询都全量重建。改为 `index.root = path_key(root)` 后，docs 热索引 `changed=0`，夹具第二次 `changed=1`，删除 `removed=1`。
3. 正文片段原从命中位置前 40 字开始，表格行会从行中截断；改为从行首开始取 120 字，片段可读。
4. 移除 `useQuickOpen.ts` 中 `window.__p02` 调试写入，验证脚本改用真实 UI 文本断言。
5. 打开大文档后编辑器序列化回写会触发 `MutationObserver`，原 80ms 抑制窗口不足，PRD 在 30s 自动保存后曾被整篇重排。`writeMarkdown` 抑制窗口延长到 500ms，并让真实 `input` 事件绕过抑制；P-02 打开 PRD 后等待 35s，`git status` 保持干净，未再自动改写源文件。

## 5. 已知边界

1. `ensure_index` 每次查询都会重写整份索引（docs 约 4.0MB）；热查询仍为 47–49ms，但首次 UI 查询可能被序列化 / 写盘拖慢。是否在无变化时跳过写盘，留待性能专项决定。
2. 索引只覆盖 Markdown；`quick_open_scan` 仍有 `MAX_FILE_LIST=500` 上限，P-02 的 `collect_md` 不设 500 上限。
3. 单字中文查询走受限线性扫描，不建单字 postings；长文档库的极端单字查询未做基准。
4. 人工验收未签字；`human_signature` 仍为 `null`。
