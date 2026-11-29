# P-04 双链：反向链接、出链与关系图

- 日期：2026-11-29
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780，CDP `:9333`，dev
- 命令：`cargo test --lib links`；`node scripts/verify-p04.mjs`；`pnpm build`；`pnpm gates:ui`
- 结论：Rust **3/3 pass**，真实窗口 **6/6 pass**，构建与 G-06 通过；人工验收待签字。

## 1. 范围

P-04 只做纯文件扫描，不把双链变成私有格式：

1. 扫描工作区 `.md` 中的 `[[目标]]`、`[[目标#标题]]`、`[[目标#标题|别名]]`。
2. 忽略 fenced code 与行内 code 内的 `[[...]]`。
3. 解析顺序：相对路径优先；否则唯一文件名匹配；同名多文件视为歧义，不猜测。
4. 当前文档展示反向链接、本页出链、未解析链接。
5. 关系图用 SVG 展示已解析节点与边，点击节点打开文档。
6. 重命名 `.md` 后扫描旧名引用；未解析则提示「N 处引用未同步」，不静默改写磁盘。

## 2. 实现

### Rust `src-tauri/src/links.rs`

- `workspace_links(root, docPath?)` 注册为 Tauri 命令。
- 扫描上限：2000 篇、单篇 1MB、目录深度 32；跳过 `.git / node_modules / .obsidian / .trash / target` 与 symlink。
- `extract_links` 逐行扫描，围栏 code 整段跳过；行内 code 用等长空格掩码，保留列号。
- `display_path` 去掉 Windows canonical `\\?\` 前缀，保证前端用普通绝对路径打开。
- 解析结果同时给出 `files / links / backlinks / outgoing / unresolved / nodes / edges / ambiguous`。

### 前端

- `src/composables/useWorkspaceLinks.ts`：工作区根优先级为 `xinfeimd-workspace-root` → `xinfeimd-quick-open-root` → 当前文档父目录。
- `src/components/LinkPanel.vue`：反链 / 出链 / 未解析三段列表、刷新、可展开 SVG 关系图；点击条目或节点读取文件并打开。
- `src/components/Sidebar.vue`：头部增加「链接」第三 tab，接收 `currentDocPath`。
- `src/App.vue`：把 `filePath` 传给 Sidebar，文档切换时链接面板自动刷新。
- `src/components/FileTreePanel.vue`：打开文件夹写入工作区根；`.md` 改名后调用 `workspace_links`，旧名仍在未解析列表中则显示明确警告。

## 3. 验证

### Rust 单测

`cargo test --lib links`：3/3 pass。

1. `extracts_and_ignores_code`：3 条有效链接、2 条反链、1 条未解析；行号/列号正确；反引号与围栏内不计。
2. `duplicate_basename_is_ambiguous`：同名 `dup.md` 不解析，`dir/only` 正常解析。
3. `outgoing_and_backlinks_use_document_path`：双向文档的出链/反链按当前路径正确切换。

### 真实窗口

`node scripts/verify-p04.mjs`：6/6 pass。

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| P-04-SCAN | 5 篇文档、5 条链接、反链 1、出链 4、未解析 2、歧义 1 | pass |
| P-04-CODE | `code.md` 的出链为 0，行内/围栏内 `[[...]]` 被忽略 | pass |
| P-04-UI | 侧栏「链接」激活；反链 1、出链 4、未解析 2，无错误 | pass |
| P-04-GRAPH | SVG 2 节点、2 条已解析边（alpha ↔ beta） | pass |
| P-04-OPEN | 点击反链打开 `beta.md`，编辑器出现 `Beta` | pass |
| P-04-RENAME | `alpha.md` 改名后，`beta.md` 的 `[[alpha]]` 进入未解析，供 UI 警告 | pass |

### 构建 / 门禁

- `pnpm build`：415 modules，JS `1,151.04 kB`、CSS `98.16 kB`，通过。
- `pnpm gates:ui`：PASS 4 / FAIL 0；G-06 PASS。

## 4. 已知边界

1. 只识别 `[[...]]`；不解析普通 Markdown 相对链接 `[text](path.md)`。
2. 别名/标题只用于显示，不生成 heading 级反向链接。
3. 同名文件歧义不自动选择；在「未解析」中列出，需用户改用相对路径。
4. 重命名目前只告警，不自动批量改写引用；这是刻意的「不静默改盘」口径。
5. 关系图为轻量圆形布局，最多展示 24 个有连边节点，不做缩放/拖拽。
6. 人工验收未签字，`human_signature` 仍为 `null`。
