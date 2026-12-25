# 变更记录

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.0.0/)，版本号遵循语义化版本。

## v0.3.1（2026-12-25）

### 修复

- fix: 演示数据旧代号 xfdj/xfwl 改为 itxinfei-onsite/logistics
- fix: 清理旧代号，修复 Gitee 发布地址与 og-card 本机路径

### 文档与维护

- docs: 官网与演示链接切换到 Cloudflare Pages
- chore: 补齐开源协作基建（CODEOWNERS / dependabot / 行为准则）
- chore(ui): 门禁修复与文档同步（CR-118/CR-119），删除遗留 tokens.css 并入库 UI 基线
- docs(readme): 开头点明克隆后跑不起来是正常的，避免重复提问
- style: 去重重复的 Noto Sans SC 画布字体声明
- style: 字体栈统一 Noto Sans SC 优先，清理商业字体声明
- style: 全站字体改用免费可商用的思源黑体（Noto Sans SC），清除商业字体声明
- chore: 升级 pnpm 12.23.0 并重生成 lockfile
- docs: 同步官网最新构建产物
- chore: 前端依赖去 ^/~，钉精确版本
- chore: .gitignore 补充 .env 本地配置忽略规则


## 未发布

### 新增

- P-02 工作区全文检索：Rust 倒排索引（CJK 二元组、ASCII 词、路径）、磁盘持久化、按 `mtime + size` 增量刷新与删除摘除；快速打开增加「文件 / 正文」双模式，命中显示行号、单行片段并可定位选区。
- P-03 Git 面板写操作：状态 / 分支 / upstream / ahead-behind、逐文件与全部暂存、只提交已暂存、`pull --ff-only`、push 与中文失败提示；分叉时不覆盖工作区。
- P-04 双链：Rust 纯文件扫描 `[[...]]`（忽略 code、唯一文件名/相对路径解析），侧栏「链接」视图展示反链/出链/未解析与 SVG 关系图；`.md` 改名后旧引用进入未解析并明确告警。
- P-05 模板：模板以普通 `.md` 存应用配置目录，首次写会议纪要/周报/技术方案；保存/导入/导出/插入均保持 Markdown；`编辑 → 插入模板…` 打开 540px 管理面板。
- P-07 看板：解析第一张 GFM 表格为待办/进行中/已完成三列；拖拽改状态、卡片标题直接编辑、列内新建卡片；只改目标单元格，表格外正文原样保留。边界：仅首张表、触屏拖拽未覆盖、整篇回写可能重置撤销栈。
- 侧栏减负（CR-108）：顶部只保留「文件 / 大纲」；「链接关系」从侧栏标签移到原生「视图」菜单，「看板」同址，均以独立弹窗打开（820px / 960px）。弹窗内反链/出链、点击跳转、三列看板拖拽/改名/新建全部保留，链接跳转后自动收起；历史 `links/kanban` 侧栏视图值回退大纲。
- P-08 每日笔记 + P-12 写作统计：`文件 → 每日笔记`（Ctrl+Shift+D）按本地 `YYYY-MM-DD.md` 创建或只读打开，已有文件绝不覆盖；`写作统计` 与状态栏同口径（CJK 单字 + 连续 ASCII），显示字符/行/段落/标题/阅读分钟、目标字数进度，并可导出 Markdown 报告。边界：无独立日记目录偏好；导出原生保存框未自动点击验证。
- P-09 思维导图：段落菜单与右键「插入」增加标准 ` ```mermaid mindmap ` 模板，复用 Mermaid 渲染器，磁盘仍是普通 Markdown，无私有存储。
- P-10 中文拼写与标点：视图层波浪线覆盖常见错字、叠字、连续标点，支持自定义词表；跳过代码块/公式/行内代码/链接，偏好可关，导出剔除装饰。边界：保守子集，不含「的地得」上下文判断。
- P-11 从远程仓库拉取：仅 `git clone --depth 1 --single-branch`，拒绝 `file://` 与 URL 内嵌账号密码；私有仓库鉴权交系统 Git 凭据，应用不接收、不保存 token，不提供 push；成功后文件树直接加载该目录。
- UI-W03 浮动格式栏默认开启：无记录时选中文字即出现 6 个格式按钮，偏好关闭即时生效，恢复默认回到开启。
- UI-F02 六态补齐：7 类代表控件补 active / disabled / 输入 hover / 导出行选中，矩阵由 27/42 提升到 42/42。
- 导出完整性：克隆实时编辑 DOM 并内联 `tokens.css` / `editor.css`，保留表格、任务列表、代码高亮、KaTeX、GitHub Alert；本地图片转 data URL，换目录仍可见。
- Mermaid 11.13：` ```mermaid ` 块生成预览，源码折叠、点击恢复编辑；支持 flowchart / sequence / class / state / gantt / pie，错误只影响当前块并显示源码；导出保留 SVG。
- 用户自备主题：偏好外观页导入 `.css`，自动映射 Typora `#write/body/.md-fences/.md-table` 选择器，仅作用编辑区；浅深切换不重启仍生效，可移除。
- 英文拼写检查：内置 MIT 离线词表，Worker 查词、视图波浪线，跳过代码/公式/链接与全大写缩写，CJK 不参与；偏好默认开启、即时关闭，导出剔除装饰。
- 打开大文档时延长程序性写入抑制窗口，避免编辑器序列化回写触发自动保存、重排源文件。

