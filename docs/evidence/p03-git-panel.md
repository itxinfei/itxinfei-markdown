# P-03 Git 面板：stage / commit / pull / push

- 日期：2026-11-29
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780，CDP `:9333`，dev
- 命令：`node scripts/verify-p03.mjs`；`pnpm build`
- 结论：机器验证 **12/12 pass**，构建通过；人工验收待签字。

## 1. 范围

P-03 在原有只读 Git diff 浮层上补齐仓库写操作：

1. 状态：仓库根、分支、upstream、ahead/behind、porcelain 更改列表、已暂存数。
2. 逐文件暂存、全部暂存；暂存后文件标记「已暂存」。
3. 填写提交说明后显式提交；**只提交已暂存内容，不自动 stage**。
4. `pull --ff-only`：分叉或冲突时失败返回，不覆盖工作区。
5. `push`：无 upstream / 无远端 / 鉴权失败时原样报错，不静默成功。
6. 失败原因映射为中文，面板显示红字错误；成功后刷新真实仓库状态。

## 2. 实现

### Rust

- `src-tauri/src/lib.rs` 新增 `git_status / git_stage / git_commit / git_pull / git_push` 并注册到 `invoke_handler`。
- `git_status`：`git rev-parse --show-toplevel` 取仓库根；`git status --porcelain` 解析 `code/path/staged/untracked`；`rev-parse --abbrev-ref @{upstream}` 与 `rev-list --left-right --count HEAD...@{u}` 取 upstream/ahead/behind。
- 写操作统一走 `run_git_action`：独立 argv、无 shell、`GIT_TERMINAL_PROMPT=0`、30s 超时、stdout/stderr 捕获。
- `git_stage` 对每个相对路径做绝对路径 / `..` 穿越校验，再执行 `git add -A -- <paths>`；`git_commit` 只执行 `git commit --message=<text>`；`git_pull` 固定 `pull --ff-only`；`git_push` 执行 `git push`。

### 前端

- 新增 `src/composables/useGitRepo.ts`：`state / busy / message / notice / error`；`refresh / stage / stageAll / commit / pull / push`；动作结束后统一刷新。
- 重写 `src/components/GitDiffPopup.vue`：480px 宽、66vh 高，包含分支/upstream、更改列表、逐文件暂存、全部暂存、提交输入、拉取/推送、错误提示与当前文件 diff；全部样式使用既有 token。
- 保留 `useGitDiff / GitDiffPanel` 的只读 diff 语义；`App.vue` 的 `view-git-diff`、状态栏 `gitStats` 入口不变。

## 3. 真实仓库验证

`node scripts/verify-p03.mjs` 使用临时仓库 + bare 远端 + 第二个 clone，产出 `ui-p03-verification.json`：

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| P-03-STATUS | `master / origin/master`，`behind=1`，工作区 0 项 | pass |
| P-03-PANEL | 面板显示 `master`、`origin/master ↓1`；拉取/推送/提交入口存在 | pass |
| P-03-PULL | 点击拉取后 `behind=0`，远端新增 `remote.md` 出现在本地，工作区干净 | pass |
| P-03-LIST | status 2 项；面板列出 `note.md`、`untracked.md`，逐文件暂存按钮存在 | pass |
| P-03-STAGE | 只暂存 `untracked.md`：`staged_count=1`，其 `staged=true`，`note.md` 仍 `staged=false` | pass |
| P-03-COMMIT | 提交后 `ahead=1`；HEAD 只含 `untracked.md`；`note.md` 仍在工作区 | pass |
| P-03-DIFF | 当前文件对比完成，截图无「正在对比」占位 | pass |
| P-03-PUSH | 全部暂存并提交后 `ahead=2`；push 后 `ahead=0`；远端 HEAD = 本地 HEAD | pass |
| P-03-GUARD | `../escape.md` 返回 `path-escape`；空提交说明返回 `empty-message`；非仓库返回 `not-repo` | pass |
| P-03-DIVERGE | 分叉时 `pull` 返回 `Not possible to fast-forward`；本地保留 `P03LOCAL-DIVERGE`，未写入远端内容 | pass |
| P-03-NO-UPSTREAM | 无 upstream 的 push 返回 `no upstream branch`，不静默成功 | pass |
| P-03-UI-ERROR | 分叉后点击拉取，面板显示「远端与本地已分叉，无法快进…」红字错误 | pass |

补充：第一次运行因 fixture 未执行 `git fetch`，本地 `origin/master` 引用仍是初始提交，`behind=0`；补 fetch 后复现真实落后状态并通过。

## 4. 构建

- `pnpm build`：`vue-tsc --noEmit` + vite build 通过，411 modules，JS `1,144.42 kB`、CSS `95.44 kB`。
- `pnpm gates:ui`：G-06 token 门禁 PASS；G-02 因子库基线仍是 CR-86、P-02 的 PRD 改动未重取基线而 FAIL，属基线治理项，不是 P-03 代码问题。

## 5. 已知边界

1. `git pull` 只有 `--ff-only`，不提供 merge/rebase；分叉时要求用户先手动处理，符合「不静默覆盖」口径。
2. `git_commit` 只提交已暂存内容，不提供 amend / 签名 / 提交模板。
3. 状态列表对重命名路径按 `git status --porcelain` 原样展示；暂存重命名条目尚未专项验证。
4. 鉴权依赖用户本机 Git 凭据；`GIT_TERMINAL_PROMPT=0` 下不会弹出交互登录，失败会返回错误。
5. 人工验收未签字；`human_signature` 仍为 `null`。
