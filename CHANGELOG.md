# 变更记录

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.0.0/)，版本号遵循语义化版本。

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
- AI 侧栏（F-28/F-29）：默认关闭，OpenAI 兼容端点/模型可配；密钥经 Rust `keyring` 写 Windows 凭据管理器，页面只显示“已保存”、不持明文；连接测试走 `/models`；每次发送前显示字数与端点并需确认；改写/续写/翻译/摘要/大纲/解释六模板，原文与建议并排，应用为可撤销事务、不自动写盘；断网保留正文并明示失败。流式输出经 SSE + Tauri Channel 逐段渲染，完成态回传首字延迟与 token（无 usage 时标注估算）；非 SSE 服务降级为一次增量。瞬时失败（连接/超时/408/425/429/5xx）按配置上限退避重试，流已输出不重放；失败无增量时清除空占位。输入/输出单价自填后估算费用；请求日志默认关闭、只记元数据，可按成功/失败筛选并导出 JSON；保存密钥时记录端点，可一键清理本应用全部系统凭据。边界：中途断流不续传、RAG/Agent 未做。
- F-28 评测基础设施：`tests/ai/eval/` 增加 200 条虚构中英样本（六类任务，各带锚点与结构断言）与 `eval-ai.mjs`；数据集校验 14/14、度量函数自测 6/6，真实模型全量才判四项阈值。本机无 Ollama/llama.cpp/LM Studio 与 API 密钥，模型阈值未跑（not-run），不以锚点代理签字；语义/事实为代理指标，应用后 RT 无损待 Tauri 真机补测。
- F-28 真实模型全量（CR-102）：`auto` 实跑 200/200 条、0 请求失败；校准中文大纲序号、千分位数字、续写锚点、翻译长度与英文续写词数后离线重算，语义 95.2%（158/166）、事实 0.5%（1/200）、可应用 93.5%（187/200）、首字中位 17,862 ms / P95 54,970 ms；可应用率与首字未达标，**F-28 判 fail、不签字**。报告保留 200 条完整输出，可用 `--rescore` 复算。
- 大纲提示 A/B：产品大纲模板改为「至少 2 个 `##` 分组、组内 `###`、总计至少 3 个、禁用 `####`、保留每个数字/人名/地名」；评测器增加 `--task`、`--lang`、`--prompt-variant outline-strict` 与筛选字段。34 条大纲复测可应用 34/34、全过 31/34、语义 91.2%、事实 0；基线为 23/34、21/34。一次 200 条全量复跑出现 28 条 HTTP 500 空输出，结果作废，93.5% 基线不被改写。
- AI 建议按 Markdown 解析应用：行内建议插入 inline Slice（保留加粗/斜体/链接），标题/列表/代码/多段建议替换整个文本块，不再把 `##`、`-` 当普通字符插进段落；局部选区遇到块级建议时明确拒绝并提示整段选中。仍走 ProseMirror 事务，可撤销；真实 Tauri 桌面窗口 AI 链路 15/15 通过，含 h2/li 结构与无 `##` 字面量断言。
- 工作区问答加固：索引结果按 canonical 根 + 文件 size/mtime 进程内缓存，改文件后失效；目录遍历跳过 symlink；单工作区原文预算 64 MB，超出返回 `truncated` 并在面板提示；过滤中文单字停用词并去重查询词，只有停用词零命中；首次使用显式勾选“允许本机索引”，未授权不扫描；来源路径可点击打开，按来源行出现序号定位重复行中的第 N 处。Rust 4/4（200/200 检索命中 + 缓存失效 + 停用词零依据 + 字节预算截断），真实 Tauri 11/11。边界：缓存仅进程内；来源定位用行文本首次匹配；真实模型 200 条引用命中率未跑。
- 打开大文档时延长程序性写入抑制窗口，避免编辑器序列化回写触发自动保存、重排源文件。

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