### 修复

- 门禁修复与文档同步（CR-118，用户 2026-12-24「all」）：删除遗留模板 `src/tokens.css`（G-06 裸色值 20→0）；`check-gates.mjs` G-02 基线 hash 按 LF 归一消除 Windows CRLF 误报；`ui-style.mjs` 在 `ui-style-baseline.json` 缺失时直接失败（exit 2）并拒绝自动生成，存量基线文件随仓库入库；`.github/workflows/gates.yml` 改为仅跑 `pnpm build`（内部文档按 922fb3d 不随仓，doc/UI 门禁改本地执行）；PRD 4.11/4.12 与 UI-F10/K06/AP-03/AP-14 的 AI 条款按 CR-112 落实删除（保留编号满足 G-03）；基线随 CR-118 重取。
- PRD/契约 AI 条款全量同步（CR-119，用户 2026-12-24）：PRD 1～19 章现行 AI 条款统一标注 CR-112 已删除/失效并保留 F-28～F-31、M-10、11 条验收结构；契约 C-03/04/05/10/11/13/14、G-11、RTM 补失效注记（v1.33）；稳定性方案 v1.9、Typora 清单 v1.5、CLAUDE v1.35 同步；`scripts/ui-style.mjs` 提示改为 pnpm；`.github/workflows/gates.yml` 增加 `pnpm ui:check`；重取 CR-119 基线。
- 菜单二次精简（CR-116，用户 2026-12-04「可以」）：「主题」顶层菜单取消，浅色 / 深色平铺到「视图」末尾（不开子菜单，维持 ≤2 层）；原生「编辑 → 复制为 HTML」移除，右键菜单仍保留该入口。顶层菜单 7→6、叶子项 84→83（文件 14 / 编辑 13 / 段落 16 / 格式 7 / 视图 13 / 帮助 2）；真机 6/6 PASS（`ui-cr116-verify.json`）。
- 菜单精简 + 状态栏默认显示（CR-115，用户 2026-12-04「菜单精简 + 状态栏默认显示」）：原生菜单叶子项 99→84（顶层仍 7 个），「文件 → 打开」（打开 / 打开文件夹 / 从远程仓库拉取）、「编辑 → 选择」（8 项选择类命令 + 删除当前词）、「段落 → 告警块」（5 种类型）、「视图 → 缩放」（放大 / 缩小 / 实际大小）四组收为子菜单，删除「新建窗口」；所有子项 id 与前端 `dispatchMenu` 处理保持不变。状态栏由「默认隐藏 + 底部热区浮现」改为默认常显，偏好设置 → 外观新增「状态栏 · 自动隐藏」开关（缺省关），切换即时生效；真机 6/6 PASS（`ui-cr115-verify.json`）。顺带修 `dump-native-menu.ps1`：改用 `GetMenuItemInfoW` 的 `fType` 判分隔线，修正子菜单被误标为「[分隔线]」。
- 界面去噪（CR-114，用户 2026-12-04「界面 UI 差距还是太大了」）：英文拼写与中文检查改为默认关闭（技术文档里品牌名/API 名被离线词表全量误判，105 词样张可见 6 处红波浪线且连片，真机 `.spell-error` 6→0）；表格由「全网格 + 斑马纹」改为「只有横线 + 表头 2px 下边线 + 末行无下边线」；代码块语言选择器改为悬停/聚焦才显示，去掉 `padding-top:32px` 常驻留白；关闭 WebView2 默认右键菜单，避免与自定义菜单重入。

### 移除

- Git 相关功能整体移除（CR-117，用户 2026-12-04「不要 git 相关的功能」）：删除 Git 变更对比浮层与面板（`GitDiffPopup.vue` / `GitDiffPanel.vue` / `useGitDiff.ts` / `useGitRepo.ts`）、远程仓库拉取（`RemoteCloneDialog.vue`）、状态栏 Git 统计字段与 Ctrl+Shift+G、视图菜单「Git 变更对比」与文件菜单「从远程仓库拉取」；Rust 删除 `git_clone_remote` / `git_head_text` / `git_status` / `git_stage` / `git_commit` / `git_pull` / `git_push` 七个命令及相关内部函数与结构体（lib.rs 2122→1650 行）；同步删除 3 个验证脚本与 8 份证据。真机 7/7 PASS。
- AI 能力域整体删除（CR-112，用户 2026-12-03 指令「AI 功能删除，相关的文档也删除」）：侧栏 AI 第三视图与 `AiPanel.vue` / `useAi.ts`、Rust `ai` 模块与 7 个 `ai_*` 命令、`keyring` / `reqwest` / `futures-util` / `tokio` 依赖全部移除；PRD 4.11 / 4.12 两节、UI-F10 / UI-K06 的 AI 条款、功能清单 L3 口径、7 份 AI 证据与 14 张 AI 截图/JSON 同步删除。`rag_search` 底层检索保留但无 UI 入口。

### 优化

- 首屏瘦身（CR-113）：偏好设置 / 关于 / 写作统计 / 远程克隆 / 模板 / Git diff / 链接关系 / 看板 8 个低频弹窗改为 `defineAsyncComponent`，模板补 `v-if` 打开前不实例化；删除 AI 遗留的 `replaceMarkdown` 死代码链路。首屏 JS 1186.7→1134.2 KB、CSS 108.9→76.0 KB；idle 工作集 184.91→171.14 MB（-13.77 MB / -7.4%），JS 堆 17.6 MB / DOM 170 节点；真实窗口 5/5（`node scripts/verify-cr113-lazy-panels.mjs`）。release 构建（`tauri build --no-bundle`）复测：首屏 JS 1,150.15 kB / CSS 77.18 kB，8 个弹窗各自独立 chunk（PreferencesModal 27.42 kB 等）；idle 工作集 **184.91→161.15 MB（-23.76 MB / -12.9%，release 口径）**，G-15 由 FAIL 回 PASS（release 11 PASS / 1 FAIL / 3 BLOCK）；release 真机探针 `node scripts/verify-cr113-release.mjs` PASS（空闲仅 2 个 JS chunk、点侧栏「设置」后 +1 个 chunk 并正常弹出、JS 堆 7.2 MB / 321 节点）。

### 验证

- CR-111 UI-H03 关闭：Win32 `GetMenu` / `GetSubMenu` / `GetMenuItemRect` 实测原生菜单——7 个顶层菜单（21/26/24/8/16/2/2 项）、仅「文件 → 导出 → 自定义导出」3 层、菜单项行高 19px；按 UI-K03 登记例外 EX-01 / EX-02（`docs/evidence/ui-exceptions.md`，2/6）；右键 DOM 菜单 28px、快捷键右边界差 0 沿用 CR-86；H03 ☑，打勾 67→68/73，G-08 仍 BLOCK（68/73）。
- CR-110 门禁口径修正：G-13 允许「方案已书面判 N/A 且带 CR 编号」的演练项免交证据文件，S-07 按 CR-65 免交后 G-13 报错由 3 项收敛为 `S-02 / S-05` 两项（仍 FAIL，未放宽）；UI-L05 数值对齐 270px / 180～400px；`--stage=doc|ui|ui-evidence` 三门禁 PASS，`--stage=release` 11 PASS / 1 FAIL / 3 BLOCK。
- CR-109 UI 证据收口（真实 Tauri 桌面窗口 CDP 9222）：`node scripts/verify-l06.mjs` 11/11、`verify-f08.mjs` 6/6、`verify-k05.mjs` 5/5，`verify-l02.mjs` 6/6（原生加速器 CmdOrCtrl+Shift+1/3 登记 + IPC 等价事件切换 + 折叠态居中 0px）；L02 物理按键因 Windows 前台窗口抢占未注入成功，维持未打勾待人工按一次；`pnpm build`、G-06 通过；UI 打勾 67→70/73，G-08 仍 BLOCK。
- 真实窗口 `node scripts/verify-p02.mjs` 5/5；Rust `cargo test --lib` 4/4；`pnpm build` 与 `pnpm gates:ui` 通过。
- 真实窗口 `node scripts/verify-p03.mjs` 12/12（临时仓库 + bare 远端）；`pnpm build` 通过；G-06 PASS，G-02 待按 CR 重取基线。
- Rust `cargo test --lib links` 3/3；真实窗口 `node scripts/verify-p04.mjs` 6/6；`pnpm build` 与 G-06 通过。
- Rust `cargo test --lib templates` 2/2；真实窗口 `node scripts/verify-p05.mjs` 5/5；`pnpm build` 与 G-06 通过。
- 真实窗口 `node scripts/verify-cr108.mjs` 8/8（侧栏仅文件/大纲、链接弹窗 1 反链 1 出链、点击跳转、看板 3 列 2 卡、改标题写盘、双弹窗 Esc）；`verify-p07-kanban.mjs` 改走新入口回归 6/6；`pnpm build`、`cargo check` 通过。
- 真实窗口 `node scripts/verify-p07-kanban.mjs` 6/6、`verify-p08-p12.mjs` 9/9、`verify-p09-mindmap.mjs` 4/4、`verify-p10-cncheck.mjs` 7/7、`verify-p11-remote.mjs` 6/6（真实 Gitee 克隆 + 来源校验 + 工作区干净）；`pnpm build`、`cargo check` 通过。**F-28/F-30 评测暂停，未改阈值、不签字**。
- 真实窗口 `node scripts/verify-w03.mjs` 6/6；`node scripts/capture-f02.mjs` 42/42；`pnpm build` 与 G-06 通过。
- 真实窗口 `node scripts/verify-export-rich.mjs` 9/9；`node scripts/verify-mermaid.mjs` 7/7；`node scripts/verify-theme-import.mjs` 11/11；`node scripts/verify-spellcheck.mjs` 5/5；`node scripts/verify-ai.mjs` 15/15；`node tests/ai/eval/eval-ai.mjs --validate --self-test` 数据集 14/14 + 度量 6/6（模型阈值 not-run）；`pnpm build` 通过。

## 0.2.0 - 2026-11-27

### 新增

- CR-84：偏好设置布局与样式调优——160px 标签列、540px 面板、11 行控件左边界 0px 偏差、切页回顶、细滚动条与说明行高修复（7/7 真机断言）
- CR-81：KaTeX 公式渲染（行内 / 块级，光标进源码）、「重新打开已关闭文件」入菜单、视图与主题菜单勾选态、导入项无 Pandoc 时禁用
- CR-83：浮层开合体检与恢复面板原型取证
- CR-80：浮动格式栏与编辑区作用域主题注入（UI-W02 / C06 / C07）
- 补齐查找替换 / 快速打开 / 滚动与缩放细节（T-028 / T-004 / T-052 / T-054）
- 接通编辑器主链路（菜单命令 / 文档闭环 / 视图模式 / 自动保存）
- UI token 单一事实源合规（G-06）

### 文档

- 补充常见问题、贡献指南、安全策略与 Issue 模板
- README 重写为产品级说明，去除模板化表述
- 门禁运行快照（2026-11-14 环境验证与搜索批次）
- 门禁运行快照（2026-11-13 ~ 11-14）
- CR-10 对标基线 1.14.15 → 0.9.98（功能+UI 双基线）
- 门禁运行快照（doc 阶段 G-02 验证）

### 其他

- package.json 许可证字段统一为 Apache-2.0，与 LICENSE 一致
- 新增 Apache-2.0 许可与 NOTICE
- 固定基线文件 LF 行尾（.gitattributes，根治 G-02）
- 安全 CSP 与 Release 构建优化 + 忽略本地工具产物（G-11）
- initial commit

> 本文件由此前的提交历史整理，共 14 次提交。后续版本按实际发布节点追加。

