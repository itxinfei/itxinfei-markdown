# xinfeimd 产品需求文档（PRD）

| 项目 | 内容 |
|---|---|
| 产品名称 | xinfeimd |
| 文档版本 | **v1.82（F-28 200 条评测集与评测器 CR-101，模型阈值未跑）**：新增 `tests/ai/eval/` 确定性生成 200 条虚构中英样本（改写 34/摘要 34/大纲 34/续写 34/解释 32/翻译 32，中 100/英 100），每条带锚点、目标语言、长度与结构断言；`eval-ai.mjs` 支持数据集校验、度量函数自测、真实 OpenAI 兼容模型流式评测与四项阈值判定；本机无 Ollama/llama.cpp/LM Studio、无 API 密钥、192.168.20.130 模型端口未通，故 F-28 模型阈值 **not-run**，不以代理指标签字；**边界：语义/事实为锚点代理，应用后 RT 无损未真机补测**；历史 — **v1.81（F-29 重试退避与日志导出 CR-100）**：重试默认 1 次、可选 0～3 次，仅对连接失败、超时、408/425/429/5xx 按 300/600/1200 ms 退避（封顶 1500 ms）；流式只在收到响应头前重试，已推送正文不重放；请求日志支持成功/失败筛选并导出 JSON 到下载目录，不含提示词、建议正文或密钥；失败且无增量时清除 0 字占位，避免空建议被应用；真实窗口 **15/15**（503→200 恰 2 次请求、`attempts=2`、922 ms/首字 677 ms、筛选 3/2/1、导出 1 条无敏感）；**边界：中途断流不续传、不读 Retry-After、导出目录固定、200 条评测集/RAG/Agent 未做**；历史 — **v1.80（F-29 请求治理 CR-99）**：AI 配置新增输入/输出单价（元/百万 token），按 token 估算费用并显示「¥」；请求日志独立开关默认关闭，只记模型/token/耗时/费用/结果，不记正文或密钥，上限 100 条、可清空；保存密钥时记录端点，可一键清理本应用全部系统凭据；重生成不再绕过逐次确认；真实窗口 11/11（费用 ¥0.006500、日志 1 条无密钥/正文、清理后 `ai_key_status=false`）；**边界：自动重试退避、日志导出、未记录端点无法枚举、200 条评测集、RAG/Agent 未做**；历史 — **v1.79（F-29 流式输出 CR-98）**：Rust `ai_chat_stream` 解析 OpenAI 兼容 SSE，经 Tauri Channel 推送 `delta`，前端建议区边收边渲染；`done` 回传首字延迟/模型/token，无 usage 时按 CJK 1 字、ASCII 4 字符估算并标注；非 SSE 服务降级为一次增量；并发上限 2、90 s 超时、单次不重试；真实窗口 8/8（增量轨迹 0→2→7→10→17 字，首字 73 ms，密钥仍只在系统凭据库），`cargo check`/`pnpm build` 通过；**边界：费用估算、请求日志、重试退避、旧端点凭据批量清理未做**；历史 — **v1.78（F-29 AI BYOK 接入 CR-97）**：AI 侧栏默认关闭，OpenAI 兼容端点/模型可配，密钥经 keyring 写 Windows 凭据管理器且页面不持明文；连接测试走 `/models`；每次发送前显示字符数与端点并需点击「允许本次发送」；建议原文/建议并排、应用走 ProseMirror 可撤销事务、不自动写盘；断网明示错误且正文不变；真机 7/7（本地假模型，零真实密钥/零公网），`pnpm build`/G-06 通过；**边界：仅 F-28 基础写法与 F-29 单轮接入，未做流式输出、200 条评测集、RAG/Agent；整篇建议不直接覆盖；应用为纯文本替换**；历史 — **v1.77（Mermaid 11.13 + 主题导入 + 导出完整性 + 拼写检查）**：CR-93 导出改为实时 DOM 克隆并内联 CSS/本地图片，真机 9/9；CR-94 接入 Mermaid 11.13 六类图预览、源码折叠、错误降级与导出 SVG，真机 7/7；CR-95 用户自备 Typora 主题 `.css` 导入，`#write/body/.md-fences/.md-table` 选择器映射到编辑器结构且只作用编辑区，真机 11/11；CR-96 英文拼写检查用离线词表装饰、中文不参与，真机 5/5；`pnpm build` 通过；历史 — **v1.76（UI-F02 六态 42/42 + W03 默认开启）**：7 类代表控件补齐 active/disabled/输入 hover/导出行选中，六态矩阵 100%；浮动格式栏无记录时默认开启，W03 真机 6/6、F02 42/42；历史 — **v1.75（P-05 模板系统落地）**：F-26/P-05 模板存应用配置目录 `templates/*.md`，首次写 3 个默认模板；保存/导入/导出/插入均为普通 Markdown，单模板 1MB；原生「编辑 → 插入模板…」+ 540px 管理面板；Rust 单测 **2/2**、真实窗口 **5/5**，`pnpm build`/G-06 通过；F-26 其余官方插件、AI 等仍未开始；历史 — v1.74（P-04 双链落地）**：F-26/P-04 纯文件扫描 `[[...]]`，反链/出链/未解析/关系图；侧栏「链接」第三视图；`.md` 改名后旧名引用明确告警；Rust 单测 **3/3**、真实窗口 **6/6**，`pnpm build`/G-06 通过；P-05 等仍未开始；历史 — v1.73（P-03 Git 面板写操作落地）**：F-26/P-03 在只读 diff 上补 `git_status / git_stage / git_commit / git_pull / git_push`；状态列表、逐文件/全部暂存、只提交已暂存、`pull --ff-only`、push 与中文失败提示；临时仓库 + bare 远端真实窗口 **12/12 pass**，`pnpm build` 通过；P-04/P-05 等仍未开始；历史 — v1.72（P-02 工作区全文检索落地）**：Rust 侧倒排索引（CJK 二元组 + ASCII 词 + 路径）、磁盘持久化、按 `mtime + size` 增量刷新与删除摘除；前端「文件 / 正文」双模式，命中显示行号、单行片段并可定位选区；真实窗口 5/5、Rust 4/4、`pnpm build` 与 G-06 通过；P-03 仍未开始；历史 — v1.71（CR-86 右键菜单度量 / 恢复默认 / 加载门控落地）**：用户「先挑机器可判的做」——W08 右键菜单统一走 `--ui-menu-min-w`(180px)/`--ui-menu-row-h`(28px) 并加快捷键灰色右对齐；K10 偏好弹窗页脚加唯一「恢复默认」，覆盖主题/侧栏宽/可见/缩放/默认视图 + 偏好键清回出厂；F09 新增 200ms 门控的一行加载指示器（短任务无进度反馈）；真实窗口 3/3 pass，打勾 59→62/73；剩余 L06/F02/F08/K05 不凑数、不伪造，分独立 CR；历史 — v1.70（CR-85 UI-S08 窄窗自动折叠侧栏落地）：用户「你继续完善功能 / 你继续」——挑 19 个 UI 未勾项中最明确的真功能缺口 S08：`useSidebar` 增窗口宽度派生可见性（`NARROW_BREAKPOINT=1200`），窗口 <1200px 时侧栏宽度归 0（折叠态连 1px border 一并去掉），正文不被挤压；**只读视窗宽度、不写 localStorage**，用户显式开合意图原样保留、拉宽自动恢复；菜单勾选跟随有效可见性，避免窄窗显示「已展开」的假状态。真实窗口 18/18 PASS：1200→1024 正文宽同为 800px 不变，1024 强制展开侧栏正文被压到 674px（反证折叠有效），800 档侧栏 0 / 正文 720px 随窗口物理宽度收敛；三档截图目测正文居中无残留分界线。UI 打勾 58→59/73；判据 / 阈值 / token 数值未改；G-08 仍 BLOCK（59/73）、G-05/G-12 仍 BLOCK、G-13 仍 FAIL；历史 — v1.69（CR-82 恢复面板回到方案 B 原型布局）：用户「发现未保存的编辑内容页面帮我重新设计一下，符合原型的样式和布局」——按 `docs/design/modal-restyle-proposal.html` 方案 B 重排 `RecoveryPanel`：图标头部 + `--bg-chrome` 信息卡 + 卡右竖排「恢复草稿（primary 实心）/ 丢弃（danger 透明底警示红描边）」+ 页脚两个 quiet；标题字重 700；多草稿「用磁盘版本」逐卡落元信息下方、单草稿仍在页脚；data-* 钩子 / emit / token 数值 / 判据 / 打勾状态未改，真实窗口 42/42 PASS；历史 — v1.67（CR-80 浮动工具栏 + 编辑区作用域主题注入：UI 打勾 55→58/73）**：用户「先挑浮动工具栏和主题注入这两条做」——W02/C06/C07 真实窗口实测 pass 打勾，W03 机器可判部分已验但默认态 UQ-06 人工未签维持 ☐；新增 `--ui-float-toolbar-h` token、编辑区 CSS 注入 composable、偏好外观三个入口；判据与阈值未改，S08 功能缺口维持 FAIL；G-05/G-08/G-12 仍 BLOCK、G-13 仍 FAIL；历史 — v1.66（CR-79 五项口径裁决 D-43：UI 打勾 51→55/73）：用户「按 5.2 调整目标回写」——S01 核实为探针误报（G-06 已 PASS、token 定义值不计），探针改为沿用 G-06 唯一判定转 PASS；H02 字重 600→700（5.2 已有 T08「调整目标 700」先例）、h5/h6 同 1em 登记 0.9.98 校准例外；S04/T10 段距 16px→0.8em（12.8px，--sp-paragraph 已校准）；规范 1.2/5.2 校准表同步回写，**不改代码**；打勾 51→55/73；G-08 仍 BLOCK（55/73），S08 窄窗折叠为功能缺口保持 FAIL；G-05/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.65（CR-78 S0-1 校准第二批：UI 打勾 29→51/73）：用户「all→机器能做的全做」——`scripts/calibrate-ui-s02.mjs` 真实窗口 CDP + 静态扫描，27 条可机器判定中 22 条 pass 打勾（T01/T09/W10/K01/F01/L01/H05/H06/T03/S05/S07/W06/L05/L07/C05/F04/F05/F06/F07/F10/C08/K08）；5 条 fail 如实保留不伪造（S01 裸间距 10 处为 G-06 既有欠账、H02 h5/h6 相邻差 0 且字重 700≠600、S04/T10 段距 0.8em 已校准 vs 规范 16px 冲突、S08 窄窗折叠未实现）；另有 17 条功能未实现/系统级判据（W02/W03/C06/C07/F08/L02/L06/L08/T04/F03/H03/F02/K10 等）按 C-18/C-20 留白不判；G-08 仍 BLOCK（51/73）；G-05/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.64（CR-77 三个死菜单补齐 + 多窗口定向投递）：用户「所有的菜单必须是默认中文，可以增加英文，中文必须做好」+「把没有做完的功能都完成」——①「关于 xinfeimd」原系统预定义项在 Windows 上 metadata 为空点击无反应、填 metadata 又是 muda 硬编码英文弹框，改自定义 id + 自研全中文 `AboutModal.vue`（Esc / × / 按钮三路关闭）；②「新建窗口」由前端占位改为 Rust `open_new_window` 命令 + `WebviewWindowBuilder`，窗口 label `win-N`/`help-N` 承载语境（不用 URL query——`WebviewUrl::App` 带 query 在 dev 下停在 about:blank），子窗口跳过草稿恢复；③「使用文档（F1）」打开内置离线 `src/content/helpDoc.ts`（未保存文档，用户可另存为）；④ 应用级菜单事件从广播改 `emit_to_focused` 定向投递，避免多窗口同时执行；⑤ 菜单中文主体已在既有提交，本批 Win32 `GetMenuStringW` 原生取证无英文残留（必要术语 / 快捷键除外）；关于弹窗入库前 14px→16px 图标对齐 UI-W05。判据 / 阈值 / 打勾 / UI 数值均未动，G-05/G-08/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.63（CR-76 UI-W05 图标迁移 16px 落地）：按 D-41 裁决执行——10 处 14/15px 线性图标迁移 16px（Sidebar 3 / PreferencesModal 1 / FindReplaceBar 3 / StatusBar 1 / FileTreeNode 2），校准脚本 W05 判定收紧为「非豁免图标 16px 占比 100%」（旧容忍 14/20px 移除），豁免两类非图标元素（28px 空态插画、10px 实心树节点标记，按语义匹配）；真实窗口校准 15/15 pass，UI-W05 勾 ☑（28→29/73）；G-08/G-05/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.62（CR-75 UI-W05 裁决登记 D-41）：用户裁决「UI-W05 按 16px 改，图标先不动」——UI-W05 判据「尺寸 16px 占比 100%」保留不降级（不改规范数值），0.9.98 校准既定 14/15px 图标本轮不动、迁移 16px 列入待办由后续 CR 执行；CR-74 的 W05「停问待裁决」状态关闭，W05 维持未勾（打勾不变 28/73）；`calibrate-ui-s01.mjs` W05 记录补裁决注记、verdict 如实保持 fail；G-08/G-05/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.61（CR-74 S0-1 校准第一批：UI 打勾 14→28/73）**：新增 `scripts/calibrate-ui-s01.mjs` 真实桌面窗口采集——像素统计（UI-C01 侧栏彩色 0.50% / 状态栏 0.00% ≤10%）、状态栏白名单（UI-H04）、按钮默认态（UI-W04，修 `.footer-entry` 1px 透明占位边框残留）、图标扫描（UI-W05 fail 见冲突）、视图操作前后文件 SHA256 不变（UI-K11）；既有证据转记 C02/C04/C09/K02/K04/K06/K07/K09/K12/W07，全部落 `ui-s01-batch1.json` 十字段；UI-W05「16px 占比 100%」与 0.9.98 校准既定 14/15px 图标冲突，按 C-20 停问待裁决（不擅自改版式）；G-08 仍 BLOCK（28/73）；G-05/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.60（CR-71 恢复面板多草稿逐卡动作组 + CR-72 Esc 关闭与侧栏提示修正 + CR-73 表述合规修复与基线重取）**：① CR-71（上一会话在途收口）——恢复面板页脚「用磁盘版本」原只作用于首卡（`props.drafts[0]`，多草稿时其余卡无法用磁盘版本，真 BUG），改为每张条目卡动作组内逐卡生效（`data-recovery="disk"` 各带本卡 docId），动作组横排垂直居中（丢弃红字链接 + 用磁盘版本 + 恢复草稿同一条水平线），页脚只留 quiet「稍后决定」；② CR-72——Esc 在恢复面板 / 冲突弹窗打开时等同「稍后决定」（关面板、草稿保留、不覆盖磁盘、不丢本地），侧栏「偏好设置（未实现）」过期提示去掉「（未实现）」；③ CR-73——G-04 判禁用词 5 处（四份基线文档的设计语言旧称）按 0.3 词表改写为「卡片风 / 轻量卡片」，纯措辞修订，并按契约 7.3 第 6 步以 `--init-baseline --cr=CR-73` 重取基线留审计。门禁判据未动；G-05/G-08/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.59（CR-70 恢复条目卡改「推荐卡」同语言）**：用户目测 CR-69 两张分级后截图裁定「第二张好一点」（冲突弹窗风格）——恢复面板草稿信息卡由 `--bg-chrome` 底 + `--divider-soft` 描边改为 `--bg-selected` 浅蓝底 + `--fg-selected` 强调描边，与冲突弹窗推荐卡完全同语言，整卡即视觉重点；UI 规范 v1.9→v1.10（3.1 条目区行同步）；verify-cr67 条目卡断言同步、verify-cr69 新增强调卡断言。data-* / emit / 门禁判据未动；G-05/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.58（CR-69 弹窗按钮唯一视觉重点分级）：用户「弹窗的按钮过多，没有重点，用户无法知道用哪一个」——① 恢复面板：条目卡上只留 primary「恢复草稿」一个视觉重点，「丢弃」降级为元信息行内红色文字链接（无描边无底色、hover 下划线），页脚「用磁盘版本 / 稍后决定」保持弱化档；② 冲突弹窗：唯一安全项「另存为新文件」加强调描边（`--fg-selected`）+「推荐」徽标（`--accent` 底白字），破坏性项「保留本地并覆盖磁盘」去掉抢眼红描边、只留红色文字警示，描述文字改为直接给出推荐理由；③ UI 规范 v1.8→v1.9（3.1 动作按钮行登记「唯一视觉重点规则」）。全部 data-* 钩子 / emit / S-04 三选一路径行为不变（D-40：推翻 CR-58「不设首选」的视觉口径，功能与判据不动）。真实窗口复验 verify-cr69：主按钮唯一、丢弃链接 <32px 无边框、推荐描边/徽标实测、2x 截图双弹窗。门禁判据与打勾状态未动；G-05/G-12 仍 BLOCK、G-13 仍 FAIL）；历史 — v1.57（CR-68 状态栏插件贡献与文档信息分离（走查 BUG 修复））：用户「你继续审查软件的功能和UI界面BUG」——真实桌面窗口 16 区域全面走查（空态/文件树/编辑格式化/查找替换/四视图/缩放/快速打开/偏好五页/双主题/新建，16 张截图 + console 零报错），确认唯一真 BUG：StatusBar `statusText` 优先级 notice > pluginNote > 文档信息，样例插件常驻激活导致文件名/（未保存）/缩放百分比/「无标题」被永久顶掉、字数重复显示两次。修复：插件贡献改独立 `.status-plugin` 字段渲染（受 notice 抑制），note 只承载 notice + 文档信息，去掉重复字数。真实窗口复验：note 显示 `note-test.md`、缩放出现 `120%`、file-new 显示「无标题」、插件文本在独立字段（verify-cr68 12/12）。走查排除项：状态栏自动隐藏为设计行为（用户确认）、弹窗遮罩与查找栏层级正常（PNG 像素实测 150≈白×0.6，非 BUG）。data-* / emit / 门禁判据全部未动；G-05/G-12 仍 BLOCK、G-13 仍 FAIL。证据 `docs/benchmarks/audit/{cr68-verification.json, cr68-statusbar.png, audit-findings.json}`）；历史 — v1.56（CR-67 模态「卡片风」重做）：用户反馈弹窗「不好用，难看」，三方案设计稿（轻量卡片 / 卡片风 / 原生系统风）交人类选定**方案 B 卡片风**后全量落地——遮罩浅 0.4 / 深 .55 聚焦；卡片 14px 圆角 + `--shadow-modal` 深阴影；图标头部（40px 容器 + 20px 线性图标，恢复=信息蓝、冲突=警示红）；条目信息卡（`--bg-chrome` 底 + 10px 圆角）；动作按钮 32px 高 / 8px 圆角，primary+danger 竖排贴条目卡、secondary+quiet 收页脚；偏好设置弹窗（760px）与 QuickOpen 同语言重做（样式层，data-pref / 文案不动）。UI 规范 v1.7→v1.8（3.1 八部件按方案 B 升级 + 新增 7 token）。真实窗口复验：几何居中 δX=0 / δY=0.008px、浅深双主题 2 倍截图 + 冲突对话框截图、计算样式与 token 解析值一致。data-* 钩子 / emit / 四级按钮层级语义 / 门禁判据全部未动；G-05/G-12 仍 BLOCK、G-13 仍 FAIL。证据 `docs/benchmarks/ui-contrast/ui-cr67-verification.json` 与三张 2x 截图）；历史 — v1.55（CR-66 F-25 插件运行时内核落地）：新增纯前端 Web Worker 沙箱运行时——插件无 DOM/文件直访、默认零权限逐项授权可撤销、死循环 watchdog 隔离、状态栏/命令两类贡献点、4 个内置样例插件（正常/权限拒绝/崩溃隔离三条路径）。真实窗口 CDP 演练：状态栏贡献文本与命令回执生效、越权请求被网关拒绝且零写入副作用、死循环插件被隔离且编辑区仍接受输入（188→197），观察器背书其他插件未误隔离；Worker 独立 chunk 不进首屏包。F-25 manifest/沙箱/权限/生命周期/可观测五要件齐备，命令与状态栏两类贡献点已验；官方插件集 F-26（P-01~P-06）与插件市场 F-27 仍未开始，不宣称 L2 整体达成。未改任何门禁判据/阈值/S 编号；G-05/G-12 仍 BLOCK、G-13 仍 FAIL。证据 `docs/evidence/cr66-plugin-runtime.md`）；历史 — v1.54（CR-65 R3 按人类对话授权采纳推荐方案 A）：用户 2026-11-25「你都选择默认的，或者是推荐的」——C-20 要的是停问+留痕而非纸质签字，CR-63 已停问列 A/B/C 且方案 A 在 S0-05 与方案 8.1 两处标「默认降级 / 推荐」，据此采纳 A：① V1.0 不含虚拟滚动，M-1 延至阶段 2（编号不变、不删条目，只在 9 章阶段范围与 12 章阶段表标阶段 2）；② R3 在 V1.0 不成立，`S-07` 记 N/A（无被测对象）、不产出 verdict=pass、不实现 M-1；③ 授权留痕写入 `R3-signoff-card.md` 与 `S0-05-risk-conclusions.md`，注明来源为对话、未伪造手写签字；④ G-05 的 stage0.exit 仍由人类审批，R3 结论齐备≠阶段 0 自动退出；G-13 仍 FAIL 缺 S-02/S-05/S-07、G-12 仍 BLOCK，未改任何判据/阈值/S 编号。证据 `docs/evidence/cr65-r3-signoff.md`）；历史 — v1.53（CR-64 模态统一布局规范）：新增 UI 规范 3.1 与 6 个 token，按规范重做恢复 / 冲突面板；真实窗口几何 δX=0 / δY=0.008px、2 倍放大浅深双主题截图目测无偏移；不改判据、不打勾，G-12 仍 BLOCK）；历史 — v1.52（CR-63 剩余三项按裁决分路收口，不伪造通过）：用户裁决「S-02 备齐脚本等你签字 / S-07 你先签 R3 我再做 / S-05 测可测部分+缺口记档」。① S-05：新增 `scripts/drill-s05.mjs`，真实桌面窗口 CDP 注入 `PerformanceObserver('longtask')`，**先做正向对照**（setTimeout 制造 180 ms 独立任务阻塞，观察器捕获 1 条 >100 ms，证明非空转），再实测基线输入 40 字与图床上传器故障（`upload_image` custom + 不存在命令，Rust 真实返回「无法启动上传器」）两场景均 **0 个 >100 ms 长任务**、输入均被接受；插件死循环/AI 超时/索引损坏三类无被测对象如实记 `uncovered`，**不产出 verdict=pass 的 S-05.json，G-13 仍 FAIL**。② S-02：产出操作指引 + 空白签字页 + 证据骨架 + `gen-s02-evidence.mjs`（未签拒绝生成、producer 固定 human、无 --force 旁路），实测未签时 exit=3 拒绝、S-02.json 未生成。③ S-07：产出 `docs/evidence/R3-signoff-card.md`，把 R3 方案 A/B/C 对 S-07/M-1/G-05 的后果讲清，待人类勾选签字；未签前不实现、不记 pass。④ 新增 **D-35** 定性三项「不伪造通过」的分路口径；未改任何 S 判据、ST 目标、G 阈值。证据 `docs/evidence/cr63-three-items.md`；G-13 仍 FAIL 缺 S-02/S-05/S-07）；历史 — v1.51（CR-62 S-06 实现落地：原生 `ProcessFailed` 崩溃守卫 + 草稿区 + 恢复面板。10 轮真实窗口实测 ST-05 检测→可输入中位 868 ms / 最大 916 ms（≤3 s），10/10 草稿落盘、10/10 真实按键、10/10 600 字标记完整恢复、残留 0，检测→重载 53–72 ms 即时非轮询；端到端中断中位 3.84 s 超 3 s 如实登记、判据未改；dev 实测 release 未复测，G-13 仍 FAIL 缺 S-02/S-05/S-07。证据 `docs/evidence/cr62-s06-implementation.md`、S-06.json producer=ci）；历史 — v1.50（CR-61 S-06 恢复时延 spike：A「runtime 自动重载」实测否掉——杀渲染进程后 60 s 零恢复；B「500 ms 心跳 + 2 s watchdog → reload()」实测成立——10/10 恢复且真实按键可用，检测中位 1423 ms、reload→boot 1961 ms（渲染进程重建 1139 + JS 装载 821）、**ST-05 检测→可输入中位 2113 ms ≤ 3 s**；同时登记口径差：用户感知中断中位 3528 ms 超 3 s，因 ST-05 从检测起算，不改判据与目标值；修 watchdog 武装时机与证据脚本 boot 判定两个真缺陷；spike 代码仅 debug 构建。**仅 spike，不实现草稿/恢复面板，S-06 仍无证据、G-13 仍 FAIL**）；历史 — v1.49（CR-60 S-06 裁决：纠正「S-06 与 UQ-07 冲突」误记 + 补齐草稿区口径）：① **冲突不成立**——UQ-07 原文只约束「正常关闭后的撤销栈」，S-06 属 FD-02 渲染进程崩溃恢复，作用域与对象均不同；② 新增 **D-34** 定草稿 6 条（默认开启 + 偏好可关、写入时机沿用 4.4 的 30 s·500 字不新增数值、全文+元数据不存差异、复用 4.2 原子写、7 天 TTL、恢复后撤销栈重置）；③ 方案 5.1 补「草稿区写入口径」、5.4 补 S-06 前置技术验证、SQ-03 关闭、**修 E-15 证据列笔误**（原引 `S-06.json` 应为 `update-*.json`）；④ **ST-05 ≤3 s 不预设达标**——wry 0.57.2/tauri 2.12.5 均未封装 WebView2 `ProcessFailed`，须先 spike A「runtime 自动重载」/ B「心跳 watchdog」实测时延。**本批只裁决与登记、不改代码，S-06 仍无证据，G-13 仍 FAIL**）；历史 — v1.48（CR-59 S-08 泄漏冒烟落地（G-13 第二批）：① 新增 `scripts/drill-s08.mjs`——真实桌面窗口 20 轮「打开 32 万字大文档 → `file-new` 关闭」，逐轮采打开态/关闭后工作集（口径同 collect-memory.mjs）、JS 堆、M-8 台账快照、对象 URL 计数；② 四判据全部实采：工作集 215.22→215.16 MB（**-0.03%**，预热后最大 +2.1%）、曲线 LIS **7/20** 非单调、台账 `remaining=0`、对象 URL **0/0/0**；③ **M-8 首次真实接线**——`useDocument.releaseDoc()` 在新建/导入/侧栏打开/对话框打开四处调 `dispose(旧 docId)`（此前 lifecycle.ts 零调用点），台账导出仅 `import.meta.env.DEV` 挂 window、生产包无入口；④ 证据由脚本按四判据机械判定，曲线算术由 verify-cr59 复算校验。**G-13 缺项 5→4（余 S-02/S-05/S-06/S-07），仍 FAIL 未宣称通过；台账 `entries=0` 与对象 URL 天然为 0 两项局限如实写入证据，待 M-3/M-8 铺开后重跑**）；历史 — v1.47（CR-58 数据不丢内核落地（G-13 首批）：① 新增 `src-tauri/src/stability.rs`，唯一写盘出口改走 D-16 状态机（登记目录 → 写 tmp → fsync 文件 → journal+fsync → `.bak` → rename → 目录 fsync → 删 journal），崩溃后磁盘上始终是「旧完整版」或「新完整版」；② 启动自检实现方案 5.1 的 1/2/3/8 步并在菜单构建前跑完，全程写 `recovery.log`；③ W1～W6 六个注入点 + 仅环境变量触发的演练入口；④ 补 S-03/S-04 前置能力——保存失败经状态栏明确提示（E-03）、外部变更三选一对话框（E-02，采用磁盘/另存为/保留本地/稍后决定）；⑤ 实测修正两处缺陷：目录登记须早于写 tmp（否则 W1/W2 孤儿 tmp 无从定位）、演练须显式覆盖应用数据目录（`APPDATA` 对 Rust `dirs` 无效）。**S-01 18 轮 0 半截 0 残留、S-03 五项全过、S-04 10/10；G-13 缺项由 9 降到 5，仍 FAIL，未宣称通过**）；历史 — v1.46（CR-57 G-06 欠账清零：① 12 处非刻度间距收敛到既有 token——侧栏 6px/10px 走 `--sp-panel-pad-y`/`--sp-btn-pad-x`、状态栏 2px/6px 走 `--sp-actions-gap`/`--sp-actions-pad-x`，文件树与大纲 3 处 1px 行间隙按 0.9.98 连续行移除；② 4 处裸色值清零——新增 `--bg-mask`、状态栏 `--item-hover-bg` 未定义兜底改引 `--bg-sidebar-hover`；③ 补齐 CR-28 登记却未定义的 `--shadow-divider-bottom/top/right` 浅深各一套，移除 CR-46 已废弃的 `--ui-titlebar-h` 表项；④ 修规范 1.1 表与 tokens.css 三处值漂移：状态栏 26→30、内容区上 30→20、下 70→100。G-06 由 FAIL 转 PASS，未重取阈值、未放宽任何门禁。**）；历史 — v1.45（CR-56 UI 规范跟随 0.9.98 实测校准 + 门禁判定自洽 + 偏好面板重做：① 7 条阈值按 0.9.98 实测校准并附选择器依据（行高 1.6 / 代码 0.9em / 引用 4px·15px / 粗体 700 / 编辑区上下 20·100 / 列表缩进 30 / 状态栏 30）；② 修 `pre code` 二次缩放 12.96→14.4px、补 `==高亮==` 低饱和底色；③ 修 G-03 与 G-08 共用「状态」列却方向相反的判定缺陷（G-03 数 ☐、G-08 数 ☑，打勾必使 G-03 变红 61→47），改为锚定行尾状态单元格计数并增严；④ 偏好面板由 360×70vh 单列长卷（758px 内容被 546px 裁掉三组）重做为 760×460 左分类右内容两列，开关改行式、控件补 `data-pref`、分类键盘可换页。**）；历史 — v1.44（CR-55 UI 证据链落地 + 两处实测缺陷修复：① 新增 `scripts/collect-ui-evidence.mjs` 采集 sample.md / computed-styles.json / dom-metrics.json，G-07 由 FAIL 转 PASS；② 修复 `.editor-wrap` 10px 滚动条占宽导致 860px 内容盒左偏 10px（实测 45/55 → 0 偏差）；③ 修复 UI-C03 对比度不达标（侧栏 4.29、状态栏 2.73、链接 3.99 → 6.12 / 5.11 / 4.75，深色 5.92 / 4.76）；④ 归集 7 项「规范阈值 vs 0.9.98 校准真值」冲突交裁决，冲突项不打勾。**）；历史 — v1.43（CR-54 G-09 Round-Trip 判定升级（面向 release 门禁）：新增「结构签名等价」判据——`parse(原始 md)` 与 `parse(序列化 md)` 的块类型与嵌套、块文本、行内标记集合、链接 href、图片 src 必须完全一致，结构不等价一律计失败，白名单不得单独放行；新增白名单 W6～W12（块间空行、表格补白、转义可有可无、ATX 收尾 #、裸 URL 自动链接、引用式→内联链接、强调与链接嵌套顺序）逐条经结构判据背书；23 处历史差异归因为 17 条文本白名单 + 6 条结构等价（0 条内容增删/层级变化）；样本集 100 条不变，判定只增严不放宽。**）；历史 — v1.42（CR-53 重项与收口批（用户裁决「重项与收口都做」+ 图床端到端复验）：① T-011 Pandoc 导入（docx/latex/tex/ltx/rst/org/wiki/dokuwiki/textile/opml/epub，本机无 Pandoc 时禁用并给安装指引、不捆绑；Rust `pandoc_import` 仅独立 argv、格式白名单、路径规范化防越界、20 秒超时、输出仅 UTF-8）；② T-015 自定义导出条目（偏好面板排序/重命名/增删/命令与输出文件名，运行时同步原生「自定义导出」子菜单，命令走无 shell 白名单 + 独立 argv）；③ 功能清单收口——69 条状态统一为门禁认的「已关闭」标记、修 T-046/T-056 表格缺列、C-02 显式标注 T-044/T-049/T-059 等 1.14+ 新增项移出 L1 对标分母；④ 图床 T-071 端到端复验（重跑真实上传器往返，不改功能）。**范围仅补缺口与状态收口，不删改 T 编号、不放宽任何门禁阈值。**）**；历史 — v1.41（CR-52 图床批（沿用 D-2/CR-04 裁决，范围不变）：T-071 图床上传——默认关闭（off），仅显式选择 PicGo/PicList Core（`picgo upload`）或自定义可执行文件 + argv 模板才起进程；先本地落盘保底，成功插入 http(s) 远程 URL，失败保留本地引用并经状态栏提示、无空链接；Rust `upload_image` 无 shell、命令/参数白名单、canonicalize 防越界、20 秒超时、仅提取 http(s) URL；右键插入与粘贴/拖入收归 `useImageUpload` 单一入口。CR-52 验证 23/23（真实 Tauri CDP + 真实上传器夹具），关键回归 cr51 30/30 / cr49 18/18 / cr48 10/10 / cr43 6/6 / cr37 7/7 / cr42 10/10 / cr50 11/11（一次偶发竞态重跑通过），`pnpm build`/`cargo check` 通过；基线按 CR-52 重取，未放宽任何阈值）** |
| 历史版本 | **v1.40（CR-51 功能清单中项批（用户裁决「逐批做缺口到全绿，先易后难」，面向 G-12）：① T-017 导出后动作（不打开/打开所在目录/打开文件）+ 默认目录三模式（上次/同目录/自定义，原生目录选择器）；② T-018 YAML frontmatter 覆盖导出设置（title/export_dir/export_after 白名单，默认关闭显式开启，路径防穿越）；③ T-069 图片自定义尺寸（写 title 保 RT 无损 + imageAttr 注入 style）/根目录（save_image_file 接 image_root 双重防穿越）/网络图下载（粘贴或拖入 http(s) URL，fetch 落盘）；④ T-070 视频拖入落盘 + 嵌入内容白名单识别（video/iframe/embed，拒脚本/javascript:），未信任仅源码文本、信任后仅样式区分不注入可执行 DOM（F-21 安全模式/E-05）。CR-51 验证 30/30（真实 Tauri CDP + 真实落盘 + 越界拒绝），关键回归 cr49 18/18 / cr48 10/10 / cr43 / cr37 / cr36 全 PASS、cr50 11/11（一次偶发滚动竞态重跑通过），`pnpm build`/`cargo check` 通过，G-06 欠账未放大（4/12 维持），范围与阈值不变）** |
| 历史版本 | **v1.39（CR-50 功能清单易项批（用户裁决「逐批做缺口到全绿，先易后难」，面向 G-12 发布门禁）：① T-027 跳到选区 Ctrl+J——`useEditorCommands.jumpToSelection` 走 `tr.scrollIntoView()` 不改选区/文档，前端全局键盘监听 + 原生编辑菜单「跳到选区」（无加速器，D-27 单一归属）；② T-062 标题自动编号——偏好开关写 `xinfeimd-heading-number` 挂 `<html data-heading-number>`，editor.css 用 CSS counter `::before` 渲染层级编号（纯展示不进 ProseMirror doc / 磁盘 md，默认关闭）；③ T-016 打印——原生文件菜单「打印」项 + dispatch `window.print()` + `@media print` 隐藏外壳仅留正文。同步 verify-cr48 旧断言 9→10 项（CR-49「插入」组合法变更）。CR-50 验证 11/11（真实桌面窗口：Ctrl+J 视口 scrollTop 0→243169、编号 counter 生效、打印样式静态断言），关键回归 cr48 10/10 / cr49 18/18 / cr37 / cr42 全 PASS，`pnpm build` 通过，范围与阈值不变）** |
| 历史版本 | **v1.38（CR-49 右键菜单补「插入」组（用户反馈「插入组也补上，图片、表格、链接一起」，对齐 Typora 0.9.98 右键结构）：① 新增「插入」二级子菜单——图片/表格/链接 3 项，复用 ctx-group hover + focus-within 双通道结构；② 表格：`useEditorCommands.insertTable` 用 gfm preset 的 table{table_header_row(table_header*) + table_row(table_cell*)} 节点装配 3×3（1 表头 + 2 内容行），schema 缺节点防御跳过（实测普通 table_row 装 table_header 单元格会渲染出畸形 DOM，必须用独立 header_row 节点），序列化由 preset 承担；③ 图片：隐藏 file input（WebView2 原生选择器，不弹网页对话框——UI 铁律），选定经 `save_image_file`（CR-43 后端）落盘「文档同目录/assets」后插入 image 节点相对路径，未保存文档由后端拒绝走状态栏提示；④ 链接复用 `fmt-link` 口径（选区套 link 标记）。CR-49 验证 18/18（菜单 10 顶层项、插入子菜单 3 项、表格真实插入 3×3、链接套标记、图片经 DataTransfer 注入真实落盘断言），回归 cr23~cr44 全 PASS（cr45 起按用户指令终止 dev 实例，其余沿用上次证据），`pnpm build`/`vue-tsc` 通过，范围与阈值不变）** |
| 生效日期 | 2026-11-11（v1.5 修订 2026-11-13） |
| 当前状态 | **需求基线定稿**，阶段 0 进行中；取代 v0.2 成为开发、验收、排期的唯一依据。v1.1 新增 7.4 UI 规范挂接；v1.2 新增第 20 章大模型开发契约挂接（首要执行者改为大模型）；v1.3 依 CR-07 做第二轮全量审查后的引用校订；**v1.4 依 CR-09 补写稳定性与内存优化的「解法 + 机读预算 + 专用门禁」**；**v1.5 依 CR-10 将功能与 UI 双基线由 1.14.15 改为 0.9.98**。六次变更中，v1.1～v1.4 不改三层范围与编号，**v1.5 因基线版本变更使 L1 对标范围随 0.9.98 收窄**（详见 0.2 CR-10 与 0.3 D-19）。**本文文首是全部附属文档的唯一版本事实源**：其他文档一律以「PRD 当前生效版本」作规范性引用，不得硬编码版本号 |
| 对标基线 | **Typora 0.9.98**（本机已安装实测，`D:\Program Files\Typora`，Typora.exe ProductVersion=0.9.98），功能与 UI 双基线，唯一对标版本（CR-10 / D-19） |
| 技术底座 | Tauri 2 + Vue 3 + TypeScript + Milkdown（ProseMirror） |
| 目标平台 | Windows 优先，macOS / Linux 后续适配 |
| 开源协议 | Apache-2.0（核心功能永久免费；实际许可见根目录 LICENSE / NOTICE） |
| 文档读者 | **首要执行者＝大模型（AI 编码 Agent）**；人类担任范围裁决、口径确认、例外批准与阶段/发布放行，详见 `docs/大模型开发契约.md` 与 `CLAUDE.md`。测试与后续贡献者按同一契约执行 |

> 本文中所有性能数字、工作量、评测阈值均为**初始目标参数或估算值**，不是已验证事实。阶段 0 必须在同一台机器上实测 Typora 基线，再回头校准第 6 章目标值并记录校准结论。所有估算值均显式标注「估算」。

---

## 0. 定稿说明（口径回显、变更评估、裁决与结构索引）

### 0.1 多轮口径回显（承接上轮已确认，关键口径不因轮次漂移）

**沿用上轮已确认口径**：100% 覆盖 Typora 已有全部功能、不以「高频」为由删减；本地优先、磁盘永远是标准 `.md`；原子写入 + `.bak` + 快照恢复；Round-Trip 无损为质量红线；Windows 优先；自动保存 30 秒防抖；图片默认 `./assets`；Apache-2.0（CR-17 统一口径，与根目录 LICENSE / NOTICE / package.json 一致）；Gitee + GitHub 双仓库；平台渲染预设双模式并存；阶段 0 退出闸门保留；不分发 Typora 官方主题 / 图标 / Logo。

**本轮新增已确认口径**（用户 2026-11-11 指令）：「其他插件功能」与「AI 相关功能」由 v0.2 的「V1.0 后置」**转为正式范围**；对标版本锁定为 **Typora 1.14.15**（历史事实陈述）。**CR-10（2026-11-13）已将功能与 UI 双基线由 1.14.15 改为 0.9.98**：1.14.15 为付费软件不可安装，改用本机已装 0.9.98 实测；0.9.98 不具备的 1.10～1.14 新增功能按 C-02 显式标注移出 L1 对标分母，T 编号保留不删（见 0.2 CR-10、0.3 D-19）。

**优先级不可挤占原则**：三层范围中，L1（Typora 功能对齐）为发布硬门槛；L2（插件）/ L3（AI）为正式范围但**不得挤占 L1 的人力与验收优先级**。L1 未 100% 关闭，V1.0 不发布。

**本轮（v1.1）新增口径**：界面「与 Typora 保持一致」＝**空间关系、信息层级、排版度量、视觉权重、交互反馈模式、主题机制**的对齐，**不等于**复制官方主题 CSS / 图标 / Logo / 启动页 / 菜单文案；所有 UI 数值统一由 `docs/UI设计规范.md` 的 design token 定义，界面验收必须逐项对照可测条目，禁止以该规范 0.3 节禁用词表所列形容词签字（词表唯一依据为该节，本文不重复列举）。

**本轮（v1.2）新增口径**：本需求文档的**首要执行者是大模型**，不是人类读者。因此需求必须配套「可执行门禁 + 可判定约束 + 机读证据」；门禁是**过程门禁**（能不能开工 / 提交 / 进阶段 / 发版），与第 10 章 11 条**产品验收**是两套体系，过程门禁未过不得开始产品验收。唯一判定主体为 `scripts/check-gates.mjs`，大模型不得自证通过（C-18）、不得绕过门禁（C-19）。**本版不改任何功能范围、需求编号、UI 数值与阶段排期**，只补执行层。

**本轮（v1.3）新增口径**：① 规范性版本引用**不硬编码**——附属文档一律写「以 `docs/PRD.md` 当前生效版本为准」，版本号只在本文文首维护（D-13）；② 审查结论**以最后一轮为准**——第一轮报告保留历史留痕，两轮冲突处以 `docs/需求审查报告-第二轮.md` 为准，两份均进入大模型加载协议（D-14）。本版仍**不改三层范围、F/M 编号、UI 数值、11 条验收与排期**。

**本轮（v1.4）新增口径**：第 6 章的 M-1～M-10 与第 17 章 E-01～E-15 是**要求**，不是**解法**；稳定性与内存优化的完整实现机制、内存预算、生命周期台账、崩溃恢复状态机、注入演练与采集回归口径，统一由 **`docs/稳定性与内存优化方案.md`** 定义并纳入 G-02 hash 基线。判定由 `pnpm gates --stage=stability` 的 G-13～G-15 承担；该 stage 当前判 FAIL 属如实反映未实现，**禁止为使门禁变绿而放宽阈值或删除检查项**（C-18/C-19）。方案内全部数值为 `[目标]` 初始分配，**须经 S0-1 实测校准后才可改标 `[已校准]`**。本版仍**不改三层范围、F/M 编号、UI 数值、11 条验收与排期**。

**本轮（v1.11）新增口径**：唯一判定主体 `scripts/check-gates.mjs` 的信任链补齐——基线重取须带已在本文 0.4 登记的 CR 编号，`docs/benchmarks/gates/baseline-history.jsonl` 以 append-only 方式记录每次重取的编号、时间与文件 hash；CI 环境拒绝重取，只允许判定。专项门禁 G-13～G-15 补入证据十字段、`producer=ci|human`、生命周期台账 `remaining=0`、预算阈值只取 `budget.json`，并让 G-15 在 `merge` stage 生效以落实契约「合并与发版前」口径。**这是判定可信度加固，不新增功能范围、不调整 F/M/T 编号、不修改 UI 数值、不放宽任何阈值**。

**本轮（v1.34）新增口径**：CR-45 Git diff 状态栏常驻化（用户反馈「git 不能一直显示，设计还不够好用」；AskUserQuestion 三选一裁决：状态栏常驻 + 点开浮层）：① 移除 CR-44 侧栏第三标签「Git」，侧栏回归文件/大纲两 tab 各半；② StatusBar 常驻 Git 统计字段（非仓库/无文档不渲染零占用、无改动淡色「Git」、有改动 `+N -M`），点击 toggle 浮层；③ `GitDiffPopup.vue` 浮层（fixed 右下、1px 细边框无阴影、内嵌纯展示化 GitDiffPanel，点外部 pointerdown 捕获收起、状态栏字段 pointerdown 豁免防 toggle 打架）；④ `useGitDiff.ts` 改模块级共享 store（状态栏/浮层同一份结果、防抖不再依赖标签可见、非仓库结论按路径缓存防重复 spawn git、stats 行数聚合 rewritten 按 \n 计）；⑤ dispatchMenu 双入口 view-git-diff/toggle-git-diff 均 toggle。CR-45 验证 **11/11**（临时 git 仓库 + 非仓库目录：字段三态、浮层开合三路径、红/绿行、字段高亮、撤销 RT 无损、侧栏无 Git 标签源码断言），回归全量 PASS（cr33/cr31/cr38/cr28/cr44 五脚本旧断言按 CR-45 口径同步），`pnpm build`/`vue-tsc`/`cargo check` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**上轮（v1.33）新增口径**：CR-44 Git diff 视图（设计 `docs/GitDiff功能设计.md` v1.3 简约稿；P-03 Git 面板只读子集先行，commit/push 等写操作明确不做）：① 侧栏第三标签「Git」+ `GitDiffPanel.vue`（unified 单栏，行样式仅 context/del/add 三种，无词级高亮无 hunk 折叠，v1.3 用户简约化裁决砍掉）；② Rust `git_head_text` + `run_git`（只读 rev-parse/show、quotepath=false、3s 超时 kill、relpath 前缀校验防穿越、错误分类结构化返回）；③ jsdiff `diffLines` 行级 + 相似度守卫（交集占比 <0.3 整篇替换，防全文重写 O(ND) 卡死——预验证实测 2000 行 3.4s）+ 过大跳过（>1MB/>2 万行）；④ 编辑器内存文本为对比基准（未保存修改防抖 1s 进 diff）；⑤ 菜单 view-git-diff 无加速器 + Ctrl+Shift+G 前端接管；⑥ MilkdownInner emit 双通道（input + MutationObserver 80ms 合并，writeMarkdown 抑制）。设计预验证 3 项（fixture 11/11、jsdiff 性能、CDP 6/6）见设计文档 §10。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.31）新增口径**：CR-42 只读+快捷键批：① T-056 只读模式——PreferencesModal「编辑区」组新增只读开关（`xinfeimd-readonly`），emit `readonly-change` 即时同步 App `editable` computed prop；**Milkdown 内部 host 插件的 props.editable 恒返回 editableCtx（true），view.setEditable 会在下一次 updateState 被覆盖——修正为 `view.setProps({ editable: () => value })` 直接接管**；编辑器异步就绪晚于父组件 onMounted，loading watch 兜底应用初值（MilkdownEditor/MilkdownInner 新增 editable prop 链）；只读下单击链接经新后端命令 `open_external`（仅 http/https 校验，Windows `explorer.exe <url>` 独立参数无 shell 解释防注入，其他平台返回不支持）；② T-046——视图菜单新增「文件树(&T) view-files Ctrl+Shift+3」，大纲加速器改 `Ctrl+Shift+1`（Typora 同位，`sidebar-command` 事件链既有）；Ctrl+Shift+2 Articles 标注不适用（CR-31 减法后文件视图即树）；③ 应用户新指令完成《开源同类编辑器优势调研》（MarkText/Zettlr/VNote 三家，含纳入建议批次，`docs/开源同类编辑器优势调研.md`），**作为需求输入不改三层范围**。CR-42 验证 **10/10 PASS**（编辑态基线、偏好只读开关 2 开关、落盘+即时生效、只读输入无效、重启保持、恢复编辑态、open_external 源码断言、链接委托、editable prop 链、快捷键菜单），既有回归全量 PASS，`pnpm build`、`vue-tsc`、`cargo check` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.30）新增口径**：CR-41 GitHub Alert 批（T-037）：① `src/plugins/githubAlert.ts`——$prose 装饰插件（模式同 taskCheckbox），`doc.descendants` 扫描 blockquote 首段文本 `/^\\?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i`，命中即 `Decoration.node` 打 `md-alert alert-<type>` 类（兼容 `\[!TYPE]` 转义形式）；② tokens.css 浅/深各 5 个 alert 色板 token（GitHub 官方 Alert 配色），editor.css 用 `color-mix(in srgb, var(--alert-*) N%, transparent)` 派生底色（无新背景 token、无裸色值，间距取 12px 刻度，不放大 G-06）；③ 段落菜单「Alert：五型」五项（无加速器），`alert(type)` = `wrapIn(blockquote)` + 段首 `insertText("[!TYPE] ")`，App.vue dispatchMenu 分发 `para-alert-*`；④ Round-Trip：标记文本为字面内容天然可逆；remark-stringify 将 `[!NOTE]` 转义为 `\[!NOTE]`（防链接歧义），readMarkdown 出口 `/\\(\[!(?:NOTE|...)\])/` 有界还原（其余 `[` 转义保留），GitHub/Typora 可直接识别；⑤ fixture `alert-doc.md`（五型 + 普通引用）。CR-41 验证 **7/7 PASS**（五型类名渲染、普通引用不加类、菜单转换生效、源码模式 `> [!NOTE]` 保留、插件/菜单/分发源码断言、样式无裸色值），既有回归 **176 项全 PASS**，`pnpm build`、`vue-tsc`、`cargo check` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.29）新增口径**：CR-40 编辑体验批（用户五批选择第一批）：① `useEditorCommands.copy` 改富复制（T-021/T-024）：ClipboardItem 写入 text/html（`DOMSerializer` 语义 HTML——无主题 CSS 注入即「复制不带主题样式」）+ text/plain 兜底，ClipboardItem 不可用时 catch 退 writeText；② `paste` 改智能粘贴（T-025）：`navigator.clipboard.read()` 优先取 text/html → `window.DOMParser` 解析 → ProseMirror `DOMParser.fromSchema(...).parseSlice(dom.body)` → `replaceSelection`，粘贴 H1 生成标题节点、`<strong>` 生成加粗标记（Word/网页清洗为干净 Markdown），无 HTML 或解析失败退纯文本；③ 选区语义（T-026）：新增 `selectMarkRange`（Ctrl+E，光标处第一个非 code 标记在父文本块的连续区间整体选中，不连续区间重新开段）与 `deleteWordAtCursor`（Ctrl+Shift+D，词边界选中后 `deleteSelection` 保留 history）；`lib.rs` 编辑菜单新增「选择样式范围 / 删除当前词」两项（无加速器，D-27），App.vue `dispatchMenu` 补 `edit-select-mark-range` / `edit-delete-word` 分发，Ctrl+E 由 selectParagraph 校正为 selectMarkRange；④ App.vue 增 window CustomEvent「menu-command」监听（自动化入口，CDP 触发不了 muda 原生加速器）；⑤ `verify-cr40.mjs` 关键口径：**CDP modifiers 位掩码 Ctrl=2、Shift=8（4 是 Meta）**——首轮 Shift=4 导致 Ctrl+Shift+D 事件 shiftKey=false 假失败。CR-40 验证 **9/9 PASS**（选词/选行/删词/智能粘贴 h1+strong/样式范围/富复制双通道/语义 HTML 无 style 标签/菜单与快捷键源码断言），既有回归全量 PASS，`pnpm build`、`vue-tsc`、`cargo check` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.28）新增口径**：CR-39 删除阴影晕染特效（用户反馈「模糊特效删除掉」，AskUserQuestion 选定「阴影晕染→细分界线」）：① 四处 CR-28 柔和阴影分界删除并改为 1px 细线——`.title-bar` border-bottom / `.status-bar` border-top / `.sidebar` border-right / `.sidebar-footer` border-top，均为 `var(--border-w) solid var(--divider-soft)`（浅色 #f0f0f0、深色 #3a4046 自适应），box-shadow 归 none；② `tokens.css` 删除浅色/深色两组共 6 行 `--shadow-divider-*` token，源码无残留引用；③ `--shadow-panel`（选中行抬升，1px 3px 极浅）**保留**——用户指向的是分区晕染非行选中；④ 断言同步：`verify-cr28` 边界 4 项改细线口径、`verify-ui-cr21`「侧栏无硬右边框」改「1px 柔和细分界线」、`verify-cr29`「柔和分界未被破坏」改 CR-39 口径。CR-39 验证 **8/8 PASS**（四处细线+无阴影、浅/深色 token 自适应、源码无残留），既有回归 **157 项全 PASS**（桌面 18 + CR-29 12 + CR-28 13 + CR-27 14 + CR-30 16 + CR-31 6 + CR-33 10 + CR-38 6 + CR-34 9 + CR-35 8 + CR-36 7 + CR-37 7 + CR-21 10 + CR-23 12 + 布局 11），`pnpm build`、`vue-tsc` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.27）新增口径**：CR-38 侧栏头部加高与标签去药丸（用户反馈「文件和大纲这个区域的功能，高度有点低了，可以调整高一点。然后样式不要搞边框样式，直接一半」）：纯样式修订，只动 `src/components/Sidebar.vue` 头部——① `.sidebar-header` 高度 36px→44px（上下 padding 8px）；② `.sidebar-tabs` 删除药丸容器（底色 rgba(128,128,128,.08)、圆角 10px、内边距 2px 全去），轨道铺满整行；③ `.seg-tab` 改 `flex:1 1 0` **各占一半宽度**，删除 min-width 72px / padding 0 14px / 选中 `box-shadow: var(--shadow-panel)`（去边框感），选中态只用 `--bg-sidebar-hover` 柔和底色 + `--fw-semibold`，圆角保留 6px（hover 柔和）；④ tab 改 `display:flex` 居中，文字垂直光学偏差 1px→0px；⑤ `verify-cr28` 断言 3 同步（药丸容器圆角 10px → 无底色+两枚各占一半）。CR-38 验证 **6/6 PASS**（头部 44px、容器无底色、等宽各半、选中无投影、文字垂直 0px、圆角 6px），既有回归 **145 项全 PASS**（桌面 18 + CR-29 12 + CR-28 13 + CR-27 14 + CR-30 16 + CR-31 6 + CR-33 10 + CR-34 9 + CR-35 8 + CR-36 7 + CR-37 7 + CR-21 10 + CR-23 12 + 布局 11），`pnpm build`、`vue-tsc` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.25）新增口径**：CR-36 偏好设置中心：① 新增 `PreferencesModal.vue`（模态对话框，全 token 样式，6px/10px 圆角体系，遮罩+面板居中）；② 四组偏好**只接已有能力、不创建空面板**（UI-F10 口径延续）：主题（`useTheme` 直接落盘）、自动保存开关（`xinfeimd-autosave`，关闭后 CR-23 的 30 秒防抖调度跳过、仍可手动保存）、Ctrl+滚轮缩放开关（CR-35 键位 `xinfeimd-ctrl-wheel-zoom` 接入 UI）、侧栏默认视图（`useSidebar` 新增 `setSidebarDefaultView`，只写 VIEW_KEY 不改变当前会话可见状态）；③ 入口唯一化：`file-preferences` 命令由占位提示改为打开模态（文件菜单项与侧栏底栏「设置」共用）；④ Escape/遮罩点击/关闭钮三路径退出，焦点可达（UI-K08）。CR-36 验证 **7/7 PASS**（光学居中、四组齐全、主题真实切换、两开关落盘、默认视图写入且不弹侧栏、Escape 关闭）、既有回归 **131 项全 PASS**，`pnpm build`、`vue-tsc` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.24）新增口径**：CR-35 缩放快捷键批次（T-054）：① `useViewMode` 新增 `zoomReset`，zoom 读写经 localStorage `xinfeimd-zoom` 持久化（初始值非法回 100%）；② 键位单一归属（D-27）：Ctrl+Shift+0/=/- 与无 Shift 变体只由前端全局监听处理（Shift 变形 "+"、"_" 同义处理），顺带 `preventDefault` 阻止 WebView2 的 Ctrl+0/-/+= 页面缩放默认键；原生菜单「放大/缩小/实际大小」改为**无加速器**入口；③ Ctrl+滚轮缩放接偏好开关 `xinfeimd-ctrl-wheel-zoom`（"0" 关闭；UI 开关由 CR-36 偏好面板接入）；④ 功能清单 T-054 校准为已覆盖。CR-35 验证 **8/8 PASS**（快捷键、复位、兜底、持久化 reload 保持、滚轮开关）、既有回归全量 PASS（CR-28 为时序敏感偶发项，三连跑 13/13 稳定），`pnpm build`、`vue-tsc`、`cargo check` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.23）新增口径**：用户指令「差不多了，你继续其他的功能开发」，四批按序推进（阶段 1 收尾 → 缩放快捷键 → 偏好设置中心 → 导出增强）。CR-34 阶段 1 收尾：① T-023 编辑器右键菜单：`useEditorCommands` 新增 `copyAsPlainText`（选区 textBetween 纯文本），`App.vue` 新增编辑器右键菜单（仅聚合既有剪贴板命令的 7 项簇，局部浮层非顶部工具区、同 CR-30 文件树菜单口径不违反 UI-W01；源码模式保留 textarea 原生菜单不拦截）；② T-052 源码模式滚动位置专项验证：真实桌面窗口实测发现真缺陷——源码 textarea 高度不随内容增长（内容在 textarea 内部滚动），`.editor-wrap` 无可滚高度致滚动比例恢复恒 0；修复为 textarea autosize（进入源码模式 nextTick 重算、输入时重算、外部写入 watcher 重算三路径），使 `.editor-wrap` 成为唯一滚动容器（与既有注释口径一致）；修复后长文档 50% 滚动位经 进入→退出 往返保持 0.5→0.5→0.5。功能清单 T-023 由「部分」校准为「已覆盖（CR-27 补粘贴；CR-34 补右键菜单）」。CR-34 验证 **9/9 PASS**、既有回归 **122/122 PASS**，`pnpm build`、`vue-tsc` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.22）新增口径**：用户指出侧栏头部「叉」（关闭按钮）多余且「打开文件夹」图标与既有入口重复——CR-33 侧栏头部去冗余（纯减法）：① 删除 `Sidebar.vue` 头部整个 `.sidebar-actions` 区（「打开文件夹」小图标 + 「关闭」叉按钮）及 `treePanel` ref、`openFolder()`、`FileTreePanel` 的 `defineExpose` 转发链路与对应 CSS；② 入口唯一化：侧栏开合唯一入口=原生「视图→侧边栏」菜单（既有），「打开文件夹」唯一入口=「文件→打开文件夹」原生菜单项（新增 id `file-open-folder`，加速器 `CmdOrCtrl+Shift+O`，Typora 同位）+ 文件视图空状态居中文字 CTA（既有，D-32 口径不变）；③b 标签轨道在头部水平居中（`.sidebar-header` `space-between`→`center`，用户 2026-11-23 追加「文件和大纲这两个菜单要左右居中」，按 UI 规范 8.2 规则 7 光学居中口径，几何偏差 0px、3 倍放大目测左右等宽）；④ 顺带删除后端死代码 `open_folder_list` 命令（CR-31 删除 `FileListPanel` 后已无任何调用方；`collect_md_files`/`FileListItem` 仍被快速打开使用，保留）。真实 Tauri 桌面窗口 CDP：CR-31 验证 **6/6 PASS**、既有回归 **114/114 PASS**，`pnpm build`、`vue-tsc` 与 `cargo check` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.21）新增口径**：用户反馈「全方面的提升用户体验，页面 UI 设计优化，我总感觉文件和大纲这个区域不顺眼」——CR-32 侧栏视觉打磨（不做加法，只调质感）：① 标签药丸紧凑靠左（`.seg-tab` 由 `flex:1` 各占半宽改为自然宽度 `min-width:72px; padding:0 14px`，轨道 `flex:0 1 auto` 包内容，图标区 `margin-left:auto` 靠右），消除「两枚标签拉满整行」的松散感；② 行色块不再贴边——大纲/文件树面板左右内边距统一 8px、行 `margin` 左右归 0，选中/hover 色块四周有呼吸；③ 大纲标题层级四档：lv1 `fg-primary`+semibold、lv2 `fg-primary`、lv3/4 `fg-secondary`、lv5/6 `fg-muted`，缩进步长 12→14px；④ 文件/大纲空状态统一「图标 + 主文案 + 引导文案」体系（`.panel-empty`），文件空状态增补一个居中文字按钮 CTA「打开文件夹」（修订 D-31 边界：允许空状态单枚文字 CTA，仍禁止工具栏按钮行）；⑤ 错误提示条 `file-notice` 降为 12px 弱化。真实 Tauri 桌面窗口 CDP：CR-31 验证 **6/6 PASS**、既有回归 **114/114 PASS**（桌面 18 + CR-29 12 + CR-28 13 + CR-27 14 + CR-30 16 + CR-21 10 + CR-23 14 + 布局 11），`pnpm build` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**上轮（v1.20）口径**：用户反馈「文件和大纲的布局不行，功能做复杂了。其他的还好」——对侧栏两个面板做减法（CR-31）：① 删除文件列表/文件树双视图切换（`style-switch` 两枚按钮与 `useSidebar` 的 `fileStyle` 状态），文件视图只保留树；② 删除 `FileListPanel.vue` 组件；③ 「打开文件夹」入口从面板内大按钮上移为侧栏头部小图标（与关闭按钮同排，Typora 的「+」模式），`FileTreePanel` 经 `defineExpose` 暴露 `openFolder`；④ 文件树/大纲紧凑行圆角由 `--radius-panel`(10px) 收敛为 `--radius-control`(6px)，10px 只留给标签药丸容器；⑤ 空（未打开文件夹/暂无标题）状态垂直居中。头部图标由 3 枚（列表/树/关闭）减为 2 枚（打开文件夹/关闭）。真实 Tauri 桌面窗口 CDP **6/6 PASS**（结构断言：切换按钮=0、头部图标=2、面板大按钮=0、FileListPanel DOM=0），既有回归 **107/107 PASS**（桌面 18 + CR-29 12 + CR-28 12 + CR-27 14 + CR-30 16 + CR-21 10 + CR-23 14 + 布局 11），`pnpm build` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**上轮（v1.19）口径**：继续补齐阶段 1 唯一未覆盖的核心交互 —— T-050 文件树键盘导航 + 右键菜单（用户选「文件树键盘+右键菜单」方向，删除按「回收站 + 整树重扫」裁决）。① 键盘：`ArrowUp/Down` 在当前可见行间移动焦点、`Home/End` 跳首尾、`ArrowLeft/Right` 折叠展开目录、`Delete` 触发菜单；② 右键菜单：新建文件/文件夹、重命名、复制路径、删除（移入系统回收站，先二次确认）；③ 后端新增 `rescan_folder_tree`/`create_file_entry`/`rename_file_entry`/`trash_file_entry` 四命令，全部带「目标必须落在已打开根目录内」安全校验，删除统一走 `trash` crate（F-05：禁止永久删除、可找回），每次操作后整树重扫保证磁盘与视图一致；新增依赖 `trash 5.2.3`。顺带校准功能清单中 T-004/T-007/T-052 三项「标缺失但代码已实现」的滞后状态（不改功能本体）。真实 Tauri 桌面窗口 CDP **16/16 PASS**（含真实方向键/剪贴板读写/新建落盘/重命名/回收站删除/视图同步），既有回归 **92/92 PASS**，`pnpm build` 与 `cargo check` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.18）口径留痕**：用户指出「两个最小最大化和关闭，这样设计感觉不好吧」。核对确认：`tauri.conf.json` 未设置 `decorations:false`，Windows 系统原生标题栏自带一组最小化/最大化/关闭；而 `TitleBar.vue` 自 CR-21 起又绘制了同一组 34px 按钮，真实窗口中两套并存。按用户选择「只留系统原生」，删除 `TitleBar.vue` 的 `title-controls` 整块、自绘按钮样式与 `winAction`/`getCurrentWindow` 调用，标题栏只保留文件名拖拽区；24px 高度、`data-tauri-drag-region` 与 CR-28 分界阴影均不变，**不关闭系统窗口装饰、不动原生菜单**。系统原生按钮经 Tauri IPC `is_decorated`/`is_minimizable`/`is_maximizable`/`is_closable` 实测均为 `true`；新增 `scripts/verify-cr29.mjs`，真实 Tauri 桌面窗口 **12/12 PASS**，既有回归 **67/67 PASS**、CR-28 **12/12 PASS**，`pnpm build` 通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**。

**本轮（v1.17）口径留痕**：用户反馈「整体使用体验不是很好，菜单下方的页面 UI 布局不够圆润」。经确认选取「中度圆润 + 侧栏与编辑区」——只调整 chrome 分区的边界与选中态表现，**不引入卡片化、不改正文排版度量、不动原生菜单**：① 标题栏下、底栏上、侧栏右缘、侧栏底栏上四处 `1px` 硬分隔线改为分界阴影（`--shadow-divider-*`）；② 文件列表/文件树/大纲的选中行 `inset 2px 0 0 accent` 硬竖条改为抬升阴影（`--shadow-panel`），行圆角放大到 `--radius-panel:10px`，标签药丸容器同步放大；③ 新增 token 于 `src/styles/tokens.css` 浅/深两套定义，组件内零裸值。正文块 `--radius-content:0px`、代码块 `--radius-code:6px`、行内 code `--radius-control:6px`、标题栏 24px、底栏 30px、侧栏宽度持久化逻辑均不变；DOM 顶部工具区元素数仍为 0（原生菜单）。真实 Tauri 桌面窗口 CDP 实测 **14/14 PASS**（含四项边界无硬线 + 阴影生效 + 选中行无 inset + 正文度量不变 + 原生菜单不变），既有回归 **67/67 PASS**（桌面基线 18 + CR-27 14 + CR-21 10 + CR-23 14 + 布局 11），`pnpm build` 通过。**未改三层范围、F/M/T 编号、正文排版度量、11 条验收与阶段排期，不放宽任何阈值**；仅 chrome 视觉层调整，属 RC-02「圆润例外」既有口径的延续（不新增例外条目）。

**本轮（v1.16）口径留痕**：用户选择「先把功能补齐」。经调研（Explore 只读核对 `dispatchMenu` 49 case、Rust `build_menu` 49 id、7 个 composable、功能清单 T 条目），确认当前代码缺口与优先级，本批先落地「最高价值 + 最低争议 + 阶段 1」的四项：① **T-023 粘贴为纯文本**（`Ctrl+Shift+V`，剥离 HTML 样式，新增 `pasteAsPlainText`）；② **T-022 复制为 Markdown / HTML**（`copyAsMarkdown` 走 `doc.textBetween`，`copyAsHtml` 走 `DOMSerializer.fromSchema`）；③ **T-026 选区命令**（`selectLine`/`selectWord`/`selectParagraph`，`Ctrl+L/D/E`，覆盖浏览器默认地址栏/书签/搜索键）；④ **T-027 跳转命令**（`moveToDocStart`/`moveToDocEnd`，`Ctrl+Home/End`）。Rust `build_menu` 编辑分组新增 8 个无加速器菜单项作为鼠标可达入口（**刻意不设原生加速器**，避免同一按键触发「原生 + 前端监听」两次）。原生菜单 49→57 id，`dispatchMenu` 补 8 case。实测真实桌面窗口 **14/14 PASS**（含真实键盘 Ctrl+Home/End、剪贴板读写权限授予后验证复制/粘贴），既有回归 **53/53 PASS**（桌面基线 18 + CR-21 10 + CR-23 14 + 布局 11），`pnpm build` 与 `cargo check` 均通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**；文件树键盘导航（T-050，方向键+右键菜单，牵涉后端重命名/删除）延后至下一批。

**上一轮（v1.15）口径留痕**：用户明确「Typora 全部复刻模仿就行，页面 UI 布局等都模仿，然后加上我的其他功能」，并指出「菜单的位置都不对」。核对后发现顶部有**两套菜单**：Rust 侧 `build_menu` 早已实现 Tauri 原生菜单（7 分组 49 项，含主题/帮助，在窗口顶部系统菜单栏），CR-21 又加了一套 DOM 假菜单（`MenuBar.vue`）挤在标题栏里、侧栏右边——与原生菜单并存且位置错误。本轮按 Typora 原样收敛为**单一原生菜单**：删除 `src/components/MenuBar.vue`，`TitleBar.vue` 只保留文件名拖拽区 + 窗口按钮，`App.vue` 移除 `@menu` 绑定（原生菜单走 `menu-command`/`file-command` 事件，已由 `onMounted` 的 `listen` 接住）。验证脚本 CR-21 / 桌面窗口的菜单断言由「DOM 5 分组」改为「DOM 顶部工具区元素数=0」（对齐 UI-W01）。实测：真实桌面窗口 **18/18 PASS**、CR-21 回归 **10/10**、CR-23 headless **14/14**、布局 **11/11**、CR-24 真实渲染 **12/12**，`pnpm build` 通过。本轮**只改菜单位置这一处布局偏差、不改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，不放宽任何阈值**；原生菜单的 49 个 id 与 `dispatchMenu` 的 49 个 case 一一对应，无功能丢失。

**上一轮（v1.14）口径留痕**：用户指出「我要的是桌面软件，你怎么老是运行浏览器」——此前 CR-21/CR-23/CR-24 的 CDP 验证均以 headed/headless Edge 加载 Vite dev server 作为代理，虽能覆盖编辑器与快捷键链路，但**不是交付载体本身**。本轮纠正验证载体：以 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 启动 `pnpm tauri dev`，让真实 Tauri 桌面窗口（`xinfeimd.exe` + WebView2）暴露 CDP，新增 `scripts/verify-tauri-window.mjs` **直连该桌面窗口**（不启动任何浏览器）。实测 **18/18 PASS**，首次覆盖 CR-24 遗留的「真实 Tauri WebView2 与原生菜单加速器」复核项：确认 `window.__TAURI_INTERNALS__` 存在、`invoke`/`transformCallback`/`metadata.currentWindow` 齐备，并通过 `plugin:event|emit` 发出 `sidebar-command` 事件驱动前端 `listen` 改变侧栏显隐（真实 IPC 往返，浏览器代理无法覆盖），测试后恢复原状态。CR-24 的 Edge 验证结论在桌面窗口复测下**全部复现一致**（编辑器实例可用、Alt+↑/↓、撤销、边界、状态栏跟随）。本轮**生产代码零改动、不改三层范围、F/M/T 编号、UI 数值、11 条验收与阶段排期，不放宽任何阈值**；真实**物理原生菜单点击**（非 IPC 事件注入）仍需人工在桌面窗口复核。

**上一轮（v1.13）口径留痕**：CR-23 在 headless 下无法验证的渲染模式命令链，CR-24 用 headed Edge + CDP Input 在真实挂载的 ProseMirror 上复测，暴露并修复两个既有缺陷：① `src/plugins/customMarks.ts` 的 `customMarksPlugin` 只取 `$markSchema(...).mark` / `$remark(...).plugin`，漏掉其返回的 `[schemaCtx, plugin]` 二元组中的 ctx，导致 `editor.create()` 抛 `Context "underline"/"customMarksRemark" not found` 而 reject、`editorRef` 永不赋值、`get()` 恒 null——**所有依赖 `getEditorView()` 的编辑命令（格式/段落/上下移行/撤销）在全环境失效**，此前被误判为「headless 环境限制」，实为插件注入缺陷；② `moveSiblingBlock` 在顶层段落 `depth=1` 时调用 `$from.before(0)` 抛 `There is no position before the top-level node`，改用 `parentStart=0` + `tr.mapping` 跟踪位置。**修复后真实渲染窗口实测 12/12 通过**（编辑器实例可用、Alt+↑/↓、撤销、边界、状态栏跟随）。本轮**只修缺陷、不改三层范围、F/M/T 编号、UI 数值、11 条验收与阶段排期，不放宽任何阈值**；真实 Tauri WebView2 与原生菜单加速器仍需专项复核。

**上一轮（v1.12）口径保留**：用户明确授权越过 G-05，先落地四个低争议批次：R-01 状态栏字段、R-02 `Alt+↑/↓`、R-03 `Ctrl+Shift+T`、R-04 侧栏底栏三入口。

### 0.2 本次需求变更评估表（需求变更必须先评估，未评估不更新范围与排期）

| 编号 | 变更请求 | 影响范围 | 工期变化（估算） | 成本变化 | 风险变化 | 干系人 | 结论 |
|---|---|---|---|---|---|---|---|
| CR-01 | 对标基线 1.9.x → **1.14.15**，补录 10 组复刻缺口、并入 R7～R11 | 第 0/3/4/6/9/11 章、`Typora功能清单.md` | +3～5 人日（估算） | 0（官方公开资料） | RK-01 降低；新增 R7～R11 技术差异风险 | 本人（研发/测试） | **评估通过，纳入当期文档**（已随 v1.0 落地） |
| CR-02 | 新增**插件体系与官方插件集** | 新增 F-25～F-27、M-10；第 2/5/8/9/10/11/16/18 章 | V1.0 最小集 +25～35 人日（估算） | 0（自研开源） | 新增 R15 沙箱/权限/性能风险；R5 加剧 | 本人、插件作者（未来） | **评估通过**：V1.0 交付「运行时 + 首批 6 个官方插件」，市场与其余 6 个记 V1.1 |
| CR-03 | 新增**AI 相关功能** | 新增 F-28～F-31、4.12 六模块专项；第 2/5/8/9/10/11/12/15/16/17 章 | V1.0 基础集 +20～30 人日（估算） | 产品侧 0（BYOK / 本地模型，调用费用由用户自担） | 新增 R12/R13/R14 数据出域、幻觉、密钥与供应商依赖 | 本人、终端用户 | **评估通过**：V1.0 交付「基础能力 + 模型接入与隐私」，RAG 记 V1.1、Agent 记 V1.2 |
| CR-04 | 图床上传由后置**提前纳入 V1.0**（消除与 2.1 的冲突） | F-17、F-22、F-26 插件 P-01、第 10 章验收 | +3 人日（估算，随插件集并行） | 图床服务费用由用户自担 | 中（第三方上传器兼容） | 本人、终端用户 | **评估通过，纳入 V1.0** |
| CR-05 | **需求文档首要执行者由人改为大模型**：补执行契约、门禁体系、证据格式与 UI 机读形态 | 新增第 20 章、`docs/大模型开发契约.md`、`scripts/check-gates.mjs`、`CLAUDE.md`、CI workflow、UI 规范第 8 章、R17/R18；**不改 F-01～F-31 / M-1～M-10 / 11 条验收 / 排期** | +1～2 人日（估算，文档与脚本） | 0（零依赖 Node 脚本） | 新增 R17 自证通过 / 绕过门禁、R18 文档与代码漂移；**降低**「需求不被执行」与「验收不可判定」两项隐性风险 | 本人、**大模型执行者**、后续贡献者 | **评估通过，纳入当期文档**：这是执行形态变更而非功能范围变更，不触发 2.1 覆盖范围重评 |
| CR-06 | **门禁脚本 G-04 判定作用域修正**（首次运行发现的判定 bug） | `scripts/check-gates.mjs` 中「四态标记误用」检查由「扫描 UI 规范第 2 章之后的全文」收敛为「只扫描第 2 章 `^\| UI-xxx \|` 要求条目行」；`docs/大模型开发契约.md` 变更记录留痕 | 0（即时修正） | 0 | 无新增风险；**不放宽任何阈值**：禁用词仍 0 容忍，要求条目误标 `[已校准]` 仍判 FAIL | 本人、大模型执行者 | **评估通过，纳入当期**：原判定把第 5 章标题「把 `[目标]` 变成 `[已校准]`」误判为要求条目，属判定逻辑缺陷而非文档违规；按 C-19 走 CR 后修正并重新生成基线 hash，**未通过改白名单或删除检查项使门禁变绿** |
| CR-07 | **第二轮全量审查后的基线校订 + 审查结论挂接**：统一版本引用口径、修功能清单状态列误读风险与 RC-01 表述冲突、把第二轮报告纳入大模型加载协议 | PRD 文首 / 0.1 / 0.2 / 0.3 / 0.4 / 7.4 / 20 章 / 19.6；`Typora功能清单.md`、`UI设计规范.md`、`大模型开发契约.md`、`CLAUDE.md`、`需求差距分析.md`、`需求审查报告.md` 头部；新建 `需求审查报告-第二轮.md`；重新生成 `docs/.gate-baseline.json` | +0.5 人日（估算，纯文档校订） | 0 | **降低** R18 文档漂移风险；无新增功能风险；同类引用滞后已第二次出现，本版做根因修复 | 本人、**大模型执行者** | **评估通过，纳入当期文档**：属一致性校订与执行协议挂接，**不改 L1/L2/L3 范围、F-01～F-31 / M-1～M-10 / T-001～T-073 结论、UI 61 条数值、11 条验收与排期**；按契约 7.3 走完 6 步并重新取基线 |
| CR-08 | **G-12 发布门禁判定口径修正**（第二轮审查发现）：① 关闭标记只取表格**状态列**，避免把 T-005 功能名「重新打开已关闭文件」误计为已关闭；② 4 条「不复制」不计入 100% 覆盖分母，与第 10 章验收第 3 条 / 契约 G-12 的「不复制除外」一致；③ 顺带修 G-05 在非 doc stage 的 SKIP 提示文案 | `scripts/check-gates.mjs`（G-12 判定与 G-05 提示文案）、契约 3.1 判定范围说明与变更记录、PRD 0.2/0.3/0.4、第二轮报告 AR 决策表；重新生成 `docs/.gate-baseline.json` | 0（即时修正） | 0 | 无新增风险；**不放宽任何验收门槛**：需关闭条目仍为全部 69 条（73 − 4），修正后 G-12 仍判 BLOCK（前置门禁未全绿、RC-01 书面确认缺失） | 本人、大模型执行者 | **评估通过，纳入当期**：按 C-19 走 7.3 六步后修改判定逻辑；**未通过改 hash / 白名单 / 证据或删除检查项使门禁变绿**，也未改 11 条产品验收、T 条目结论与范围 |
| CR-09 | **补写稳定性与内存优化的「可执行解法 + 机读预算 + 专用门禁」**：把第 6 章 M-1～M-10 与第 17 章 E-01～E-15 从「要求」落到「机制 + 判定」 | 新建 `docs/稳定性与内存优化方案.md`、`docs/benchmarks/memory/budget.json`、`scripts/collect-memory.mjs`；`scripts/check-gates.mjs` 新增 `stage=stability` 与 G-13～G-15（G-03 计数 12→15、G-12 文案同步）；契约升 v1.2、CLAUDE.md 升 v1.2、本文升 v1.4；第 11 章并入 R19/R20；重新生成 `docs/.gate-baseline.json`。**不改 L1/L2/L3 范围、F-01～F-31 / M-1～M-10 / T 编号与结论、UI 61 条数值、第 10 章 11 条验收、阶段排期与功能代码** | +0.5～1 人日（估算，文档与零依赖脚本） | 0（零依赖 Node 脚本） | **降低**「稳定性不可判定」与「内存预算无实测基线」两项隐性风险；新增 R19/R20 并纳入监控；**门禁当前判 FAIL 属正确行为** | 本人、**大模型执行者**、后续贡献者 | **评估通过，纳入当期执行层**：这是把已有非功能需求翻译成可执行判定的形态变更，不是新增功能范围，不触发 2.1 覆盖范围重评；按 C-19 与契约 7.3 走完 6 步，脚本改动单独留痕 |
| CR-10 | **对标基线 1.14.15 → 0.9.98（功能 + UI 双基线）**：1.14.15 为付费软件不可安装，改以本机已装 0.9.98（`D:\Program Files\Typora`，Typora.exe ProductVersion=0.9.98）为唯一对标版本；0.9.98 不具备的 1.10～1.14 新增功能按 C-02 显式标注移出 L1 对标分母、T 编号保留不删；UI 数值以 0.9.98 内置 github.css / base-control.css 实测校准为 `[已校准 0.9.98]` | PRD 文首 / 0.1 / 0.2 / 0.3 / 0.4、第 3 / 6 / 9 / 10 / 11 章；`UI设计规范.md`；`Typora功能清单.md`；`大模型开发契约.md`；`稳定性与内存优化方案.md`；`环境搭建.md`；`UI骨架验证.md`；`需求审查报告*.md`；`需求差距分析.md`；`src/styles/tokens.css`；重新生成 `docs/.gate-baseline.json` | +1～2 人日（估算，文档校订 + token 校准） | 0（本机已装，无需采购） | **L1 对标范围随 0.9.98 收窄**：0.9.98 缺 1.10～1.14 十余项功能，须在功能清单显式标注移出分母的条目，**禁止静默删减**（C-02）；0.9.98 为 beta，部分条目须本机实测确认，未确认前标 `[待实测]` 不得写「已对齐」（C-06） | 本人（研发/测试） | **评估通过，纳入当期文档**（用户 2026-11-13 授权）：按契约 7.3 走完 6 步并重新取基线；**未改门禁脚本判定逻辑、未改 hash / 白名单 / 证据使门禁变绿**（C-19） |

| CR-17 | **双线合并与口径统一**：项目在 initial commit 后分叉为本地线（v1.11 契约 + 圆润 UI + Grid 骨架 + 分层对标 + 证据链）与远程线（origin/master `969e4d0`，原子写入 + 原生菜单 + customMarks + CSP + 开源骨架 + PRD v1.5），用户裁决以远程为底座合并本地视觉增量；基线统一 0.9.98 单基线、协议统一 Apache-2.0 | `src/App.vue`、`src/styles.css`、`src/styles/tokens.css`（圆润圆角 + Grid 骨架）；`README.md`（3 处基线）；本文文首协议 / 0.1 / 0.2 CR 表 / 变更记录；新增 `scripts/measure-grid.mjs` 与 `docs/benchmarks/ui-contrast/` 证据；重新生成 `docs/.gate-baseline.json` | +0.5 人日（估算，合并 + 文档校订 + 度量） | 0 | 消除双线分叉导致的口径冲突（基线 1.14.15/0.9.48/0.9.98 三套、协议 MIT/Apache 两套）；恢复用户明确要求的圆润 UI 与 Grid 布局（实测 5/5 通过）。无新增功能范围风险 | 本人、**大模型执行者** | **评估通过，纳入当期**（用户 2026-11-21 三项裁决：远程底座 / 0.9.98 单基线 / Apache-2.0）：按契约 7.3 走 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改 L1/L2/L3 范围、F/M/T 编号、11 条验收与排期** |
| CR-18 | **布局复刻校准（用户反馈「UI 布局差距非常大」）**：以 file:// CDP 实测本机 Typora `window.html` + 真实 CSS 得权威几何真值（证据 `typora-0.9.48-layout.json`；本机 exe 实测 0.9.48，0.9.x 布局骨架与基线 0.9.98 一致）。修正三处客观偏差：底栏 26px→50px 并补左侧视图图标组（侧栏/源码/专注/打字机，复用 `dispatchMenu` 既有命令）、内容留白 top/bottom 30/70→20/100（对齐 github.css `#write{padding-top:20px;padding-bottom:100px}`）、侧栏默认态改为常驻（用户裁决保留既有定制，不采用 Typora 默认隐藏） | `src/styles/tokens.css`（底栏高 + 留白数值与证据注释）、`src/components/StatusBar.vue`（图标组 + command 事件）、`src/App.vue`（传状态 + 接 dispatchMenu）、`src/composables/useSidebar.ts`（`loadVisible` 默认常驻）；新增 `scripts/capture-typora-layout.mjs`/`capture-app-layout.mjs`/`verify-layout-fix.mjs` 与 `docs/benchmarks/ui-contrast/` 证据；重新生成 `docs/.gate-baseline.json` | +0.5 人日（估算，度量 + 修正 + 实测） | 0 | **证据口径诚实标注**：真值来源本机实测 0.9.48（0.9.x 骨架同 0.9.98），不谎称 0.9.98 实测；侧栏默认态属产品决策（用户明确保留常驻），与 Typora 默认不同，如实留痕；留白旧注释误标「已校准 0.9.98 30/70」一并纠正。无新增功能范围、未改 F/M/T 编号与 11 条验收 | 本人、**大模型执行者** | **评估通过，纳入当期**（用户 2026-11-21 裁决「保留侧栏常驻」）：CDP 实测 7/7 通过（底栏 50、留白 20/100、内容 860、4 图标、源码/打字机点击真实切换），`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改 L1/L2/L3 范围与编号** |
| CR-19 | **布局骨架重构（用户再次反馈「UI 布局差距非常大」）**：放弃 CR-18 依赖的 `file://` CDP 度量（受注入主题与隐藏节点干扰，得出了错误的底栏 50px / 下留白 100px 并漏掉标题栏），改用 Typora 安装目录 **CSS 原文**为真值（`docs/benchmarks/ui-contrast/typora-0.9.48-css-truth.md`，证据截图 `typora-clean-*.png`）。三项修正：① 补 **24px 顶部标题栏**（`window.css #top-titlebar{height:24px;top:4px}`，左侧菜单+文件名、右侧窗口按钮，走 Tauri window API）；② 底栏 50px→**30px**、常驻→**默认隐藏+鼠标近底浮现**（`window.css footer{height:30px;display:none}`+`.show-footer`）；③ 内容下留白 100px→**70px**（`base.css #write{padding-bottom:70px}`，CR-18 误读 github.css）。Grid 由双列两行改为双列三行（标题栏/编辑区/底栏），侧栏贯穿三行 | `src/components/TitleBar.vue`（新增）、`src/App.vue`（引入+hover 监听+hotzone）、`src/styles.css`（grid 三行）、`src/styles/tokens.css`（标题栏 24/底栏 30/下留白 70 及注释纠正）；新增 `scripts/capture-typora-clean.mjs`/`verify-layout-cr19.mjs` 与 CSS 真值文档/截图；重新生成 `docs/.gate-baseline.json` | +0.5 人日（估算，真值提取 + 重构 + 实测） | 0 | **诚实纠错**：明确 CR-18 的两项数值错误与标题栏遗漏，以 CSS 原文为可复核真值；用户裁决补标题栏 + 底栏对齐真值（隐藏+hover）。未改 F/M/T 编号、11 条验收、L1/L2/L3 范围与功能逻辑；标题栏窗口按钮在无 Tauri 环境静默降级。无新增功能范围风险 | 本人、**大模型执行者** | **评估通过，纳入当期**（用户 2026-11-21 两项裁决）：CDP 实测 **11/11 通过**（标题栏 24、底栏 30/隐藏/hover、下留白 70、内容 860、侧栏贯穿、4 图标），`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改范围与编号** |
| CR-20 | **二次纠错：内容下留白 70px→100px（CR-19 误判回退）**：CR-19 以 CSS 原文为真值时，摘录 github.css 只截到 `padding:20px 30px`，截断同一规则块尾部的 `padding-top:20px;padding-bottom:100px`，误判 github.css 未覆盖 bottom，遂按 base.css 的 70px 改小。本轮补全完整规则 `themes/github.css #write{max-width:860px;margin:0 auto;padding:20px 30px 40px 30px;padding-top:20px;padding-bottom:100px}`，并用三重独立证据确认下留白真值为 **100px**：① github.css 完整规则（加载顺序在 base.css 之后，覆盖其 70px）；② CDP 度量 `typora-0.9.48-layout.json` 的 `write.padding="20px 30px 100px"`；③ CR-19 采集脚本注入的本就是该 github.css。据此 `--ui-content-pad-bottom` 70px→100px，验证脚本断言同步改为 100px。CR-19 的另三项修正（标题栏 24px、底栏 30px 隐藏+hover、Grid 三行）经核对为真，保留不变。**方法论教训入证据文档**：CDP 度量对可见元素可信/对隐藏节点不可信、CSS 摘录须取完整规则块、真值需 ≥2 独立来源交叉验证 | `src/styles/tokens.css`（下留白 70→100px 及注释）、`scripts/verify-layout-cr19.mjs`（断言与标注改为 CR-20/100px）、`docs/benchmarks/ui-contrast/typora-0.9.48-css-truth.md`（补全 github.css 完整规则、历次校准对照表、方法论教训）；重新生成 `docs/.gate-baseline.json` | +0.2 人日（估算，真值复核 + 断言修正） | 0 | **诚实记录二次纠错**：不掩盖 CR-19 的截断误读，完整保留 CR-18→CR-19→CR-20 的校准轨迹供复核。未改 F/M/T 编号、11 条验收、L1/L2/L3 范围与功能逻辑；仅修正一个样式数值。无新增功能范围风险 | 本人、**大模型执行者** | **评估通过，纳入当期**：CDP 实测 **11/11 通过**（下留白 100px 已确认，其余 10 项沿用 CR-19 真值）、`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改范围与编号** |
| CR-21 | **界面与交互优化（侧栏视觉 / 顶部菜单 / 编辑便利性 / 性能）**：用户诉求「侧栏文件列表与大纲视觉统一、减少方硬边框、克制且信息密度适中；顶部菜单覆盖完整、操作可达且稳定流畅低内存；编辑区文件浏览/大纲/日常编辑更顺手」。① **侧栏视觉统一**：去文件项 `border-bottom` 分隔线与侧栏右边框、header 下边框，tab 由 4px 硬下划线改圆润药丸（`--bg-selected`/`--fg-selected`/`--shadow-menu`/`--divider-soft`/`--danger` 等新 token，浅色+深色齐备），文件列表/文件树/大纲三者选中态统一为柔和底色+左侧 accent 指示条，整体克制、信息密度适中；② **顶部菜单**：`MenuBar.vue` 新建 5 分组下拉（文件/编辑/段落/格式/视图），覆盖 46 个命令 id、带快捷键提示、鼠标悬停切换 + 方向键/Enter/Esc 键盘可达、点击外部/失焦关闭，替换原 `file-menu` 空按钮（原点击只 warn）；dispatchMenu 补 `view-files` 并对 4 个原生占位 id 静默；③ **大纲 DOM 重写**：原大纲依赖 `getEditorView()`，但 headless 下 `useEditor.get()` 恒为 null（环境限制），导致大纲恒「暂无标题」——改为直接读 `.ProseMirror h1~h6`，支持点击跳转（smooth scroll + 抑制滚动跟随回退）、滚动高亮、光标跟随（selectionchange），rAF 合并；MilkdownInner 的 getView 增实例缓存（loading 完成时缓存 view）；④ **编辑便利**：文件列表/树/大纲项加 `tabindex=0` + Enter/Space 键 + focus 环；⑤ **性能**：底栏 hover 用 `window.innerHeight` 替代每帧 `getBoundingClientRect`、autoSaveTimer 与 Tauri listen 的 unlisten 纳入卸载清理、大纲 title DOM 缓存减少强制布局 | `src/components/MenuBar.vue`（新增）、`TitleBar.vue`、`Sidebar.vue`、`FileListPanel.vue`、`FileTreePanel.vue`、`FileTreeNode.vue`、`OutlinePanel.vue`（重写）、`MilkdownInner.vue`、`App.vue`、`src/styles/tokens.css`；新增 `scripts/verify-ui-cr21.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr21-verification.json`、`ui-cr21-after.png`；重新生成 `docs/.gate-baseline.json` | +1.0 人日（估算，5 组件视觉 + 菜单组件 + 大纲重写 + 性能清理） | 0 | **修复既有缺陷**：大纲恒「暂无标题」（getEditorView 在 headless 不可用）经 DOM 重写后恢复；原顶部菜单按钮无功能（file-menu 空 case）经下拉菜单修复。未改 F/M/T 编号、11 条验收、L1/L2/L3 范围、功能命令语义（菜单仅复用既有 46 命令）。新命令 id 均已在 dispatchMenu 实现，无空壳 | 本人、**大模型执行者** | **评估通过，纳入当期**：CDP 实测 **14/14 通过**（菜单 5 分组/快捷键/命令触发/Esc、侧栏无硬边框+药丸 tab、大纲渲染+点击高亮+键盘可达、无未接线告警）、`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改范围与编号** |
| CR-22 | **门禁信任锚加固（A4）**：补齐 `scripts/check-gates.mjs` 的重取授权链与专项判定缺口——① `--init-baseline` 必须带已在 0.4 登记的 `--cr=CR-xx`，且 CI 环境拒绝重取；② 新增 append-only `docs/benchmarks/gates/baseline-history.jsonl`，G-02 除 hash 比对外还核对基线 `cr`/`generated_at` 与审计记录；③ 基线只读清单增 `docs/.gate-state.json`、`docs/benchmarks/memory/budget.json`、`scripts/collect-memory.mjs`；④ G-08 补 AP-01～AP-16 排除记录判定，G-13 补证据十字段 / `producer=ci|human` / 证据文件存在 / `recovery.log`，G-14 补台账 `remaining=0`，G-15 阈值只取 `budget.json` 且在 `merge` stage 生效 | `scripts/check-gates.mjs`、`docs/PRD.md` 0.1/0.2/0.3/0.4、`docs/大模型开发契约.md`（版本 / 3.1 / 3.3 / 7.3 / 变更记录）、`CLAUDE.md`；新增 `docs/benchmarks/gates/baseline-history.jsonl`；重新生成 `docs/.gate-baseline.json` | +0.5 人日（估算，脚本加固 + 契约同步） | 0 | **降低** RK-O1「门禁可被无痕绕过」风险；专项门禁当前 FAIL/BLOCK 属真实状态，本轮**不放宽阈值、不删除检查项、不扩大白名单**；阶段 0 仍未退出，G-05 保持 BLOCK | 本人、**大模型执行者** | **评估通过，纳入当期**：属执行信任链加固，与 CR-10/CR-11 已裁决口径一致；按契约 7.3 走 6 步并重取基线；**未改 L1/L2/L3 范围、F/M/T 编号、UI 数值、11 条验收与阶段排期** |
| CR-23 | **阶段 1 先行批次（用户裁决「A 直接实现」）**：依据冻结稿 R-01～R-04 补齐四项既有功能——① 状态栏字段（T-057 / UI-L04）编码/换行/语法/字数/行列/光标位置，编码按 UTF-8 实现事实展示；② `Alt+↑/↓`（T-030）相邻块交换，IME 组词与浮层打开不拦截，源码模式走 textarea 行交换；③ `Ctrl+Shift+T`（T-005 / UQ-07）最近关闭栈上限 20 条，只存路径与已保存内容，空栈状态栏提示；④ 侧栏底栏三入口（UI-F10 / B8）主页接快速打开、设置与 AI 只给状态提示、AI 默认离线 | `src/components/StatusBar.vue`、`src/App.vue`、`src/composables/useEditorCommands.ts`、`src/composables/useDocument.ts`、`src/components/Sidebar.vue`；新增 `scripts/verify-cr23.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr23-verification.json`、`ui-cr23-after.png`；`docs/Typora功能清单.md` 状态回写；重新生成 `docs/.gate-baseline.json` | +0.5 人日（估算，4 功能 + 验证脚本） | 0 | **用户已明确授权越过 G-05**；headless 下 `getEditorView()` 为 null，渲染模式快捷键与真实文件重开未覆盖，结论在证据 JSON 的 `limitations` 字段如实标注；编码 GBK 解码需后端改造，本批不伪装已支持。**未改三层范围、F/M/T 编号、UI 数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：CDP 新增实测 **14/14 PASS**，CR-21 回归 **14/14 PASS**、CR-20 布局回归 **11/11 PASS**，`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-24 | **编辑器实例缺陷修复（真实窗口验证驱动）**：用户要求「运行试试」，用 headed Edge + CDP Input 在真实挂载的 ProseMirror 上复测 CR-23 headless 未覆盖的命令链，暴露并修复两个既有缺陷——① `customMarksPlugin` 只取 `$markSchema(...).mark` / `$remark(...).plugin`，漏掉组合返回的 `[schemaCtx, plugin]` 二元组中的 ctx，导致 `editor.create()` 抛 `Context "underline"/"customMarksRemark" not found` 而 reject、`editorRef` 永不赋值、`get()` 恒 null，**全环境所有 `getEditorView()` 命令失效**（此前误判为 headless 限制）；改为整体展开 `...underlineSchema` / `...highlightSchema` / `...customMarksRemark`；② `moveSiblingBlock` 顶层段落 `depth=1` 时 `$from.before(0)` 抛错，改用 `parentStart=0` + `tr.mapping` 跟踪删除后位置 | `src/plugins/customMarks.ts`、`src/composables/useEditorCommands.ts`；新增 `scripts/verify-cr23-realtime.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr23-realtime-verification.json`、`ui-cr23-realtime.png`；重新生成 `docs/.gate-baseline.json` | +0.5 人日（估算，缺陷定位 + 真实窗口验证脚本） | 0 | **修复既有缺陷**：`get()` 恒 null（编辑命令全失效）、顶层 `Alt+↑/↓` 抛错。此前 CR-21 大纲 DOM 重写、CR-23 headless 限制均由此缺陷引发，本轮从根因修复。真实 Tauri WebView2 与原生菜单加速器仍需专项复核。**未改三层范围、F/M/T 编号、UI 数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实渲染窗口 CDP 实测 **12/12 PASS**（编辑器实例可用 + console.error 清零 + Alt+↑/↓ + 撤销 + 上下边界 + 状态栏跟随），CR-23 headless **14/14**、CR-21 **14/14**、CR-20 布局 **11/11** 回归全通过，`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-25 | **验证载体纠正（桌面窗口直连）**：用户指出「我要的是桌面软件，你怎么老是运行浏览器」——此前 CDP 验证均以 Edge 代理加载 Vite 页面，非交付载体本身。本轮以 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 启动 `pnpm tauri dev`，新增 `scripts/verify-tauri-window.mjs` 直连真实 Tauri 桌面窗口 WebView2 的 CDP（**不启动任何浏览器**），输出 `ui-tauri-window-verification.json` + 截图 | 新增 `scripts/verify-tauri-window.mjs`、`docs/benchmarks/ui-contrast/ui-tauri-window-verification.json`、`ui-tauri-window.png`；重新生成 `docs/.gate-baseline.json` | +0.25 人日（估算，验证脚本 + 桌面窗口调试接线） | 0 | **纠正验证口径风险**：消除「浏览器代理结论 ≠ 桌面软件结论」的偏差；首次覆盖 CR-24 遗留的真实 Tauri WebView2 与原生菜单 IPC 往返复核。**生产代码零改动**；真实物理原生菜单点击（非 IPC 注入）仍需人工复核。未改三层范围、F/M/T 编号、UI 数值、11 条验收与阶段排期 | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP 实测 **18/18 PASS**（桌面身份 + 编辑器实例 + Alt+↑/↓ + 撤销 + 边界 + 状态栏 + Tauri IPC + 原生菜单事件往返 + 状态恢复 + 无未接线告警）；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-26 | **顶部菜单回归 Typora 原生（布局复刻基线收敛）**：用户明确「Typora 全部复刻模仿就行，页面 UI 布局等都模仿」，并指出「菜单的位置都不对」。核对发现两套菜单并存——Rust `build_menu` 原生菜单（7 分组 49 项，窗口顶部系统菜单栏）与 CR-21 误加的 DOM 假菜单（`MenuBar.vue`，挤在标题栏里、侧栏右边）。按 Typora 原样移除 DOM 假菜单，`TitleBar.vue` 只留文件名拖拽区 + 窗口按钮，`App.vue` 移除 `@menu` 绑定（原生菜单事件已由 `onMounted` 的 `listen` 接住），删除 `MenuBar.vue`；CR-21 / 桌面窗口验证脚本菜单断言改为「DOM 顶部工具区元素数=0」（UI-W01） | 删除 `src/components/MenuBar.vue`；改 `src/components/TitleBar.vue`、`src/App.vue`、`scripts/verify-ui-cr21.mjs`、`scripts/verify-tauri-window.mjs`；刷新 `ui-tauri-window.png` / `.json`、`ui-cr21-after.png` / `.json` 等证据；重新生成 `docs/.gate-baseline.json` | +0.25 人日（估算，菜单收敛 + 验证断言调整 + 全量回归） | 0 | **修复布局偏差**：消除「两套菜单并存 + DOM 假菜单位置错误」。原生菜单 49 id 与 `dispatchMenu` 49 case 一一对应，无功能丢失；原生菜单在窗口顶部，符合 Typora 与 UI-W01/UI-K03。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实桌面窗口 **18/18 PASS**、CR-21 **10/10**、CR-23 headless **14/14**、布局 **11/11**、CR-24 真实渲染 **12/12**，`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-27 | **功能补齐首批（用户裁决「先把功能补齐」）**：调研确认代码缺口后落地阶段 1 四项——① T-023 `Ctrl+Shift+V` 粘贴为纯文本（`pasteAsPlainText`，读 `text/plain` 剥离 HTML）；② T-022 复制为 Markdown（`doc.textBetween`）/ HTML（`DOMSerializer.fromSchema` 序列化选区 slice）；③ T-026 选区命令 `selectLine`/`selectWord`/`selectParagraph`（`Ctrl+L/D/E`，覆盖浏览器默认键）；④ T-027 跳转 `moveToDocStart`/`moveToDocEnd`（`Ctrl+Home/End`）。`useEditorCommands.ts` 扩展 8 方法，`App.vue` 加 8 dispatch case + 6 全局键绑定，`src-tauri/src/lib.rs` 编辑分组加 8 个无加速器菜单项（避免原生+前端双触发） | 改 `src/composables/useEditorCommands.ts`、`src/App.vue`、`src-tauri/src/lib.rs`；新增 `scripts/verify-cr27.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr27-verification.json`、`ui-cr27.png`；重新生成 `docs/.gate-baseline.json` | +0.5 人日（估算，8 命令 + 菜单 + 键盘 + 验证脚本） | 0 | 补齐 PRD 已列、代码缺失的阶段 1 功能；文件树键盘导航（T-050，涉后端重命名/删除）延后下一批。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实桌面窗口 **14/14 PASS**（含真实键盘 Ctrl+Home/End、剪贴板权限授予后复制/粘贴），既有回归 **53/53 PASS**，`pnpm build` 与 `cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-28 | **分区柔和化（用户反馈「整体使用体验不是很好，菜单下方的页面 UI 布局不够圆润」）**：经确认取「中度圆润 + 侧栏与编辑区」，只调 chrome 分区边界与选中态——四处 1px 硬分隔线（标题栏下/底栏上/侧栏右缘/侧栏底栏上）改为分界阴影；文件列表/树/大纲选中行的 `inset` accent 硬竖条改为抬升阴影、行圆角放大到 10px；标签药丸容器同步放大。新增 5 个 chrome token（浅/深两套）于 `src/styles/tokens.css`；新增 `scripts/verify-cr28.mjs`。**不引入卡片化、不改正文排版度量、不动原生菜单** | 改 `src/styles/tokens.css`、`src/components/TitleBar.vue`、`Sidebar.vue`、`StatusBar.vue`、`FileListPanel.vue`、`OutlinePanel.vue`、`FileTreeNode.vue`；新增 `scripts/verify-cr28.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr28-verification.json`、`ui-cr28.png`；重新生成 `docs/.gate-baseline.json` | +0.25 人日（估算，token + 7 组件样式 + 验证脚本） | 0 | **降低 chrome 分区生硬感**：正文 `--radius-content:0px`/代码块 6px/标题栏 24px/底栏 30px/侧栏宽度逻辑均不变；DOM 顶部工具区=0（原生菜单不变）。属 RC-02「圆润例外」既有口径延续，不新增例外条目。**未改三层范围、F/M/T 编号、正文排版度量、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **14/14 PASS**（四项边界无硬线 + 阴影生效 + 选中行无 inset + 正文度量不变 + 原生菜单不变），既有回归 **67/67 PASS**（桌面 18 + CR-27 14 + CR-21 10 + CR-23 14 + 布局 11），`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-29 | **窗口控制按钮去重（用户反馈「两个最小最大化和关闭，这样设计感觉不好吧」）**：经确认保留「只留系统原生」——移除 `TitleBar.vue` 自绘的最小化/最大化/关闭按钮（`title-controls` 容器、三个 `win-btn`、`winAction`、`getCurrentWindow` 引入及对应 scoped 样式），标题栏只留文件名拖拽区；**不关闭系统窗口装饰**（`decorations` 保持默认）、不动原生菜单 | 改 `src/components/TitleBar.vue`；新增 `scripts/verify-cr29.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr29-verification.json`、`ui-cr29.png`；重取 `docs/.gate-baseline.json`；同步加固 `verify-cr28.mjs` 的空工作区前置条件（无可选行时 SKIP，非样式失败） | +0.1 人日（估算，删按钮 + 验证脚本） | 0 | **消除两套窗口按钮并存**：DOM 自绘按钮数=0、文件名与 24px 标题栏、CR-28 分界阴影均保持；系统装饰与三个按钮经 Tauri IPC 实测可用，原生菜单 DOM 工具区=0。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **12/12 PASS**，既有回归 **67/67 PASS**，CR-28 **12/12 PASS**，`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-30 | **文件树键盘导航 + 右键菜单（继续补齐阶段 1，T-050）**：用户选「文件树键盘+右键菜单」方向，删除按「回收站 + 整树重扫」裁决。① `FileTreeNode.vue` 加 `data-tree-row` 与右键事件上抛；② `FileTreePanel.vue` 实现方向键/Home/End 焦点导航、左右折叠展开、Delete 触发菜单，右键菜单 5 项（新建文件/文件夹、重命名、复制路径、删除），新建/重命名走内联表单；③ 后端新增 `rescan_folder_tree`/`create_file_entry`/`rename_file_entry`/`trash_file_entry` 四命令（均含路径白名单校验，删除走 `trash` crate 回收站）；④ 新增 `xinfeimd:tree-load` 自动化加载入口（CDP 无法操作原生目录对话框）；⑤ 顺带校准 T-004/T-007/T-052 功能清单滞后状态 | 改 `src/components/FileTreeNode.vue`、`FileTreePanel.vue`、`src-tauri/src/lib.rs`、`Cargo.toml`/`Cargo.lock`、`docs/Typora功能清单.md`；新增 `scripts/verify-cr30.mjs`、`docs/benchmarks/ui-contrast/ui-cr30-verification.json`/`ui-cr30.png`、`docs/benchmarks/tree-fixture/` 测试夹具；重取 `docs/.gate-baseline.json` | +1 人日（估算，4 后端命令 + 键盘导航 + 菜单 + 验证脚本） | 删除走回收站不可直接 `unlink`；路径越界防护必须保留 | 补齐 T-050；F-05「删除走回收站可找回、操作后树与磁盘一致」验收通过。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **16/16 PASS**，既有回归 **92/92 PASS**，`pnpm build` 与 `cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |

| CR-31 | **侧栏文件/大纲面板减法（用户反馈「文件和大纲的布局不行，功能做复杂了。其他的还好」）**：对侧栏两面板做减法——① 删除文件列表/文件树双视图切换（`style-switch` 两枚按钮、`useSidebar` 的 `fileStyle`/`setFileStyle`/`FILE_STYLE_KEY` 状态与持久化），文件视图只保留树（T-048）；② 删除 `FileListPanel.vue`（文件列表平面视图，Typora 0.9.98 侧栏无此双切换模式，且与树视图功能重叠）；③ 「打开文件夹」入口从面板内大按钮上移为侧栏头部小图标（与关闭按钮同排、22px 同规格，Typora 的「+」模式），`FileTreePanel` 经 `defineExpose({ openFolder })` 供头部调用；④ 文件树/大纲紧凑行圆角由 `--radius-panel`(10px) 收敛为 `--radius-control`(6px)，10px 面板圆角只留给标签药丸容器；⑤ 未打开文件夹空状态垂直居中、去掉多余底色块 | 删除 `src/components/FileListPanel.vue`；改 `src/components/Sidebar.vue`、`FileTreePanel.vue`、`FileTreeNode.vue`、`OutlinePanel.vue`、`src/composables/useSidebar.ts`；新增 `scripts/verify-cr31.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr31-verification.json`、`ui-cr31-files.png`、`ui-cr31-outline.png`；重取 `docs/.gate-baseline.json` | +0.25 人日（估算，删组件 + 状态收敛 + 入口迁移 + 验证脚本） | 0 | **侧栏信息密度与交互层级收敛**：头部图标 3→2、文件视图组件 2→1；文件树打开（头部图标）、T-048 树渲染、T-050 键盘导航与右键菜单、大纲跳转与滚动跟随能力全部保留；侧栏底部「主页/设置/AI」入口与宽度拖拽不变（用户确认「其他的还好」）。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **6/6 PASS**（切换按钮=0、FileListPanel DOM=0、面板大按钮=0、头部图标=2、大纲行圆角 6px、空状态居中），既有回归 **107/107 PASS**（桌面 18 + CR-29 12 + CR-28 12 + CR-27 14 + CR-30 16 + CR-21 10 + CR-23 14 + 布局 11），`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-32 | **侧栏视觉打磨（用户反馈「全方面的提升用户体验，页面 UI 设计优化，我总感觉文件和大纲这个区域不顺眼」）**：只调质感不做加法——① 标签药丸紧凑靠左（`.seg-tab` `flex:1`→自然宽度 `min-width:72px`、padding `0 14px`；`.sidebar-tabs` 轨道 `flex:0 1 auto` 包内容；`.sidebar-actions` 加 `margin-left:auto` 靠右），消除两枚标签拉满整行的松散感；② 行色块不贴边：大纲/文件树面板左右内边距统一 8px、行左右 margin 归 0；③ 大纲标题层级四档字色字重（lv1 primary+semibold / lv2 primary / lv3-4 secondary / lv5-6 muted），缩进步长 12→14px；④ 文件/大纲空状态统一 `.panel-empty` 体系（图标+主文案+引导），文件空状态加居中文字按钮 CTA（修订 D-31）；⑤ `file-notice` 降为 12px 弱化 | 改 `src/components/Sidebar.vue`、`OutlinePanel.vue`、`FileTreePanel.vue`；`scripts/verify-cr31.mjs` 空状态选择器兼容 `.panel-empty`；刷新 `ui-side-files-zoom.png`、`ui-side-tree-zoom.png`、`ui-side-outline-zoom.png` 特写；重取 `docs/.gate-baseline.json` | +0.25 人日（估算，纯样式 + 特写证据） | 0 | **侧栏视觉层级与留白修正**：组件结构、头部图标数、行圆角、功能行为均不变（CR-31 6/6 仍 PASS）；大纲层级一屏可辨，色块四周留白，空状态有引导与 CTA。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **CR-31 6/6 PASS**，既有回归 **114/114 PASS**（桌面 18 + CR-29 12 + CR-28 13 + CR-27 14 + CR-30 16 + CR-21 10 + CR-23 14 + 布局 11），`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-33 | **侧栏头部去冗余（用户反馈「叉是干嘛的，是关闭吗？好像不要吧……还有一个打开文件。这不是多余的吗？删除多余的内容和代码，不要过度设计和优化」）**：纯减法——① 删除 `Sidebar.vue` 头部整个 `.sidebar-actions` 区（「打开文件夹」22px 小图标 + 「关闭」叉按钮）及 `treePanel` ref / `openFolder()` / `FileTreePanel` 的 `defineExpose({ openFolder })` 转发链路与对应 scoped 样式，头部只留「文件/大纲」两个 tab；② 入口唯一化：侧栏开合只走原生「视图→侧边栏」，「打开文件夹」只走「文件→打开文件夹」原生菜单项（新增 id `file-open-folder`、加速器 `CmdOrCtrl+Shift+O`，Typora 同位，Rust 经既有 default 分支转发 `menu-command`，`App.vue` dispatchMenu 以 `xinfeimd:folder-open` 自定义事件触发面板）+ 文件视图空状态文字 CTA（既有）；③b 标签轨道在头部水平居中（`.sidebar-header` `space-between`→`center`，用户 2026-11-23 追加，几何偏差 0px、3 倍放大目测左右等宽）；④ 删除后端死代码 `open_folder_list` 命令及其注册（CR-31 后无调用方），`collect_md_files`/`FileListItem` 因快速打开仍在使用而保留 | 改 `src/components/Sidebar.vue`、`FileTreePanel.vue`、`src/App.vue`、`src-tauri/src/lib.rs`；新增 `scripts/verify-cr33.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr33-verification.json`、`ui-cr33.png`；重取 `docs/.gate-baseline.json` | +0.1 人日（估算，删图标区 + 菜单项 + 死代码 + 验证脚本） | 0 | **头部信息密度归零、入口不重复**：头部图标数 2→0、文件视图入口 2→1（菜单+空状态 CTA 属同一命令的两个可达面）；侧栏开合、T-048 树、T-050 键盘导航与右键菜单、大纲能力全部保留。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP 验证通过、既有回归全量 PASS、`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-34 | **阶段 1 收尾（用户指令「差不多了，你继续其他的功能开发」，四批按序推进的首批）**：① T-023 编辑器右键菜单：`useEditorCommands` 新增 `copyAsPlainText`（选区 textBetween，块级 `\n` 分隔）；`App.vue` 新增 `.editor-context-menu` 右键 7 项剪贴板簇（剪切/复制/粘贴/粘贴为纯文本 ‖ 复制为纯文本/复制为 Markdown/复制为 HTML），全部复用既有命令与 token，源码模式保留 textarea 原生菜单；② T-052 源码模式滚动位置专项验证：新增长文档夹具 `long-doc.md`（150 节）实测发现 textarea 不撑高、滚动恢复恒 0 的真缺陷，修复为 autosize（进入 nextTick 重算 / 输入重算 / 外部写入 watcher 三路径）；③ 功能清单 T-023 状态校准 | 改 `src/composables/useEditorCommands.ts`、`src/App.vue`、`src/styles.css`；新增 `scripts/verify-cr34.mjs`、`docs/benchmarks/tree-fixture/long-doc.md`、`docs/benchmarks/ui-contrast/ui-cr34-verification.json`、`ui-cr34.png`；改 `docs/Typora功能清单.md`；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，右键菜单 + autosize 修复 + 验证脚本） | 0 | **阶段 1 缺口清零**：T-023 补齐右键项；T-052 由「已实现未验证」变为「实测通过」并顺带修复真实缺陷。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **9/9 PASS**（右键 7 项、纯文本无标记、源码模式原生菜单保留、长文档往返 0.5→0.5→0.5），既有回归 **122/122 PASS**，`pnpm build`/`vue-tsc` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-35 | **缩放快捷键批次（用户四批选择的第二批）**：① `useViewMode` 新增 `zoomReset`（实际大小）；zoom 经 localStorage `xinfeimd-zoom` 持久化（初始非法回 1）；② 键位单一归属（D-27）：Ctrl+Shift+0/=/- 与无 Shift 变体（含 "+"、"_" 变形）只由前端全局监听处理，`preventDefault` 同时挡 WebView2 默认页面缩放键；③ 原生菜单「放大/缩小/实际大小」改**无加速器**入口；④ Ctrl+滚轮缩放接偏好开关 `xinfeimd-ctrl-wheel-zoom`（"0" 关闭，UI 由 CR-36 接入）；⑤ 功能清单 T-054 校准为已覆盖 | 改 `src/composables/useViewMode.ts`、`src/App.vue`、`src-tauri/src/lib.rs`；新增 `scripts/verify-cr35.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr35-verification.json`、`ui-cr35.png`；改 `docs/Typora功能清单.md`；重取 `docs/.gate-baseline.json` | +0.25 人日（估算，持久化 + 键位 + 菜单项 + 验证脚本） | 0 | **缩放键位与 Typora 口径一致且单一归属**：快捷键、滚轮、持久化、开关四能力齐备；无加速器菜单项保持鼠标可达。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **8/8 PASS**（放大/缩小/复位/兜底/持久化 reload/滚轮开关），既有回归全量 PASS（CR-28 偶发时序项三连跑 13/13 稳定），`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-36 | **偏好设置中心（用户四批选择的第三批）**：① 新增 `src/components/PreferencesModal.vue` 模态对话框（遮罩+面板、Escape/遮罩/关闭钮退出、焦点可达 UI-K08、全 token 无裸值）；② 四组偏好只接已有能力：主题（`useTheme`）、自动保存开关（`xinfeimd-autosave`，默认开，关后 App.vue 防抖调度跳过）、Ctrl+滚轮缩放开关（`xinfeimd-ctrl-wheel-zoom`，CR-35 键位接入 UI）、侧栏默认视图（`useSidebar.setSidebarDefaultView` 只写偏好不改当前会话）；③ `file-preferences` 命令占位提示移除，改开模态（文件菜单 + 侧栏底栏共用入口） | 改 `src/App.vue`、`src/composables/useSidebar.ts`；新增 `src/components/PreferencesModal.vue`、`scripts/verify-cr36.mjs`、`docs/benchmarks/ui-contrast/ui-cr36-verification.json`、`ui-cr36.png`、`ui-cr36-dialog-zoom.png`；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，模态组件 + 接线 + 验证脚本） | 0 | **占位项转真实能力、无空面板**：四组偏好即时落盘并生效；底栏「设置」入口从假提示变真实面板（UI-F10 口径兑现）。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **7/7 PASS**（模态光学居中、四组齐全、主题深浅真实切换、两开关落盘、默认视图写入不弹侧栏、Escape 关闭），既有回归 **131 项全 PASS**，`pnpm build`/`vue-tsc` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-37 | **导出增强第一批（用户四批选择的第四批）**：① 导出底座 `useExport`：ProseMirror doc → 独立 HTML（最小内联样式、无网络资源）经 `save_text_file` 原子落盘；② T-014：`xinfeimd-last-export` 记忆路径，「用上次设置覆盖导出」一键重写不弹窗；③ T-017：`xinfeimd-export-dir` 两模式（last 默认 / same），偏好面板第五组；④ 后端 `pick_export_path(default_dir, file_name)`（起始目录按偏好、HTML 过滤、目录无效忽略）；⑤ 文件菜单「导出」子菜单两项（无加速器，D-27）；⑥ 自动化入口 `xinfeimd:export`。**T-015 自定义条目（自定义命令=任意外部执行，须安全裁决）与 T-018 YAML frontmatter 拆至后续批次** | 改 `src/App.vue`、`src/components/PreferencesModal.vue`、`src-tauri/src/lib.rs`；新增 `src/composables/useExport.ts`、`scripts/verify-cr37.mjs`、`docs/benchmarks/ui-contrast/ui-cr37-verification.json`、`ui-cr37.png`；改 `docs/Typora功能清单.md`（T-014 已覆盖、T-017 部分）；`scripts/verify-cr36.mjs` 断言同步 5 组；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，导出底座 + 两 T 项 + 验证脚本） | 0 | **T-014 闭环、T-017 部分、导出底座就绪**：覆盖导出经真实磁盘断言（落盘、结构完整、无 Markdown 标记、编辑后同步）；首跑弹窗路径属原生对话框与 CR-30 同口径不自动化。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **7/7 PASS**，既有回归 **131 项全 PASS**（CR-36 断言同步后重跑 7/7），`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-38 | **侧栏头部加高与标签去药丸（用户反馈「文件和大纲这个区域的功能，高度有点低了，可以调整高一点。然后样式不要搞边框样式，直接一半」）**：纯样式修订——① 头部高度 36px→44px（`height:44px`、上下 padding 8px），标签区不再局促；② 标签轨道去药丸：`.sidebar-tabs` 删除容器底色（rgba 0.08）/圆角/内边距，铺满整行；`.seg-tab` 改 `flex:1 1 0` **各占一半宽度**，删除 min-width 72px / 14px 水平 padding / 选中 `box-shadow`（去「边框感」），选中态只用柔和底色 `--bg-sidebar-hover` + 加粗；③ tab 改 flex 布局使文字垂直光学居中（|Δ| 0.5→0px）；④ `verify-cr28` 断言 3 同步为「容器无底色 + 两枚各占一半」 | 改 `src/components/Sidebar.vue`；新增 `scripts/verify-cr38.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr38-verification.json`、`ui-cr38.png`、`ui-cr38-header-zoom.png`；改 `scripts/verify-cr28.mjs`；重取 `docs/.gate-baseline.json` | +0.1 人日（估算，纯样式 + 断言同步 + 验证脚本） | 0 | **头部更高更透气、标签无药丸边框感、等宽各半**：功能行为不变（CR-31 6/6、CR-33 10/10 仍 PASS），tab 文字光学居中 0px、3 倍放大目测达标。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **6/6 PASS**，既有回归 **145 项全 PASS**（桌面 18 + CR-29 12 + CR-28 13 + CR-27 14 + CR-30 16 + CR-31 6 + CR-33 10 + CR-34 9 + CR-35 8 + CR-36 7 + CR-37 7 + CR-21 10 + CR-23 12 + 布局 11），`pnpm build`/`vue-tsc` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-39 | **删除阴影晕染特效（用户反馈「模糊特效删除掉」，AskUserQuestion 选定「阴影晕染→细分界线」）**：① 四处 CR-28 柔和阴影分界删除改 1px 细线——`.title-bar` border-bottom / `.status-bar` border-top / `.sidebar` border-right / `.sidebar-footer` border-top，均 `var(--border-w) solid var(--divider-soft)`（浅 #f0f0f0 / 深 #3a4046 自适应），box-shadow 归 none；② tokens.css 删浅/深两组共 6 行 `--shadow-divider-*`；③ `--shadow-panel`（选中行抬升）保留；④ 断言同步 verify-cr28 / verify-ui-cr21 / verify-cr29 | 改 `src/components/TitleBar.vue`、`StatusBar.vue`、`Sidebar.vue`、`src/styles/tokens.css`；新增 `scripts/verify-cr39.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr39-verification.json`、`ui-cr39.png`；改 `scripts/verify-cr28.mjs`、`verify-ui-cr21.mjs`、`verify-cr29.mjs`；重取 `docs/.gate-baseline.json` | +0.1 人日（估算，样式回退 + 断言同步 + 验证脚本） | 0 | **分界清晰无晕染**：四处细线 1px、阴影 none、深浅主题自适应；选中行抬升阴影不受影响（CR-28 检查 4 仍 PASS）。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **8/8 PASS**，既有回归 **157 项全 PASS**，`pnpm build`/`vue-tsc` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-40 | **编辑体验批（用户五批选择第一批）**：① T-021/T-024 默认复制=富文本：`copy` 经 ClipboardItem 写 text/html（DOMSerializer 语义 HTML，无主题 CSS）+ text/plain 兜底；② T-025 智能粘贴：`paste` 优先取剪贴板 text/html 经 ProseMirror DOMParser parseSlice 按 schema 解析（h1→标题节点、strong→加粗），失败退纯文本；③ T-026 选区语义：新增 `selectMarkRange`（Ctrl+E 样式范围）与 `deleteWordAtCursor`（Ctrl+Shift+D 删词），编辑菜单新增两项（无加速器），Ctrl+E 由选段校正为选样式范围；④ App.vue 补 window CustomEvent「menu-command」自动化入口 | 改 `src/composables/useEditorCommands.ts`、`src/App.vue`、`src-tauri/src/lib.rs`；新增 `scripts/verify-cr40.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr40-verification.json`、`ui-cr40.png`；改 `docs/Typora功能清单.md`（T-021/024/025/026 已覆盖）；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，富复制 + 智能粘贴 + 选区两命令 + 验证脚本） | 0 | **剪贴板三语义齐备（富/Markdown/纯文本）、粘贴保结构、选区四键与 Typora 同位**。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **9/9 PASS**，既有回归全量 PASS，`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-41 | **GitHub Alert 批（用户五批选择第二批，T-037 缺失转已覆盖）**：① `src/plugins/githubAlert.ts` $prose 装饰插件：blockquote 首段 [!NOTE]/[!TIP]/[!IMPORTANT]/[!WARNING]/[!CAUTION] 打 md-alert + alert-<type> 类（兼容 `\[!TYPE]` 转义）；② tokens.css 浅/深各 5 个 alert 色 token（GitHub 官方配色），editor.css color-mix 派生底色；③ 段落菜单「Alert：五型」转换（无加速器），`alert(type)` 包 blockquote + 段首插标记；④ readMarkdown 出口还原 `\[!TYPE]` 转义保证 Round-Trip 与 GitHub 识别；⑤ fixture `alert-doc.md` | 改 `src/components/MilkdownInner.vue`、`src/App.vue`、`src/styles/tokens.css`、`src/styles/editor.css`、`src-tauri/src/lib.rs`；新增 `src/plugins/githubAlert.ts`、`docs/benchmarks/tree-fixture/alert-doc.md`、`scripts/verify-cr41.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr41-verification.json`、`ui-cr41.png`；改 `docs/Typora功能清单.md`；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，装饰插件 + 转换命令 + 转义还原 + 验证脚本） | 0 | **五型 Alert 渲染配色分明、普通引用不受影响、菜单转换可用、源码往返原样**。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **7/7 PASS**，既有回归 **176 项全 PASS**，`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-42 | **只读+快捷键批（用户五批选择第三批）**：① T-056 只读模式：偏好开关（`xinfeimd-readonly`）→ `editable` prop 链 → MilkdownInner `view.setProps({editable})` 接管（绕开 Milkdown host 插件恒 true 的 props.editable）；loading watch 兜底初值；只读链接点击经 `open_external`（仅 http/https，explorer.exe 独立参数）；② T-046：视图菜单补「文件树 Ctrl+Shift+3」、大纲加速器 Ctrl+Shift+1；Ctrl+Shift+2 Articles 不适用（CR-31 减法口径）；③ 应用户新指令完成《开源同类编辑器优势调研》（MarkText/Zettlr/VNote）作为需求输入 | 改 `src/App.vue`、`src/components/MilkdownEditor.vue`、`MilkdownInner.vue`、`PreferencesModal.vue`、`src-tauri/src/lib.rs`；新增 `scripts/verify-cr42.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr42-verification.json`、`ui-cr42.png`、`docs/开源同类编辑器优势调研.md`；改 `docs/Typora功能清单.md`（T-046/056 已覆盖）；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，只读链路 + 菜单快捷键 + 调研文档 + 验证脚本） | 0 | **只读即时生效/重启保持/输入无效/链接可开；面板快捷键与 Typora 同位**。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **10/10 PASS**，既有回归全量 PASS，`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-43 | **粘贴图片落盘（用户竞争力批次第一项，MarkText/VNote 双源印证）**：paste 拦截图片→后端 `save_image_file`（文件名白名单防穿越，`assets/` 自动建目录）→插入 schema image 节点相对链接；未保存文档返回先保存提示 | 改 `src/components/MilkdownInner.vue`、`MilkdownEditor.vue`、`src/App.vue`、`src-tauri/src/lib.rs`；新增 `docs/benchmarks/tree-fixture/paste-doc.md`、`scripts/verify-cr43.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr43-verification.json`、`ui-cr43.png`；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，paste 拦截 + 后端命令 + 验证脚本） | 0 | **粘贴图片落盘 assets/、相对链接可随文档迁移**：磁盘断言真实验证（落盘 70B、img src、Markdown 引用）。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **6/6 PASS**，既有回归全量 PASS，`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-46 | **删除 DOM 标题栏（用户反馈「编辑器上方标题多余，当前显示无标题」）**：① 移除 `TitleBar.vue` 组件与 App 引用——窗口控制/拖拽自 CR-29 起由 Windows 原生标题栏唯一承担（decorations 默认），DOM 标题栏仅剩文件名显示属冗余；② `.app` 骨架双列三行→双列两行（`1fr + 状态栏`），编辑区 grid-row 1 顶到内容区顶，侧栏贯穿两行，`.status-hotzone` 行位同步；③ tokens.css 删 `--ui-titlebar-h`；④ 文件名/脏标记仍由状态栏呈现 | 改 `src/App.vue`、`src/styles.css`、`src/styles/tokens.css`；删除 `src/components/TitleBar.vue`；新增 `scripts/verify-cr46.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr46-verification.json`、`ui-cr46.png`；同步 cr28/cr29/ui-cr21/layout-cr19/cr39 旧断言；重取 `docs/.gate-baseline.json` | +0.25 人日（估算，组件删除 + 骨架两行化 + 验证） | 0 | **DOM 顶部零占用：编辑区直达窗口内容区顶，「无标题」字样不再单独占据一行**；窗口拖拽/控制不受影响（原生标题栏）。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **7/7 PASS**，回归全量 PASS，`pnpm build`/`vue-tsc` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-45 | **Git diff 状态栏常驻化（用户反馈「git 不能一直显示，设计还不够好用」；AskUserQuestion 裁决：状态栏常驻 + 点开浮层）**：① 移除侧栏第三标签「Git」，侧栏回归文件/大纲两 tab 各半（CR-38 口径恢复）；② StatusBar 常驻 Git 统计字段（非仓库/无文档不渲染零占用、无改动淡色「Git」、有改动 `+N -M`），点击 toggle 浮层；③ `GitDiffPopup.vue` 浮层（fixed 右下锚定状态栏上方、1px 细边框无阴影、内嵌纯展示化 GitDiffPanel、点外部 pointerdown 捕获收起、状态栏字段 pointerdown 豁免防 toggle 打架）；④ `useGitDiff.ts` 改模块级共享 store（状态栏/浮层同一份结果、防抖 1s 不再依赖标签可见、非仓库/无 git 结论按文档路径缓存防重复 spawn git、stats 行数聚合 rewritten 按 \n 拆分计）；⑤ dispatchMenu 双入口 view-git-diff（菜单/Ctrl+Shift+G）与 toggle-git-diff（状态栏字段）均 toggle | 改 `src/components/Sidebar.vue`、`StatusBar.vue`、`GitDiffPanel.vue`、`src/App.vue`、`src/composables/useGitDiff.ts`、`useSidebar.ts`、`PreferencesModal.vue`；新增 `src/components/GitDiffPopup.vue`、`scripts/verify-cr45.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr45-verification.json`、`ui-cr45.png`；同步 cr33/cr31/cr38/cr28/cr44 旧断言（两 tab、各占一半、浮层开关）；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，StatusBar 字段 + 浮层组件 + store 改造 + 验证） | 0 | **Git 状态无需切侧栏即可见：改动行数常驻状态栏、diff 浮层随点随开随点随收、非仓库零占用**。侧栏回归 CR-38 两 tab 口径。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **11/11 PASS**（真实磁盘临时 git 仓库 + 非仓库目录），既有回归全量 PASS，`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-44 | **Git diff 视图（用户裁决：diff+文件树标记、侧栏第三标签、内存文本、Rust+jsdiff；v1.3 用户简约化裁决砍词级/折叠/状态条；P-03 只读子集先行，写操作不做）**：① Rust `run_git`+`git_head_text`（仅 rev-parse/show 只读子命令、`-c core.quotepath=false`、3s 超时 kill、relpath canonicalize 前缀校验防穿越、错误分类返回不 panic）；② 侧栏第三标签「Git」+ `GitDiffPanel.vue`（三种行样式 context/del/add，token 由 alert 色 color-mix 派生，轻提示一行，空态收敛 3 种）；③ jsdiff `diffLines` 行级 + 相似度守卫（<0.3 整篇替换）+ 过大跳过（>1MB/>2 万行）+ 编辑器内存文本防抖 1s 进 diff；④ 菜单 view-git-diff 无加速器 + Ctrl+Shift+G 前端接管（D-27）；⑤ MilkdownInner emit 双通道（input+MutationObserver 80ms 合并，writeMarkdown 抑制防打开即脏）。**CR-45 修订：侧栏第三标签移除，呈现收归状态栏字段 + 浮层（GitDiffPanel 转纯展示组件）** | 改 `src/components/Sidebar.vue`、`MilkdownInner.vue`、`PreferencesModal.vue`、`src/App.vue`、`src/composables/useSidebar.ts`、`src/styles/tokens.css`、`src-tauri/src/lib.rs`；新增 `src/components/GitDiffPanel.vue`、`src/composables/useGitDiff.ts`、`scripts/verify-cr44.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr44-verification.json`、`ui-cr44.png`、`ui-cr44-panel.png`；新增依赖 `diff@9`；新增 `docs/GitDiff功能设计.md`（v1.3，含预验证 §10）与设计预验证证据（cr44-design-fixture-verify.json / cr44-design-jsdiff-perf.json / ui-cr44-design-verify.json）；重取 `docs/.gate-baseline.json` | +1 人日（估算，设计+预验证+后端命令+Panel 组件+验证脚本） | 0 | **当前文档 vs HEAD 只读 diff：未保存修改可见、未跟踪整篇新增、非仓库空态不报错、零写操作防穿越**。设计预验证反哺两条硬规则（quotepath 必显式、porcelain 解析禁整段 trim、O(ND) 守卫）。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **15/15 PASS**（真实磁盘临时 git 仓库；CR-45 起断言同步为浮层口径后复跑全 PASS），既有回归全量 PASS，`pnpm build`/`vue-tsc`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-47 | **原生标题栏显示文件名 + 侧栏去过度颜色（用户反馈「顶部名字应该是文件名字」「文件/大纲文字颜色改成黑色，不要设计过度的颜色」）**：① App.vue watch([fileName, dirty]) → `getCurrentWindow().setTitle()`，格式 `* 文件名`（未保存）/`文件名`，无文档「无标题」；capabilities 补 `core:window:allow-set-title`；② 侧栏「文件/大纲」tab 文字统一正文黑 `--fg-primary`（选中仅靠底色+字重，删蓝色文字）；③ 大纲条目统一正文黑（层级只靠字重，删多级灰阶），激活项文字改黑保留柔和底色；④ 文件树空态动作/右键主按钮蓝字→正文黑 | 改 `src/App.vue`、`src/components/Sidebar.vue`、`OutlinePanel.vue`、`FileTreePanel.vue`、`src-tauri/capabilities/default.json`；新增 `scripts/verify-cr47.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr47-verification.json`、`ui-cr47.png`；重取 `docs/.gate-baseline.json` | +0.25 人日（估算，标题联动 + 颜色收敛 + 验证） | 0 | **原生标题栏=文件名（未保存加 `*`），侧栏文字回归正文黑无蓝色**。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **8/8 PASS**（原生标题从 Win32 侧读取），回归全量 PASS，`pnpm build`/`vue-tsc` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-48 | **完善编辑器右键菜单（用户反馈「右击菜单你要完成一下」，对齐 Typora 0.9.98 右键结构）**：① 保留 7 项剪贴板簇；② 新增「段落」二级子菜单（正文/标题 1-6/引用/代码块/公式块/三种列表/增加/减少缩进 15 项，复用既有 para-* 命令零新增能力），flyout 以 hover + focus-within 双通道展开（键盘可达）；③ 新增「全选」（复用 edit-select-all）；④ 子菜单样式与主菜单同一视觉体系（全 token 无裸值） | 改 `src/App.vue`（模板+菜单项）、`src/styles.css`（ctx-group/ctx-submenu/ctx-parent/ctx-arrow 样式）；新增 `scripts/verify-cr48.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr48-verification.json`、`ui-cr48.png`；同步 cr34 旧断言（菜单 24 项口径）；重取 `docs/.gate-baseline.json` | +0.25 人日（估算，子菜单结构 + 样式 + 验证） | 0 | **右键菜单对齐 Typora：段落转换/全选入口齐备，全部复用既有命令**。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **10/10 PASS**，回归 **227 项全 PASS**，`pnpm build`/`vue-tsc` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-49 | **右键菜单补「插入」组（用户反馈「插入组也补上，图片、表格、链接一起」，对齐 Typora 0.9.98 右键结构）**：① 新增「插入」二级子菜单（图片/表格/链接 3 项），复用 CR-48 ctx-group hover + focus-within 双通道结构；② `useEditorCommands.insertTable`：gfm preset 节点装配 3×3 表格（1 表头 + 2 内容行），schema 缺节点防御跳过；③ 图片：隐藏 file input（WebView2 原生选择器）→ `save_image_file`（CR-43 后端）落盘 assets/ → 插入 image 节点相对路径，失败走状态栏提示；④ 链接复用 fmt-link（选区套 link 标记）；⑤ dispatchMenu 新增 insert-image/insert-table/insert-link 三命令 | 改 `src/App.vue`（菜单组 + 隐藏 input + onImageFileChosen + dispatchMenu）、`src/composables/useEditorCommands.ts`（insertTable）、`src/styles.css`（.hidden-image-input）；新增 `scripts/verify-cr49.mjs` 与 `docs/benchmarks/ui-contrast/ui-cr49-verification.json`、`ui-cr49.png`；重取 `docs/.gate-baseline.json` | +0.25 人日（估算，子菜单 3 项 + 表格命令 + 图片链路 + 验证） | 0 | **右键即可插入图片/表格/链接，全部复用既有命令与后端，零新增面板**。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **18/18 PASS**，回归 cr23~cr44 全 PASS（cr45 起按用户指令终止 dev 实例，其余沿用上次证据），`pnpm build`/`vue-tsc` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-50 | **功能清单易项批（用户裁决「逐批做缺口到全绿，先易后难」，G-12 前置）**：① T-027 跳到选区 Ctrl+J（`jumpToSelection` 走 `tr.scrollIntoView()`，前端键盘监听 + 原生编辑菜单项，无加速器）；② T-062 标题自动编号（偏好开关挂 `<html data-heading-number>`，CSS counter `::before` 层级编号，纯展示不进 doc/md，默认关闭）；③ T-016 打印（原生文件菜单 + `window.print()` + `@media print` 隐藏外壳）。同步 verify-cr48 旧断言 9→10 项（CR-49「插入」组合法变更，非放宽） | 改 `src/App.vue`、`src/composables/useEditorCommands.ts`、`src/components/PreferencesModal.vue`、`src/styles/editor.css`、`src/styles.css`、`src-tauri/src/lib.rs`、`scripts/verify-cr48.mjs`；新增 `scripts/verify-cr50.mjs`、`docs/benchmarks/ui-contrast/ui-cr50-verification.json`；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，3 功能项 + 验证 + 同步旧断言） | 0 | **清单 3 项缺口闭环（T-027/T-062/T-016），为 G-12 全绿铺路**。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期；G-06 裸色值/间距欠账未放大（打印样式全 token）** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **11/11 PASS**（Ctrl+J 视口 scrollTop 0→243169、编号 counter 生效、打印样式断言），关键回归 cr48 10/10 / cr49 18/18 / cr37 / cr42 全 PASS，`pnpm build` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-51 | **功能清单中项批（G-12 前置，先易后难第二批）**：① T-017 导出后动作（`reveal_path` 原生打开目录/文件，仅绝对路径+独立参数无 shell）+ 默认目录三模式（last/same/custom，custom 经 `pick_directory` 原生选择器）；② T-018 YAML frontmatter 覆盖导出（`parseFrontmatter` 白名单 title/export_dir/export_after，**默认关闭**且显式开启，相对路径防穿越，覆盖 exportHtml 的文件名/目录/动作）；③ T-069 图片增强——尺寸写 title（`width=N`，RT 无损）+ `imageAttr` 注入 style、图片根目录（`save_image_file` 接 `image_root`，前后端双重防穿越）、网络图下载（粘贴/拖入 http(s) URL→fetch→落盘复用后端）；④ T-070 视频拖入落盘以标准 Markdown 图片节点插入 + `embedSafetyPlugin` 白名单识别（video/iframe/embed，src 限相对/https，拒 script/on*/javascript:），未信任仅源码文本、信任后仅样式区分**不注入可执行 DOM**（F-21/E-05 安全模式） | 改 `src/App.vue`、`src/composables/useExport.ts`、`src/components/PreferencesModal.vue`、`src/components/MilkdownInner.vue`、`src/styles/editor.css`、`src-tauri/src/lib.rs`；新增 `src/plugins/embedSafety.ts`、`scripts/verify-cr51.mjs`、`docs/benchmarks/ui-contrast/ui-cr51-verification.json`；重取 `docs/.gate-baseline.json` | +0.75 人日（估算，4 功能项 + 安全裁决 + 验证） | 0 | **清单 4 项缺口闭环（T-017/T-018/T-069/T-070），为 G-12 全绿铺路；frontmatter 与嵌入安全均默认关闭不放宽**。**未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期；G-06 欠账未放大（4/12 维持，新样式全 token）** | 本人、**大模型执行者** | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CDP **30/30 PASS**（含偏好切换写 localStorage、真实落盘到自定义根目录并读回、`../` 越界拒绝、parseFrontmatter 浏览器侧真实解析），关键回归 cr49 18/18 / cr48 10/10 / cr43 / cr37 / cr36 全 PASS、cr50 11/11（一次偶发滚动竞态重跑通过），`pnpm build`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未放宽任何门禁阈值** |
| CR-55 | **UI 证据链落地 + 两处实测缺陷修复（面向 G-07/G-08）**：① 新增 `scripts/collect-ui-evidence.mjs`——真实桌面窗口采集样张 `sample.md`、`computed-styles.json`、`dom-metrics.json`（每条记录含 gate_id/requirement_id/verdict/measured/threshold/environment/command/produced_at/producer/evidence_files），G-07 由 FAIL 转 PASS；② 修复**内容左偏 10px**：`.editor-wrap` 的 10px 细滚动条占宽使 860px 内容盒在容器内左偏（实测左右 45/55），改 `scrollbar-gutter: stable both-edges` 后三档窗口宽实测左右均等（0px 偏差）；③ 修复**对比度不达标**（UI-C03）：侧栏 4.29:1、状态栏 2.73:1、链接 3.99:1 均低于 4.5，调整 `--fg-secondary`/`--fg-muted`/`--accent`（浅色）与 `--fg-secondary`/`--fg-muted`（深色），实测 6.12 / 5.11 / 4.75 与 5.92 / 4.76，灰阶仍无彩色偏移；④ 记录 **7 项规范阈值与 0.9.98 校准真值冲突**（状态栏 26 vs 30、正文行高 1.75 vs 1.6、代码 0.875em vs 实测 12.96px、引用 3px/16px vs 4px/15px、粗体 600 vs 700、编辑区上下 48/120 vs 20/100、列表缩进 24 vs 30），交裁决后再打勾。 | 改 `src/styles.css`、`src/styles/tokens.css`、`docs/PRD.md`（v1.43→v1.44）；新增 `scripts/collect-ui-evidence.mjs`、`docs/benchmarks/ui-contrast/{sample.md,computed-styles.json,dom-metrics.json,ui-evidence-*.png}`、`docs/evidence/cr55-ui-evidence.md` | +0.5 人日（估算：采集器 + 两处修复 + 冲突归集） | 0 | **只按实测判定，不为凑绿改阈值**：冲突项不并入本次打勾；两处修复均有前后实测对比；token 变更只调明度、不改色相与层级，G-06 裸值欠账不放大 | 本人、大模型执行者 | **已验证：G-07 PASS；三档窗口宽居中偏差 0px；对比度浅 6.12/5.11/4.75、深 5.92/4.76** |
| CR-56 | **UI 规范跟随 0.9.98 实测校准 + 门禁判定自洽 + 偏好设置面板重做（用户裁决「规范跟随实测」；用户反馈「偏好设置界面太丑、宽度太小」）**：① **7 条阈值按 0.9.98 实测校准**（正文行高 1.75→1.6、代码 0.875em→0.9em/14.4px、引用 3px/16px→4px/15px、粗体 600→700、编辑区上下 48/120→20/100、列表缩进 24→30px、状态栏 26→30px），每条附 0.9.98 选择器依据；UI-S02 验收口径改为「量取上下内边距」（0.9.98 无末行居中行为）；5.2 校准表回填 7 行差异与结论；② **修两处实测缺陷**：`pre code` 二次缩放（0.9em×0.9em=12.96px → 14.4px）、补 `==高亮==` 样式（`--bg-highlight` 浅 #e8e4d6 S=28% / 深 #4a4433 S=18%，均 ≤30%）；③ **修 G-03 判定缺陷**：原实现以「含 ☐ 的行」计数校验 61 条清单，与 G-08「含 ☑ 的行」方向相反，逐条打勾必然使 G-03 变红（实测 61→47，两门禁互斥），改为锚定行尾状态单元格 `\| ☐ \|` / `\| ☑ \|` 计数，并同时增严——同一行出现两个状态标记判非法、条目重复判非法；④ **偏好面板重做**：360×70vh 单列（10 组共 758px 内容塞进 546px 高，底部「图片 / 嵌入内容安全 / 自定义导出」三组被裁、药丸被迫折行）→ **760×460 两列**（左 4 分类导航「外观 / 编辑 / 导出 / 图片与安全」+ 右内容），开关由整行大药丸改**行式**（名称左、旋钮右，状态只由旋钮表达，去掉「已开启（…）/已关闭」动态文案），输入行改「固定标签列 + 自适应输入列」，全部控件补 `data-pref` 稳定属性（23 处），分类支持 ↑↓/←→/Home/End 键盘换页且焦点跟随 | 改 `docs/UI设计规范.md`、`scripts/check-gates.mjs`（G-03 判定）、`src/components/PreferencesModal.vue`、`src/components/StatusBar.vue`、`src/styles/editor.css`、`src/styles/tokens.css`、`scripts/verify-cr36.mjs`、`scripts/verify-cr42.mjs`；新增 `scripts/verify-cr56.mjs`、`docs/benchmarks/ui-contrast/ui-cr56-prefs-*.png` | +1.5 人日（估算：面板重做 + 门禁判定修正 + 40 项验证） | 0 | **不绕过门禁、不为凑绿放宽**：G-03 属判定缺陷（两门禁对同一状态列互斥），按 C-19 走 CR 并重取基线，修正后判定更严；7 条阈值一律跟随 0.9.98 实测而非放宽；面板改造后既有脚本选择器由文案匹配改 `data-pref`，回归 cr36 7/7、cr37 7/7、cr42 10/10、cr50 11/11、cr51 30/30、cr52 23/23、cr53 21/21 全绿；**另修 cr36 遗留失效断言**（原写死 `groups===5`，CR-50/51/52/53 增组后 HEAD 已记录 groups=9 FAIL，改为「基线五组必须存在 + 分组无重复」，不写死会随 CR 增长的数字） | 本人（用户反馈）、大模型执行者 | **已验证：CR-56 40/40 PASS（真实桌面窗口）；G-03 转 PASS；四页无横纵向溢出、药丸单行、旋钮贴行右边界；对比度浅 12.63/6.12/6.39、深 5.73/6.93** |
| CR-57 | **G-06 欠账清零（用户指派「G-06 那 12 处非刻度间距也一起放大」，并按清账口径连带裸色值与规范/实现漂移）**：① **12 处非刻度间距全部收敛**——`FileTreePanel` / `OutlinePanel` 的 6px / 10px 改引 `--sp-panel-pad-y` / `--sp-btn-pad-x`，`StatusBar` 的 2px / 6px 改引 `--sp-actions-gap` / `--sp-actions-pad-x`；文件树与大纲共 3 处 1px 行间隙（`margin:1px 0` ×2、`gap:1px`）**直接移除**（0.9.98 文件树 / 大纲本就是连续行，实测行高仍 27.5px、相邻行间隙 0）；② **4 处裸色值清零**——新增 `--bg-mask`（`rgba(0,0,0,.25)`）替代偏好遮罩裸值；`StatusBar` 三处 `var(--item-hover-bg, rgba(0,0,0,.06))`（该变量从未定义、兜底一直在生效）改引 `--bg-sidebar-hover`（0.9.98 `--item-hover-bg-color` 校准值）；③ **补齐规范登记却未定义的 3 个 `--shadow-divider-*`**（浅深各一套，CR-28 登记遗漏），并从 1.1 表移除已被 CR-46 废弃的 `--ui-titlebar-h`；④ **修规范 1.1 表与 tokens.css 的值漂移**：`--ui-statusbar-h` 26→30、`--ui-content-pad-top` 30→20、`--ui-content-pad-bottom` 70→100 | 改 `src/styles/tokens.css`、`src/components/FileTreeNode.vue`、`src/components/FileTreePanel.vue`、`src/components/OutlinePanel.vue`、`src/components/StatusBar.vue`、`src/components/PreferencesModal.vue`、`docs/UI设计规范.md`；新增 `scripts/verify-cr57.mjs`、`docs/benchmarks/ui-contrast/ui-cr57-verification.json` / `ui-cr57-sidebar-rows.png` | +0.5 人日（估算：欠账收敛 + 15 项验证） | 0 | **不绕过门禁**：G-06 无基线容差，必须真清零而非重取基线抬高阈值；1px 行间隙按「0.9.98 连续行」移除而非抬到 4px（避免列表被撑稀），差异经真实窗口 2 倍放大目视确认；`--ui-titlebar-h` 属 CR-46 已移除能力的规范残留，删表格登记但保留 tokens.css 同名注释占位；新增 `--bg-mask` 与 `--shadow-divider-*` 均写入 tokens.css 而非留在组件里，符合单一事实源 | 本人（指派 G-06 清账）、大模型执行者 | **已验证：CR-57 15/15 PASS（真实桌面窗口）；G-06 转 PASS（裸色值 0、非刻度间距 0、token 名一致）；回归 cr28 11/11、cr30 16/16、cr31 6/6、cr41 7/7、cr42 10/10、cr43 6/6、cr44 15/15、cr45 11/11、cr50 11/11、cr51 30/30、cr52 23/23、cr53 21/21、cr56 40/40；cr34 8/9 为既有遗留（HEAD 已记录同一 FAIL：断言用整张菜单比对 7 项剪贴板簇），本批未触碰菜单** |
| CR-58 | **G-13 首批：D-16 数据不丢内核 + S-01/S-03/S-04 真实注入演练（用户指派「直接做 G-13」，裁决范围「实现数据不丢内核 + 跑 S-01/S-03/S-04」）**：① 新增 `src-tauri/src/stability.rs`，`save_text_file` 从「`fs::write(tmp)` + `rename`」（无 fsync / 无 journal / 无 `.bak`，断电即丢）改为 4.2 状态机——登记目录 → 写 tmp → **fsync 文件** → journal 落盘并 fsync → **`.bak` 备份旧版** → rename → 目录 fsync → 删 journal；② **启动自检**实现方案 5.1 的 1/2/3/8 步（扫 journal、按 W1～W6 前滚或清账、清孤儿 tmp、全程写 `recovery.log`），在菜单构建前完成，残留事务先于任何写盘被处理；③ **W1～W6 注入点** + 演练入口（全部仅由环境变量触发，正常启动零执行、无用户可触达入口）；④ **补 S-03/S-04 前置能力**——保存失败由 `console.error` 改为经状态栏 `xinfeimd:notice` 明确提示（E-03），外部变更由「只跳过保存」补成**三选一对话框**（E-02：采用磁盘版本 / 另存为新文件 / 保留本地并覆盖 / 稍后决定）；⑤ **实测修正两处真实缺陷**：目录登记必须早于写 tmp，否则 W1/W2 崩溃后无 journal 可依、孤儿 tmp 无从定位（首轮 18 次里 6 次残留）；演练必须显式覆盖应用数据目录，因 `APPDATA` 环境变量对 Rust `dirs` 无效、首版其实写进了用户真实目录 | 改 `src-tauri/src/lib.rs`、`src-tauri/Cargo.toml`（serde_json）、`src/App.vue`、`src/composables/useDocument.ts`、`docs/稳定性与内存优化方案.md`；新增 `src-tauri/src/stability.rs`、`src/components/ConflictDialog.vue`、`scripts/drill-s01.mjs`、`scripts/drill-s03.mjs`、`scripts/drill-s04.mjs`、`scripts/gen-stability-evidence.mjs`、`scripts/verify-cr58.mjs`、`docs/evidence/stability/S-01～S-04.json` + `recovery.log`、`docs/evidence/cr58-data-integrity.md` | +2.5 人日（估算：内核 + 三选一 + 三套演练） | 0 | **不虚报**：G-13 仍判 FAIL（缺 S-02/S-05/S-06/S-07/S-08），本批只把缺项从 9 降到 5，不宣称通过；证据 `verdict` 由脚本按判据机械计算（C-18），无手填 pass 入口；**明确挂账**——方案 5.1 第 4～7 步（哈希校验 / 草稿 / 恢复面板 / 撤销栈）与 M-1～M-10 未实现，S-06 与 UQ-07「不存未保存草稿」冲突待裁决；未改任何 `[目标]` 数值与 ST/FD/S/M 编号 | 本人（指派 G-13）、大模型执行者 | **已验证：CR-58 18/18 PASS（真实桌面窗口）；S-01 18 轮强杀「半截文件 0 / 自检后残留 0 / 恢复 V1 12 次·V0 6 次」，W1/W2 回滚旧版、W3 前滚新版、W4～W6 清账，与方案 4.3 表逐窗吻合；S-03 五项（只读目录 / 只读目标 / 文件被删重建 / GBK 拒绝改写 / Pandoc 缺失）全过；S-04 10/10（三选一各分支结果正确、绝不静默覆盖）；回归 cr36 7/7、cr42 10/10、cr43 6/6、cr45 11/11、cr50 11/11、cr51 30/30、cr56 40/40、cr57 15/15** |
| CR-59 | **G-13 第二批：S-08 泄漏冒烟（用户指派「S-08 先做掉，别等断电」，即先做不依赖人工断电的演练项）**：① 新增 `scripts/drill-s08.mjs`——真实 Tauri 桌面窗口（CDP 9222）20 轮「打开 32 万字大文档 → `file-new` 关闭」，逐轮采打开态与关闭后工作集（口径同 `collect-memory.mjs`：`xinfeimd.exe` + 其直接子 `msedgewebview2.exe` 之和）、JS 堆、M-8 台账快照、对象 URL 计数；② **四条判据全部实采**——工作集基线 215.22 MB → 末轮 215.16 MB（**-0.03%**，预热后最大 219.79 MB = +2.1%）、20 点曲线最长严格递增子序列 **7/20**（非单调）、台账 `remaining=0`、对象 URL created/revoked/live **0/0/0**；③ **M-8 首次真实接线**——`useDocument.releaseDoc()` 在新建 / 导入 / 侧栏打开 / 对话框打开四处、`applyPath` 之前调用 `dispose(旧 docId)`，此前 `src/core/lifecycle.ts` 无任何调用点（台账是空壳）；台账导出仅在 `import.meta.env.DEV` 挂 `window.__xinfeiLifecycle`，生产构建整块移除、无用户可触达入口；④ **对象 URL 不做假设**——测量期包裹 `createObjectURL`/`revokeObjectURL` 计数，而不是「没写过所以一定是 0」；⑤ 证据 `S-08.json` 由 `gen-stability-evidence.mjs` 按四判据逐条机械判定（C-18，无手填 pass 入口），曲线算术与 `delta_pct`/`monotonic_lis` 由 `verify-cr59.mjs` 复算校验 | 改 `src/composables/useDocument.ts`、`src/core/lifecycle.ts`、`scripts/gen-stability-evidence.mjs`、`docs/稳定性与内存优化方案.md`；新增 `scripts/drill-s08.mjs`、`scripts/verify-cr59.mjs`、`docs/evidence/stability/S-08.json`、`docs/benchmarks/stability/S-08.raw.json`、`docs/evidence/cr59-leak-smoke.md` | +0.75 人日（估算：演练脚本 + M-8 接线 + 证据与验证） | 0 | **不虚报**：G-13 仍判 FAIL（缺 S-02/S-05/S-06/S-07），本批只把缺项从 5 降到 4，不宣称通过；**局限如实写入证据**——`ledger_entries_total=0`（M-1～M-4 未实现，`remaining=0` 属空集通过、不构成强证据）、对象 URL 本就不产生（图片走 Tauri asset 协议，判据由架构而非释放逻辑满足），两项待 M-3/M-8 铺开后必须重跑；「关闭」操作化为 `file-new` 并写入 `environment.closing_semantics`，不做隐含假设；未改任何 `[目标]` 数值、S/M 编号与判定阈值 | 本人（指派 S-08）、大模型执行者 | **已验证：CR-59 25/25 PASS（真实桌面窗口：静态契约 20 项 + 动态接线「登记后台账 remaining=1 → 关闭文档 disposer 执行 → remaining 归零、正文清空」）；S-08 20 轮基线 215.22→215.16 MB、LIS 7/20、台账 0、对象 URL 0/0/0；回归 cr36 7/7、cr42 10/10、cr43 6/6、cr45 11/11、cr50 11/11、cr51 30/30、cr56 40/40、cr57 15/15、cr58 18/18，S-04 重跑 10/10** |
| CR-61 | **S-06 恢复时延 spike（用户指派「开 spike，先测 A 和 B 的时延」，ST-05 / SQ-02 前置验证）**：① **A 路径否掉**——`taskkill /F` 命中唯一 `msedgewebview2.exe --type=renderer` 后，脚本观察 20 s + 续观至 **60 s 以上**（两次脚本化观察 60 s / 62 s），`boot` 事件零条、无新渲染进程（`--type=renderer` 计数 0），`xinfeimd.exe` 壳存活、窗口标题仍在且 `Responding=True`（即 FD-02 的「编辑区不可输入、Rust 壳仍在」），**WebView2 不会自己重载**；② **B 路径成立**——前端 500 ms 心跳 + Rust watchdog 2000 ms 超时 → `WebviewWindow::reload()`，10/10 恢复，且每轮恢复后 CDP `Input.insertText` 真实按键被 ProseMirror 接受（正文 +1），不是「元素存在就算可输入」；③ **ST-05 口径达标**——检测（杀→watchdog）中位 **1423 ms**、`reload→boot` 中位 **1961 ms**（其中渲染进程重建 **1139 ms** + JS 装载 **821 ms**）、boot→编辑区 8 ms，**检测→可输入中位 2113 ms / 最大 2285 ms ≤ 3 s**；④ **如实指出口径差**——用户实际感知中断（崩溃→可打字）中位 **3528 ms** 超 3 s，成因是 ST-05 原文「从崩溃被检测到」起算、不含检测本身；**不改判据、不改 `[目标]`**，仅登记事实供后续裁决；⑤ **发现并修掉两个真缺陷**——watchdog 武装时机（首版在启动时置「最后心跳=当前」，冷启动页面未装载完即判失联并自 reload 一次；改 `LAST_HB=0` 表示未武装、**收到第一次心跳才武装**）、测量脚本 boot 判定（用 `boots` 计数比日志行数，跨进程启动错位，把「已恢复」误判「未恢复」；改「只看崩溃后是否出现新 `boot` 事件」）；⑥ **对照量**——健康页强制 reload 命令→可输入 960/1293/1041 ms（渲染进程重建仅 38/683/651 ms），证明崩溃态多付 0.5～1.1 s 是 WebView2 重建渲染进程的固有成本；⑦ **新增** `src-tauri/src/spike.rs`（**仅 `#[cfg(debug_assertions)]` 编译，release 零字节**、不设环境变量零执行）+ `scripts/drill-s06-spike.mjs`（`--path=a|b|force`，三源 epoch 对齐：脚本 `t_kill/t_input`、Rust `watchdog_fire/reload_call_ok/boot`、前端 `editor_ready`）；证据 `docs/evidence/cr61-s06-spike.md`。**本批只做 spike，不实现草稿与恢复面板**：恢复后编辑区仅 188 字（崩溃前 250 682 字），S-06 判据「草稿内容完整」不成立，S-06 仍无证据、G-13 仍 FAIL（缺 S-02/S-05/S-06/S-07） | 改 `docs/PRD.md`（v1.49→v1.50、CR-61）、`docs/稳定性与内存优化方案.md`（v1.3→v1.4、5.4 S-06 前置验证结论、SQ-02）、`src-tauri/src/lib.rs`（debug-only 注册 5 个 spike 命令与 watchdog 启动）、`src/main.ts`（dev-only 探针）、`.gitignore`（放行 spike 原始日志）；新增 `src-tauri/src/spike.rs`、`scripts/drill-s06-spike.mjs`、`scripts/verify-cr61.mjs`、`docs/evidence/cr61-s06-spike.md`、`docs/benchmarks/stability/S-06-spike-{a,b,force}.json` | +0.4 人日（估算：探针实现 + 13 轮真实注入测量 + 证据与校验脚本） | 0 | **spike 不等于实现**：不写草稿、不做恢复面板，S-06 仍无证据；**不改 ST-05 目标值与任何 `[目标]` 数值**，感知中断 3528 ms 超 3 s 只登记不改口径；spike 代码只进 debug 构建，release 包内无任何 spike 命令与探针（`pnpm build` 后 dist 内 `spike_heartbeat` 0 处）；**不宣称「S-06 通过」**，也不宣称 ST-05 在发布构建下达标（dev 数字含 Vite 模块加载，release 未复测） | 本人（指派「开 spike，先测 A 和 B 的时延」）、大模型执行者 | **已验证：A 路径 2 次独立观察 0 恢复（60 s 上限）；B 路径 10/10 恢复且 10/10 真实按键成功；force 对照 3/3；verify-cr61 25/25 PASS（含证据数字与原始 JSON 复算、release 无 spike 入口、watchdog 武装时机反向断言）；`cargo check` 通过、`pnpm build` 通过；G-13 仍 FAIL（缺 S-02/S-05/S-06/S-07），门禁计数不变** |
| CR-70 | **恢复条目卡改「推荐卡」同语言（用户 2026-11-25 目测 CR-69 两张截图后裁定「第二张好一点」）**：`RecoveryPanel` 条目卡 `.recovery-item` 由 `--bg-chrome` 底 + `--divider-soft` 描边改为 `--bg-selected` 底 + `--fg-selected` 描边（浅深两套 token 自动适配），与 `ConflictDialog` 推荐卡完全同语言；UI 规范 v1.10 条目区行同步。 | 改 `src/components/RecoveryPanel.vue`、`docs/UI设计规范.md`（v1.10）；同步 `scripts/verify-cr67.mjs` 条目卡断言、`scripts/verify-cr69.mjs` 新增强调卡断言 | +0.1 人日 | 0 | **不越界**：只改一张卡的底色与描边 token 引用，data-* / emit / 按钮分级 / 门禁判据全部未动 | 本人、大模型执行者 | **已验证：verify-cr69 强调卡断言 + verify-cr67 回归** |
| CR-71 | **恢复面板多草稿逐卡动作组（上一会话在途收口，用户 2026-11-25「按强调卡继续动」）**：页脚「用磁盘版本」原绑定 `props.drafts[0]?.docId`——多草稿场景下对第 2+ 张卡点「用磁盘版本」实际作用在首卡，属真 BUG；改为「用磁盘版本」入每张条目卡动作组、各带本卡 docId 逐卡生效；动作组（丢弃红字链接 + 用磁盘版本 secondary + 恢复草稿 primary）改横排、`align-items:center` 垂直居中同线；页脚只留 quiet「稍后决定」 | 改 `src/components/RecoveryPanel.vue`；证据 `docs/benchmarks/ui-contrast/ui-cr71-recovery-2x.png`、`ui-cr71-recovery-multi-2x.png`（真实窗口 2x） | +0.2 人日 | 0 | **不越界**：data-* 钩子（restore/discard/disk/later）全部保留，emit 事件与 S-04/S-06 判据不变，只改按钮归属与排布 | 本人、大模型执行者 | **已验证：verify-cr71 + verify-cr69/cr67 回归（断言按 data-recovery 探测不受排布影响）** |
| CR-92 | **UI-F02 六态 42/42 + UI-W03 默认开启（用户「你继续」）**：7 类代表控件补齐 active / disabled / 输入 hover / 导出行选中，六态矩阵从 27/42 到 42/42，每格与默认态计算样式有差异；`SelectionToolbar` 无记录时默认开启，偏好关闭即时生效、恢复默认回到开启；真实窗口 F02 42/42、W03 6/6，`pnpm build`/G-06 通过；UQ-06 按对话授权留痕，`human_signature` 保持 null | 新增 `scripts/verify-w03.mjs`、`docs/evidence/w03-selection-toolbar.md`；改 `scripts/capture-f02.mjs`、`docs/evidence/f02-six-state-matrix.md`、`src/components/Sidebar.vue`、`src/components/PreferencesModal.vue`、`src/App.vue`；PRD/README/CHANGELOG/UI 规范同步；以 `--init-baseline --cr=CR-92` 重取基线 | +0.5 人日（估算） | 0 | 低——只动视觉状态与偏好默认值；不新增编辑能力 | 本人、大模型执行者 | **已验证：W03 6/6 + F02 42/42 + 构建；UQ-06 授权留痕，人工手写签字未代签** |
| CR-98 | **F-29 流式输出（用户「继续」）**：`ai_chat_stream` 以 `stream:true` 请求 `/chat/completions`，解析 SSE `data:` 行并经 `tauri::ipc::Channel<AiStreamEvent>` 逐段推送 `delta`；`done` 携带完整结果与 `first_token_ms`、`token_estimated`；非 SSE 服务自动降级为一次增量后完成；`ACTIVE_REQUESTS` 并发上限 2，客户端 90 s 超时、单次不重试；前端 `useAi.chatStream` 只追加文本，流式期间禁用应用/放弃，完成后才可应用；真实窗口 8/8（默认关闭、密钥、连接、逐次确认、`stream:true`、增量轨迹、应用、断网），中途截图 `ui-cr97-ai-stream.png`，首字 73 ms | 改 `src-tauri/src/{ai.rs,lib.rs,Cargo.toml}`、`src/composables/useAi.ts`、`src/components/AiPanel.vue`、`scripts/verify-ai.mjs`；证据 `ui-cr97-ai.json`、`ui-cr97-ai{,-stream,-confirm,-offline}.png` | +0.3 人日（估算） | 0 | 中——流式只复用既有 BYOK 逐次授权，不新增出域；密钥仍只在系统凭据库；无 usage 的 token 为估算明示 | 本人、大模型执行者 | **已验证：verify-ai 8/8 + `cargo check`/`pnpm build`；费用/日志/重试/旧凭据清理未做，人工验收待签字** |
| CR-99 | **F-29 请求治理（用户「继续」）**：输入/输出单价（元/百万 token）用于费用估算，状态栏与日志显示 6 位小数；请求日志独立开关默认关闭，只写元数据（模型/状态/token/耗时/首字/费用/错误摘要），上限 100 条可清空；`xinfeimd-ai-endpoints` 只记端点地址，`clearAllKeys` 逐端点删系统凭据；`regenerate` 改为重新走发送确认；真实窗口 11/11 | 改 `src/composables/useAi.ts`、`src/components/AiPanel.vue`、`scripts/verify-ai.mjs`；新增 `docs/evidence/cr99-ai-governance.md`、`ui-cr99-ai-{pricing,log}.png` | +0.4 人日（估算） | 0 | 中——日志只记元数据且默认关闭；单价用户自填；端点记录不含密钥；清理仅限本机已记录端点 | 本人、大模型执行者 | **已验证：verify-ai 11/11 + `cargo check`/`pnpm build`；自动重试/日志导出/200 条评测未做，人工验收待签字** |
| CR-100 | **F-29 重试退避与日志导出（用户「继续」）**：重试默认 1 次（0～3），仅连接失败/超时/408/425/429/5xx，300/600/1200 ms 退避封顶 1500 ms；流式只在响应头前重试；日志按成功/失败筛选，导出 JSON 至下载目录 `xinfeimd-ai-logs/`，不含正文/提示词/密钥；失败清除空占位，避免零字建议应用；真实窗口 15/15（503→200、attempts=2、922 ms/首字 677 ms、筛选 3/2/1、导出无敏感） | 改 `src-tauri/src/{ai.rs,lib.rs,Cargo.toml}`、`src/composables/useAi.ts`、`src/components/AiPanel.vue`、`scripts/verify-ai.mjs`；新增 `docs/evidence/cr100-ai-retry-export.md`、`ui-cr100-ai-{retry,log-filter}.png` | +0.5 人日（估算） | 0 | 中——重试有硬上限且仅瞬时错误；日志导出仍默认关闭、只含元数据；不重放已输出流 | 本人、大模型执行者 | **已验证：verify-ai 15/15 + `cargo check`/`pnpm build`；200 条评测、RAG/Agent 与人工验收未做** |
| CR-101 | **F-28 评测集与评测器（用户「继续」；模型阈值 not-run）**：新增 `tests/ai/eval/generate.mjs` 确定性生成 200 条虚构中英样本（改写 34/摘要 34/大纲 34/续写 34/解释 32/翻译 32；中 100/英 100），每条带 `anchors`、`target_script`、长度界与列表/标题结构断言，不含真实个人信息；`eval-ai.mjs` 支持 `--validate`（14/14）、`--self-test`（6/6）与真实 OpenAI 兼容端点流式评测（SSE 首字、200 条全量才判 pass/fail、子集只标 partial），密钥只读参数/环境变量且不落报告；临时 echo SSE 冒烟 2/2 记录、`acceptance=partial`，证明采集与判定链路可用；本机无 Ollama/llama.cpp/LM Studio、无 `XINFEIMD_EVAL_KEY`，192.168.20.130 的 11434/1234/8000/8080 探测未通，故四项阈值未跑、`report.json` 未生成，不以锚点代理签字 | 新增 `tests/ai/eval/{generate.mjs,eval-ai.mjs,samples.jsonl,README.md,validation.json}`；`docs/evidence/cr101-ai-eval-dataset.md`；PRD/README/CHANGELOG 同步 | +0.4 人日（估算） | 0 | **不虚报**：数据集与自测只证明口径可复算，不证明模型质量；语义保真是锚点代理、事实性是“新数字”代理、可应用率只做 Markdown 结构预检，PRD 的“应用后 RT 无损”仍需 Tauri 真机补测；无模型时明确 not-run | 本人、大模型执行者 | **已验证：dataset 14/14 + self-test 6/6 + 临时 echo SSE 冒烟 partial；真实模型 200 条与人工验收未做** |
| CR-97 | **F-29 AI BYOK 接入（用户「你继续」；F-28 基础写法）**：AI 侧栏从离线骨架改为可配置：OpenAI 兼容端点/模型，Rust `reqwest` 发起请求（60s 超时、单次不重试），密钥 `keyring` 写 Windows 凭据管理器，前端只拿 `has_key`；默认关闭，首次启用与每次发送均需确认；`/models` 连接测试；改写/续写/翻译/摘要/大纲/解释六模板，作用域选中/段落/整篇；原文与建议并排，应用走 ProseMirror 事务可撤销、不自动写盘；失败保留正文并显示原因；本地记录模型/token/耗时，可清空；真实窗口 7/7（本地假模型，零真实密钥/零公网）。**边界：未做流式/200 条评测集/RAG/Agent；整篇不直接覆盖；应用为纯文本替换** | 新增 `src-tauri/src/ai.rs`、`src/composables/useAi.ts`、`scripts/verify-ai.mjs`；改 `src-tauri/src/{lib.rs,Cargo.toml}`、`src/components/{AiPanel,Sidebar}.vue`；证据 `ui-cr97-ai{,-confirm,-offline}.png`、`ui-cr97-ai.json` | +1.2 人日（估算） | 0 | 中——BYOK 用户自担模型条款与数据出域；密钥只在系统凭据库；逐次授权；未确认零出网；不内置密钥/权重 | 本人、大模型执行者 | **已验证：verify-ai 7/7 + `cargo check`/`pnpm build`；F-28 全量评测与 F-30/F-31 未做，人工验收待签字** |
| CR-93 | **导出完整性（用户「你继续」；F-19/F-20）**：`useExport` 不再用 DOMSerializer 重建语义 HTML，改为克隆当前 `.ProseMirror` 实时 DOM，保留表格、任务 `data-checked`、代码高亮、KaTeX、GitHub Alert、图片；剔除语言选择器 / 公式 Mermaid 隐藏源码 / contenteditable / 选中节点 class；内联 `tokens.css` + `editor.css`，按 `data-theme`/`data-heading-number` 输出；Rust `read_image_data_url` 把本地 png/jpg/gif/webp/bmp/svg 转 data URL（单文件 20MB，手写 base64，不加 crate）；真实窗口富文档 9/9 | 改 `src/composables/useExport.ts`、`src-tauri/src/lib.rs`；新增 `scripts/verify-export-rich.mjs`、`docs/benchmarks/ui-contrast/ui-cr93-{export.json,rich-doc.png}` | +0.4 人日（估算） | 0 | 低——只读当前视图 DOM 与文档本地图片；不把编辑器控件/拼写装饰写进导出 | 本人、大模型执行者 | **已验证：verify-export-rich 9/9 + `pnpm build`；人工验收待签字** |
| CR-94 | **Mermaid 11.13 图表（用户「你继续」；F-10）**：固定 `mermaid@11.13.0`，` ```mermaid ` 代码块生成 widget 预览、源码折叠、点击预览恢复源码；flowchart/sequence/class/state/gantt/pie 六类逐图渲染；Worker 因无 DOM 改为「图类型白名单 + 括号/引号配平 + 空块」门禁，主线程 `mermaid.render` 异步解析/渲染，`securityLevel=strict`，串行队列 + 主题/源码 32 条缓存；语法错误只在当前块显示错误与源码；导出保留 6 个 SVG 与错误块；真实窗口 7/7（6 ready + 1 error） | 新增 `src/plugins/mermaidRender.ts`、`src/workers/mermaid.worker.ts`、`scripts/verify-mermaid.mjs`；改 `src/components/MilkdownInner.vue`、`src/plugins/codeBlockLanguage.ts`、`src/styles/editor.css`、`package.json`；证据 `ui-cr94-mermaid{,-error}.png`、`ui-cr94-mermaid.json` | +0.8 人日（估算） | 0 | 中——固定第三方渲染库；`strict` 禁 HTML/点击链接；Worker 无 DOM 的技术限制如实登记，不宣称「Worker 内 parse」 | 本人、大模型执行者 | **已验证：verify-mermaid 7/7 + 构建；人工验收待签字** |
| CR-95 | **用户自备主题导入（用户「你继续」；F-15）**：Rust `import_theme_css(path?)` 弹 `.css` 选择器（测试可传显式路径），单文件 1MB、UTF-8；前端 `scopeUserCss` 新增 Typora 选择器映射 `#write → .ProseMirror`、`body/:root → .editor-content`、`.md-fences → pre`、`.md-table → table`，每条声明 `!important` 且只作用编辑区；偏好外观页加「导入主题 CSS…」「移除当前主题」，导入即替换自定义 CSS 并回默认预设；浅/深切换不重启仍生效；真实窗口 11/11（标题/正文/引用/代码/表格/链接 + chrome 隔离 + 移除恢复） | 改 `src/composables/useEditorCss.ts`、`src/components/PreferencesModal.vue`、`src-tauri/src/lib.rs`；新增 `scripts/verify-theme-import.mjs`、`ui-cr95-theme-{editor,prefs}.png`、`ui-cr95-theme-import.json` | +0.5 人日（估算） | 0 | 低——用户主动选文件；不下载网络主题、不分发官方资产；仅编辑区作用域 | 本人、大模型执行者 | **已验证：verify-theme-import 11/11 + 构建；人工验收待签字** |
| CR-96 | **英文拼写检查（用户「你继续」；F-21）**：本机 WebView2 缺英文系统词典，原生 `spellcheck` 不产生标记（实测红色像素 0）；改为内置 `an-array-of-english-words@2.0.0`（MIT，约 27.5 万词）Worker 离线查词，视图层 `Decoration` 波浪线，跳 code/math/link 与全大写缩写，300ms 合并、词结果缓存；CJK 不切词不检查；偏好「编辑 → 英文拼写检查」默认开启、即时开关；导出剔除 `.spell-error`；真实窗口 5/5（sentance/speling/eror 标记、中文 0 红像素、关闭后清零） | 新增 `src/plugins/spellcheckRender.ts`、`src/workers/spellcheck.worker.ts`、`src/types/an-array-of-english-words.d.ts`、`scripts/verify-spellcheck.mjs`；改 `src/components/MilkdownInner.vue`、`src/components/PreferencesModal.vue`、`src/composables/useExport.ts`、`src/styles/editor.css`、`package.json`；证据 `ui-cr96-spellcheck-{on,off}.png`、`ui-cr96-spellcheck.json` | +0.6 人日（估算） | 0 | 中——离线词表只做英文精确匹配，不处理词形/专名；不联网、不上传正文；系统词典缺失事实如实登记 | 本人、大模型执行者 | **已验证：verify-spellcheck 5/5 + 构建；人工验收待签字** |
| CR-91 | **P-05 模板系统（用户「你继续」；F-26 V1.0 官方插件）**：模板以普通 `.md` 存应用配置目录，首次写 3 个默认模板；Rust `list/save/import/export_template`，名称过滤路径分隔符与 Windows 非法字符、单模板 1MB；原生「编辑」菜单加「插入模板…」，前端 540px 面板支持载入/插入/导入/导出/保存；插入追加到当前文档末尾并交给编辑器序列化，不引入私有格式；Rust 单测 2/2、真实窗口 5/5、`pnpm build`/G-06 通过；不改门禁判据/阈值 | 新增 `src-tauri/src/templates.rs`、`src/components/TemplatePicker.vue`、`scripts/verify-p05.mjs`、`docs/evidence/p05-templates.md`；改 `src-tauri/src/lib.rs`（4 命令 + 菜单项）、`src/App.vue`；PRD/README/CHANGELOG 同步；以 `--init-baseline --cr=CR-91` 重取基线 | +0.5 人日（估算） | 0 | 低——只写用户配置目录；同名保存显式覆盖；导入导出均为标准 `.md` | 本人、大模型执行者 | **已验证：cargo 2/2 + verify-p05 5/5 + 构建；人工验收待签字** |
| CR-90 | **P-04 双链（用户「你继续」；F-26 V1.0 官方插件）**：Rust `workspace_links(root, docPath?)` 纯文件扫描 `[[...]]`；忽略行内/围栏 code；相对路径优先、否则唯一文件名，同名歧义不猜；前端侧栏「链接」第三视图展示反链/出链/未解析/SVG 关系图，点击打开；`.md` 改名后旧名引用进入未解析并告警，不自动改盘；Rust 单测 3/3、真实窗口 6/6、`pnpm build`/G-06 通过；不改门禁判据/阈值 | 新增 `src-tauri/src/links.rs`、`src/composables/useWorkspaceLinks.ts`、`src/components/LinkPanel.vue`、`scripts/verify-p04.mjs`、`docs/evidence/p04-wikilinks.md`；改 `src-tauri/src/lib.rs`、`src/components/{Sidebar,FileTreePanel}.vue`、`src/App.vue`、`src/composables/useSidebar.ts`；PRD/README/CHANGELOG 同步；以 `--init-baseline --cr=CR-90` 重取基线 | +0.6 人日（估算） | 0 | 低——只读扫描，不改磁盘；重命名仅告警，不静默批量改写引用 | 本人、大模型执行者 | **已验证：cargo 3/3 + verify-p04 6/6 + 构建；人工验收待签字** |
| CR-89 | **P-03 Git 面板写操作（用户「你开始计划完成这些功能」；F-26 V1.0 官方插件）**：在 CR-44/CR-45 只读 diff 上补 `git_status / git_stage / git_commit / git_pull / git_push`；状态列表、逐文件/全部暂存、只提交已暂存、`pull --ff-only`、push 与中文失败提示；`git add -A -- <paths>` / `git commit --message=` 均独立 argv、无 shell、30s 超时、`GIT_TERMINAL_PROMPT=0`；临时仓库 + bare 远端真实窗口 12/12 pass，`pnpm build` 通过；不改任何门禁判据/阈值 | 改 `src-tauri/src/lib.rs`、`src/components/GitDiffPopup.vue`；新增 `src/composables/useGitRepo.ts`、`scripts/verify-p03.mjs`、`docs/evidence/p03-git-panel.md`；PRD/README/CHANGELOG 同步；按 7.3 以 `--init-baseline --cr=CR-89` 重取基线 | +0.5 人日（估算） | 0 | 低——不自动 stage/commit，pull 固定 ff-only 不覆盖分叉；未跟踪文件内容不改写 | 本人、大模型执行者 | **已验证：verify-p03 12/12 + 构建；人工验收待签字** |
| CR-72 | **Esc 关闭恢复 / 冲突面板 + 侧栏过期提示修正（上一会话在途收口）**：① Esc 在恢复面板打开时等同「稍后决定」（关面板、草稿保留）、在冲突弹窗打开时等同「稍后决定」（不覆盖磁盘、不丢本地未保存），优先级排在 QuickOpen / 查找替换之后；② 侧栏「偏好设置（未实现）」——偏好设置 CR-56 已实现，去掉「（未实现）」过期提示 | 改 `src/App.vue`（全局 Esc 分支）、`src/components/Sidebar.vue`（title） | +0.1 人日 | 0 | **不越界**：Esc 不删草稿、不写盘、不代用户做三选一裁决，与「稍后决定」按钮完全同路径语义 | 本人、大模型执行者 | **已验证：verify-cr72 真实窗口 Esc 路径实测** |
| CR-74 | **S0-1 UI 校准第一批（用户选「启动 S0-1 校准批」）**：`calibrate-ui-s01.mjs` 真实窗口采集 + 静态扫描，UI-C01/C02/C04/C09/W04/W07/H04/K02/K04/K06/K07/K09/K11/K12 共 14 条 pass 打勾（14→28/73）；修 Sidebar footer 按钮 1px 透明边框残留（W04）；UI-W05 图标 16px 规范 vs 14/15px 校准实现冲突，停问待裁决；证据 `docs/benchmarks/ui-contrast/ui-s01-batch1.json` + `ui-s01-chrome-1920.png` | 改 `src/components/Sidebar.vue`（border:none）、`docs/UI设计规范.md`（v1.11→v1.12，14 行打勾）、`docs/PRD.md`（v1.60→v1.61）；新增 `scripts/calibrate-ui-s01.mjs` | +0.3 人日 | 0 | **不越界**：只改 1 处 CSS 残留与打勾状态，判据不动；W05 未擅改版式 | 本人、大模型执行者 | **已验证：calibrate-ui-s01 14/15 pass（W05 冲突如实记 fail）+ 门禁复核** |
| CR-75 | **UI-W05 裁决登记（用户裁决 D-41）**：判据「尺寸 16px 占比 100%」保留不降级；现存 14/15px 图标不动、迁移 16px 列入待办（后续 CR）；W05 停问状态关闭、维持未勾（28/73 不变）；`calibrate-ui-s01.mjs` W05 记录补 D-41 注记，verdict 保持 fail 如实反映现状 | 改 `scripts/calibrate-ui-s01.mjs`（W05 注记）、`docs/UI设计规范.md`（v1.12→v1.13）、`docs/PRD.md`（v1.61→v1.62 + D-41）；**不改 src/ 图标** | +0.1 人日 | 0 | **不越界**：只登记裁决与注记，判据 / 阈值 / 打勾 / 代码均不动；迁移执行留待用户后续指令 | 本人、大模型执行者 | **已验证：calibrate-ui-s01 复跑 W05 fail（含 D-41 注记）+ 门禁复核** |
| CR-76 | **UI-W05 图标迁移 16px（D-41 执行闭环）**：用户「开始执行，按 1→4 顺序推进」——① 裁决豁免口径（28px 空态插画 / 10px 实心标记，判据本体 16px 100% 不变）；② `calibrate-ui-s01.mjs` 收紧判定（旧容忍 14/20px 移除，豁免按 classList/viewBox/fill 语义匹配）；③ 迁移 10 处 14/15px 线性图标→16px（AboutModal 14px 属并行会话在途文件未纳入，其不在 W05 探测容器内且未提交入库）；④ 真实窗口校准 15/15 pass、W05 勾 ☑、基线重取、verify-cr76 | 改 `scripts/calibrate-ui-s01.mjs`、`src/components/{Sidebar,PreferencesModal,FindReplaceBar,StatusBar,FileTreeNode}.vue`、`docs/UI设计规范.md`（v1.13→v1.14）、`docs/PRD.md`（v1.62→v1.63 + D-41 闭环）、契约/CLAUDE（v1.24→v1.25）；新增 `scripts/verify-cr76.mjs` | +0.2 人日 | 0 | **不越界**：判据与阈值不动，只执行迁移与豁免语义化；并行会话在途文件未动 | 本人、大模型执行者 | **已验证：calibrate-ui-s01 15/15 pass（W05 转 PASS）+ verify-cr76 + 回归 cr57~cr71** |
| CR-86 | **右键菜单度量 / 恢复默认 / 加载门控（用户「G-08 判据放宽到 59/74 再提交」→ 拒绝放宽后裁决「先做机器 7 条」→ 收口为 3 条可判项）**：W08 两类右键菜单统一 token 宽度/行高、加快捷键文本（`--fg-muted` 右对齐）；K10 偏好弹窗页脚唯一「恢复默认」入口（emit `restore-defaults` 让 App 重置 zoom，弹窗内重置其余偏好键）；F09 新增 `LoadingLine.vue`（200ms 门控、一行文字 + ≤1 spinner、无进度条）；**拒绝把 G-08 判据放宽到 59/74**——分母恒为 73、通过线恒为 73，不伪造证据、不代签人工项 | 改 `src/styles.css`、`src/App.vue`、`src/components/{PreferencesModal,FileTreePanel}.vue`，新增 `src/components/LoadingLine.vue`、`scripts/verify-cr86.mjs` + 证据 JSON/2 张截图；PRD/UI规范/契约/CLAUDE 升版 | +0.5 人日（估算） | 0（零依赖） | 中——L06/F02/F08 需新建功能/全量截图矩阵、K05 插件注入无被测对象，均留独立 CR 不凑数；历史回归 cr64/cr69/cr71 的 RecoveryPanel 失败为并行 CR-77 遗留断言冲突，非本批引入 | 本人、大模型执行者 | **评估通过，纳入当期**：不改判据 / 阈值 / 分母；真实窗口 3 pass / 0 fail，打勾 59→62/73；G-08 仍 BLOCK，G-13 仍 FAIL |
| CR-85 | **UI-S08 窄窗自动折叠侧栏（用户「你继续完善功能 / 你继续」）**：挑 19 个 UI 未勾项中最明确的真功能缺口——`useSidebar` 增 `NARROW_BREAKPOINT=1200` + `windowWidth` resize 监听，派生 `isNarrow` / `effectiveVisible`；Sidebar 渲染跟随 `effectiveVisible`，折叠态去 1px 边框；App 菜单勾选跟随有效可见性；**全程不写 localStorage**，保留用户显式开合意图、拉宽自动恢复 | 改 `src/composables/useSidebar.ts`、`src/components/Sidebar.vue`、`src/App.vue`；新增 `scripts/verify-cr85.mjs`、`docs/benchmarks/ui-contrast/ui-cr85-verification.json` + 三档截图；PRD/UI规范/契约/CLAUDE 升版 | +0.5 人日（估算） | 0（零依赖） | 低——纯前端派生状态，不改 grid/token/判据；窄窗菜单勾选与真实可见性同步，无死菜单 | 本人、大模型执行者 | **评估通过，纳入当期**：不改判据 / 阈值 / token / F·M 编号；打勾 58→59/73；G-08 仍 BLOCK，G-13 仍 FAIL |
| CR-82 | **恢复面板回到方案 B 原型布局（用户「发现未保存的编辑内容页面帮我重新设计一下，符合原型的样式和布局」）**：按 `docs/design/modal-restyle-proposal.html` 方案 B 重排 `RecoveryPanel`——图标头部 + 浅底信息卡（`--bg-chrome` 底 + `--divider-soft` 描边）+ 卡右竖排「恢复草稿（primary 实心）/ 丢弃（danger 透明底 + 警示红描边，32px）」+ 页脚「用磁盘版本 / 稍后决定」两个 quiet；标题字重 700，动作与页脚横向 padding 提到 `--sp-modal-gap`；多草稿时「用磁盘版本」逐卡落在元信息下方（细下划线标明可点），单草稿仍在页脚（沿用 CR-71 逐卡正确性，避免页脚动作落到首卡） | 改 `src/components/RecoveryPanel.vue`、`docs/UI设计规范.md`（v1.17→v1.18，3.1 标题/条目区/动作按钮/页脚四条）、`docs/PRD.md`（v1.67→v1.69）；新增 `scripts/verify-recovery-prototype.mjs`、`docs/benchmarks/ui-contrast/ui-recovery-prototype{,-dark,-multi}-2x.png` 与 `ui-recovery-prototype{.json,-verification.json}`；按 7.3 以 `--init-baseline --cr=CR-82` 重取基线 | +0.3 人日 | 0 | **不越界**：只改视觉层与 3.1 布局口径；四个 `data-recovery` 钩子、四个 emit、单/多草稿行为语义不变；不改 61 条判据、阈值、token 数值与打勾状态 | 本人、大模型执行者 | **已验证：真实 Tauri 窗口 `verify-recovery-prototype` 42/42 PASS（光学居中 δX=0 / δY=0.008px、浅深双主题 2x 截图、多草稿逐卡「用磁盘版本」实测）** |
| CR-80 | **浮动工具栏 + 编辑区作用域主题注入（用户「先挑浮动工具栏和主题注入这两条做」）**：① W02/W03——新增 `SelectionToolbar.vue`，仅选区出现、选区上方 8px、32px 单行 / 16px 线性图标 / `--bg-chrome`+1px border+`--shadow-float`、opacity 100ms 入场，6 个按钮逐项复用 `fmt-*` 命令；偏好外观加开关（UQ-06 默认关闭，人工未签）；② C06/C07——新增 `useEditorCss.ts`，用户 CSS 经 CSSOM 解析逐条重绑 `.editor-content` + `!important`，平台预设 GitHub/Gitee 自研轻量 CSS 仅作用编辑区，切换即时生效；③ 真实窗口 4 pass + 1 partial（W03 人工未签；W02/F04/C06/C07 pass），打勾 55→58/73（W03 默认态人工未签维持 ☐） | 新增 `src/components/SelectionToolbar.vue`、`src/composables/useEditorCss.ts`、`scripts/verify-cr80.mjs`、`docs/benchmarks/ui-contrast/ui-cr80-{verification.json,toolbar-on.png,toolbar-off.png,user-css.png}`；改 `src/App.vue`、`src/components/PreferencesModal.vue`、`src/components/MilkdownInner.vue`、`src/styles/tokens.css`、`docs/UI设计规范.md`（v1.16→v1.17 + 1.1 token）、`docs/PRD.md`（v1.66→v1.67 + D-44）、契约/CLAUDE（v1.28→v1.29） | +0.5 人日 | 0 | **不越界**：判据/阈值/功能集合不动；UQ-06 默认态按 C-18 由人类签署，机器只判可判部分；平台预设自研不分发官方资产（AP-15） | 本人、大模型执行者 | **已验证：verify-cr80 5/5 pass + 截图 + 回归；G-08 仍 BLOCK（58/73）** | \
| CR-79 | **五项口径裁决 D-43（用户「按 5.2 调整目标回写」）**：S01 核实探针误报（G-06 PASS）改沿用门禁判定；H02/S04/T10 按 5.2「调整目标」回写规范至 0.9.98 已校准 token（字重 700、h5/h6 同 1em、段距 0.8em），补 5.2 校准表 3 行；**不改代码**；打勾 51→55/73，S08 功能缺口维持 FAIL | 改 `docs/UI设计规范.md`（v1.15→v1.16）、`scripts/calibrate-ui-s02.mjs`（断言对齐校准 token）、`docs/PRD.md`（v1.65→v1.66 + D-43）；契约/CLAUDE v1.28 | +0.15 人日 | 0 | **不越界**：只按 5.2 校准机制回写目标值，判据与 token 一致；S08 功能缺口不伪造 | 本人、大模型执行者 | **已验证：calibrate-ui-s02 26/27 pass + verify-cr78 + 回归** |\n| CR-78 | **S0-1 UI 校准第二批（用户「机器能做的全做」）**：`calibrate-ui-s02.mjs` 真实窗口采集——27 条可判定中 22 pass 打勾（打勾 29→51/73），5 fail 如实保留（S01/H02/S04/T10/S08），17 条功能未实现/系统级判据按 C-18/C-20 留白不伪造；证据 `ui-s01-batch2.json` 十字段 | 新增 `scripts/calibrate-ui-s02.mjs`、`docs/benchmarks/ui-contrast/ui-s01-batch2.json`；改 `docs/UI设计规范.md`（v1.14→v1.15，22 行打勾）、`docs/PRD.md`（v1.64→v1.65） | +0.4 人日 | 0 | **不越界**：判据/阈值/代码不动，只实测与打勾；fail 与不可判条目一律不伪造 | 本人、大模型执行者 | **已验证：calibrate-ui-s02 22/27 pass（5 fail 如实）+ 门禁复核** |
| CR-77 | **三个死菜单补齐 + 多窗口事件定向投递（用户 2026-11-26「所有的菜单必须是默认中文，可以增加英文，中文必须做好」+「把没有做完的功能都完成」）**：① 关于——系统预定义 about 在 Windows 上 metadata 为空时点击无反应、填 metadata 又是 muda 写死的英文弹框（About {name} / Version:），改 `MenuItem::with_id` + 自研全中文 `AboutModal.vue`（getVersion、Esc / × / 按钮三路关闭）；② 新建窗口——`open_new_window` 命令 + `WebviewWindowBuilder`（1200×800、最小 800×600、逐个错开 24px），`file-new-window` 由静默忽略改为实接线；③ 使用文档——F1 打开 `help-N` 窗口载入内置离线 `HELP_DOC`（未保存文档，用户可另存为）；④ 应用级菜单事件由广播改 `emit_to_focused`（聚焦窗口定向投递、无聚焦时广播兜底），避免多窗口同时执行；⑤ 菜单中文主体已在既有提交，本批用 Win32 `GetMenuStringW` 原生取证；关于弹窗入库前 14px→16px 图标对齐 UI-W05 | 改 `src-tauri/src/lib.rs`、`src/App.vue`；新增 `src/components/AboutModal.vue`、`src/content/helpDoc.ts`、`scripts/verify-cr77.mjs`、`scripts/verify-cr77-windows.ps1`、`docs/benchmarks/ui-contrast/menu-zh-native.txt`、`docs/evidence/cr77-menus-and-windows.md` | +0.5 人日（估算：三菜单接线 + 多窗口 + 中文取证 + 真实窗口验证） | 0 | **不越界**：不改菜单结构与 id、不删功能按钮、不改 F/M/T 编号与 UI 判据；子窗口不参与草稿恢复（草稿归属原窗口，误恢复会覆盖）；CR-74 编号已被 S0-1 校准占用，本批登记为 CR-77 | 本人、大模型执行者 | **已验证：vue-tsc 0 错、cargo check EXIT=0、verify-cr77 静态 + 真实窗口三菜单实测；门禁 doc/ui 通过，G-13/G-08/G-12 状态不变** |
| CR-73 | **表述合规修复（G-02/G-04 恢复 PASS）**：G-04 判禁用词命中 5 处——四份基线文档的设计语言旧称（共 5 处，词表内词，此处不引原词）出现在含门禁触发表词的行；G-02 判四文件 hash 前进（CR-67～CR-70 授权改动后基线未重取）。按契约 7.3 六步：统一改写为「卡片风 / 轻量卡片」，纯措辞修订、不改需求 / 阈值 / 打勾 / 判据；以 `--init-baseline --cr=CR-73` 重取基线并在 `baseline-history.jsonl` 留审计 | 改 `docs/PRD.md`（v1.59→v1.60）、`docs/UI设计规范.md`（v1.10→v1.11）、`docs/大模型开发契约.md`（v1.21→v1.22）、`CLAUDE.md`（v1.21→v1.22）；同步 `scripts/verify-cr67.mjs` 设计语言名称断言（CR-53 惯例） | +0.1 人日 | 0 | **不越界**：词表定义行（UI 规范 0.3 / 契约 C-08）原样保留，未扩白名单、未改任何门禁判定 | 本人、大模型执行者 | **已验证：`pnpm gates --stage=release` G-02/G-04 PASS + 旧 verify 脚本回归** |
| CR-69 | **弹窗按钮唯一视觉重点分级（用户 2026-11-25「弹窗的按钮过多，没有重点，用户无法知道用哪一个」）**：① 恢复面板——`RecoveryPanel` 条目卡上删除 `is-danger` 描边按钮，「丢弃」改元信息行内 `.recovery-discard` 红色文字链接（`border:none`、透明底、hover 下划线），卡上视觉重点只剩 primary「恢复草稿」；② 冲突弹窗——`ConflictDialog`「另存为新文件」加 `is-recommended`（`--fg-selected` 描边 + `--bg-selected` 底）+ `.conflict-badge`「推荐」徽标（`--accent` 底 + `--fg-on-accent` 字），「保留本地并覆盖磁盘」删除红描边仅保留红色标签文字，描述句改为「推荐另存为新文件——本地和磁盘内容都不会丢失」；③ 同步 verify-cr64（is-danger 断言 → 弱化链接断言）与 verify-cr67（四级 32px 断言 → 主/页脚 32px + 丢弃链接自适应）。 | 改 `src/components/RecoveryPanel.vue`、`src/components/ConflictDialog.vue`、`docs/UI设计规范.md`（v1.9）；新增 `scripts/verify-cr69.mjs`；证据 `docs/benchmarks/ui-contrast/ui-cr69-{recovery,conflict}-2x.png` | +0.3 人日（分级重做 + 真实窗口复验 + 登记） | 0 | **不越界**：四个 data-recovery 与四个 data-conflict 钩子、全部 emit、S-04/S-06 演练路径不变；不删任何功能按钮（丢弃/用磁盘版本仍在，只是降级）；不改 G-05/G-12/G-13 判据与阈值、不动四级按钮语义定义（层级定义见 UI 规范 3.1，本批是运用方式修订） | 本人（指派弹窗按钮分级）、大模型执行者 | **已验证：verify-cr69 真实窗口（主按钮唯一/丢弃链接/推荐描边+徽标/破坏项无红描边实测 + 2x 截图）** |
| CR-68 | **状态栏插件贡献与文档信息分离（用户 2026-11-25「你继续审查软件的功能和UI界面BUG」走查发现）**：① 全面走查——`scripts/audit-ui-walk.mjs` 真实桌面窗口 CDP 遍历 16 区域（空态/文件树/文档打开/状态栏/格式化/撤销重做/查找替换/大纲/源码/打字机/专注/缩放/快速打开/偏好五页/深色主题/新建），16 张 2x 截图 + console/异常零报错；② 唯一真 BUG——StatusBar `statusText` 优先级 notice > pluginNote > 文档信息，样例插件常驻激活导致文件名/（未保存）/缩放百分比/「无标题」被永久顶掉、字数在 note 与 metrics 重复两份；③ 修复——插件贡献改独立 `.status-plugin` 字段（`v-if="pluginNote && !notice"` 受一次性提示抑制），note 只承载 notice + 文档信息，删重复字数；④ 排除两个假 BUG——状态栏 opacity:0 为自动隐藏设计（用户确认）、弹窗遮罩与查找栏层级经 PNG 像素实测（150≈255×0.6）确认正常。 | 改 `src/components/StatusBar.vue`；新增 `scripts/audit-ui-walk.mjs`、`scripts/verify-cr68.mjs`；同步 `scripts/verify-cr66.mjs` 旧断言（优先级链 → 独立字段口径）；证据 `docs/benchmarks/audit/{cr68-verification.json, cr68-statusbar.png, audit-findings.json}` | +0.5 人日（走查 + 修复 + 复验 + 登记） | 0 | **不越界**：只动 StatusBar 展示层，插件贡献点协议（F-25）、data-*、emit、门禁判据全部未动；UI-L04 五字段顺序未动（插件字段为 CR-66 已有信息的渲染位置变化）；不改 G-05/G-12/G-13 判据与阈值 | 本人（指派走查）、大模型执行者 | **已验证：verify-cr68 12/12（静态 5 + 真实窗口 7），note=文件名/缩放 120%/无标题/插件独立字段实测** |
| CR-67 | **模态「卡片风」重做（用户 2026-11-25「重新优化一下弹窗的设计和布局……不好用，难看。整体的UI设计不够漂亮」；三方案设计稿交人类选定方案 B）**：① 遮罩聚焦——`--bg-mask` 浅色 0.25→0.4、深色新增 0.55 覆盖；② 卡片——`--radius-modal` 14px 圆角 + `--shadow-modal` 深阴影（浅深两套）+ `--divider-soft` 描边；③ 图标头部——`--ui-modal-icon` 40px 容器 + `--icon-modal` 20px 线性图标（恢复=信息蓝、冲突=警示红）；④ 条目信息卡——`--bg-chrome` 底 + `--radius-panel` 圆角 + `--sp-modal-item-pad` 内边距，名称可截断、元信息弱一档；⑤ 动作按钮——`--ui-modal-btn-h` 32px + `--radius-modal-btn` 8px，primary+danger 竖排贴条目卡右缘、secondary+quiet 收页脚；⑥ 偏好设置弹窗（760px）与 QuickOpen 同语言重做（样式层，data-pref / 文案不动）；⑦ GitDiffPopup 圆角对齐。UI 规范升 v1.8（3.1 八部件按方案 B 升级 + 第 1 章登记 7 个新 token）。 | 改 `src/styles/tokens.css`、`src/components/RecoveryPanel.vue`、`src/components/ConflictDialog.vue`、`src/components/PreferencesModal.vue`、`src/components/GitDiffPopup.vue`、`src/styles.css`（QuickOpen）、`docs/UI设计规范.md`（v1.8）；新增 `docs/design/modal-restyle-proposal.html`（三方案设计稿）、`scripts/verify-cr67.mjs`；证据 `docs/benchmarks/ui-contrast/ui-cr67-{runtime,verification}.json` + 4 张 2x 截图（恢复浅 / 深、冲突、偏好设置）；同步 `scripts/verify-cr64.mjs` 按钮高度断言（--ui-control-h → --ui-modal-btn-h，保留判别力） | +1 人日（估算：设计稿 + 全弹窗重做 + 真实窗口复验 + 登记同步） | 0 | **不越界、不放宽门禁**：只动视觉层与 3.1 布局约定，data-* 钩子、业务 emit、四级按钮层级语义（primary/secondary/danger/quiet）、宽度档位全部保留；不新增设置项、不创建空面板（UI-F10）；不改 G-05/G-12/G-13 判据与阈值、不改 S/ST/FD/M 编号与 [目标] | 本人（选定方案 B 与范围）、大模型执行者 | **已验证：verify-cr67 真实窗口断言、几何居中 δX=0 / δY=0.008px、浅深双主题截图** |
| CR-66 | **F-25 插件运行时内核（用户 2026-11-25「你继续功能开发吧」；L1 已全部关闭，按 PRD Must 优先级选 L2 地基）**：① 新增 `src/core/plugins/`：protocol（Manifest 校验 + 权限枚举 + 消息协议 + 命令 id 前缀）、sandbox.worker（无 DOM/Tauri 直访的受限消息 API + 4 个内置样例插件）、runtime（Worker 生命周期 + 默认零权限网关 + watchdog 隔离 + 贡献点收集 + 环形日志 + M-8 台账登记）。② 装配：`usePlugins.ts` 单例 + dev-only CDP 受控入口；App 接命令前缀分发、状态栏文本、`start()/stop()`；StatusBar 加 `pluginNote` prop（notice 优先、插件文本兜底）；偏好面板加「插件」页做开关与逐项授权。③ 真实窗口 CDP 三路径全过：正常（状态栏文本 + 命令注册 + 执行回执）、权限拒绝（越权被网关拒、零写入副作用）、崩溃隔离（死循环插件被隔离、Worker 回落、编辑区输入 188→197）；观察器背书其他插件未误隔离。④ Worker 单独 chunk（2.91kB）不进首屏包，符合 M-6/M-10。 | 改 `src/App.vue`、`src/components/StatusBar.vue`、`src/components/PreferencesModal.vue`；新增 `src/core/plugins/{protocol,sandbox.worker,runtime}.ts`、`src/composables/usePlugins.ts`、`scripts/drill-f25.mjs`；证据 `docs/benchmarks/stability/F-25.raw.json`、`docs/benchmarks/plugins/f25-statusbar.png`、`docs/evidence/cr66-plugin-runtime.md`；同步 `scripts/verify-cr56.mjs` 旧断言（偏好分类 4→5 页、保留原四页文案、End 末页改插件页，保留判别力）；重取 `docs/.gate-baseline.json` | +1.5 人日（估算：内核 + 装配 + 三路径演练） | 0 | **不越界、不放宽门禁**：只做 F-25 运行时内核与 4 个内置样例，不加载任何远程/未签名代码（F-27 才做市场）、不实现 F-26 官方插件集、不碰 AI；插件不直访 DOM/文件、不直接写盘（即便获 filesystem.write 也不伪造写入成功）。未改 G-05/G-12/G-13 判据与阈值、未改 S/ST/FD/M 编号与 [目标]。F-25 manifest/沙箱/权限/生命周期/可观测五要件 + 状态栏/命令两类贡献点已验；F-26/P-01~P-06、F-27 仍未开始，不宣称 L2 整体达成。S-05 的「插件死循环」现有被测对象，但 AI/索引仍无被测对象，S-05 仍无 pass 证据。 | 本人（指派「继续功能开发」）、大模型执行者 | **已验证：drill-f25 三路径全 PASS（真实桌面窗口）；构建 Worker 独立 chunk；vue-tsc 通过** |
| CR-65 | **R3 按人类对话授权采纳推荐方案 A（用户 2026-11-25「你都选择默认的，或者是推荐的，我都搞不清楚你要做什么」）**：停问与留痕——C-20 要求停问+留痕、不强制纸质签字，CR-63 已产出 A/B/C 决策卡完成停问，方案 A 在 `S0-05` 与方案 8.1 双处标「默认降级 / 推荐」，故人类对话授权等价于对推荐项的裁决，如实留痕（来源=对话、非手写、未代签）。按方案 A：V1.0 不含虚拟滚动、M-1 延至阶段 2（编号与需求不删，仅阶段归属调整），R3 在 V1.0 不成立、`S-07` 记 N/A 且不产出 pass 证据、不实现 M-1；同步 `docs/.gate-state.json` 的 R3 blocker 描述（不动 `approved`/`exit`）。新增 **D-37** 定性「C-20 停问留痕与对话授权边界」。 | 改 `docs/PRD.md`（v1.53→v1.54、CR-65、D-37、0.4、11 章 R3 状态、12 章阶段表与验收表）、`docs/稳定性与内存优化方案.md`（v1.6→v1.7、S-07 记 N/A、8.1 标注已采纳 A、M-1 阶段 2、变更记录）、`docs/大模型开发契约.md`（v1.15→v1.16）、`CLAUDE.md`、`docs/.gate-state.json`（R3 blocker 描述）；新增 `docs/evidence/cr65-r3-signoff.md`、`scripts/verify-cr65.mjs`；同步 `scripts/verify-cr64.mjs` / `scripts/verify-cr63.mjs` 两处旧断言（决策卡待签 → 授权留痕、签字栏留空未伪造，保留判别力，同 CR-53 惯例）；重取 `docs/.gate-baseline.json` | +0.5 人日（估算：授权留痕 + 文档同步 + 验证） | 0 | **不放宽门禁**：不改 G-13～G-15 判据、不改 `.gate-state.json` 的 `approved`/`exit`、不手写 `verdict=pass`、不为 S-07 造 pass 证据；G-13 仍 FAIL 缺 S-02/S-05/S-07、G-05 仍 BLOCK（stage0 人类审批未放行）、G-12 仍 BLOCK；不删 M-1 编号与需求、不改任何 ST/FD/S 编号与 `[目标]` 数值；S-02 断电仍待人类真机执行签字（大模型不代断/不代签） | 本人（对话授权）、大模型执行者 | **待验证后回填** |
| CR-64 | **模态对话框统一布局规范 + 恢复 / 冲突面板重做**（用户指派「这个风险未保存的页面设计不好看，要规范一点吧，制定统一的样式布局规范」）：① **规范层先行**——`docs/UI设计规范.md` 新增 3.1（结构 / 宽度档位 / 间距 / 四级按钮层级 / 光学居中），按 8.2 规则 2 先补第 1 章再改 `tokens.css`，新增 6 个 token（`--ui-modal-w-compact/default`、`--fs-dialog-title`、`--sp-modal-pad`、`--sp-modal-gap`、`--fg-on-accent` 浅深两套）；② **实现层**——`RecoveryPanel.vue` / `ConflictDialog.vue` 按规范重排，卡片 padding 10px→24px、标题 13px→16px、按钮统一 28px 四级层级（primary 实心底 / secondary 描边 / danger 透明底警示描边 / quiet 文字按钮），DOM 与 `data-*` 钩子、事件行为不变；③ **真实窗口验证**——CDP 9222 采几何 δX=0 / δY=0.008px（≤0.5px 过线），2 倍放大浅 / 深双主题截图目测无偏移，四级按钮计算样式与 token 一致；④ 新增 D-36 定「规范层先行、只改视觉不改业务、不打勾不伪造」。 | 改 `docs/PRD.md`（v1.52→v1.53、CR-64、D-36、0.4）、`docs/UI设计规范.md`（v1.6→v1.7、1.1/1.2/1.3 + 3.1）、`docs/大模型开发契约.md`（v1.14→v1.15）、`CLAUDE.md`（版本同步）、`src/styles/tokens.css`、两个面板组件；新增 `scripts/verify-modal-layout.mjs`、`scripts/verify-cr64.mjs`、`docs/benchmarks/ui-contrast/ui-cr64-{modal-layout.json,recovery-2x.png,recovery-dark-2x.png}`；同步 `scripts/verify-cr63.mjs` 的契约版本断言（保留 v1.14 历史登记、允许前进到 v1.15，同 CR-53 / CR-62 惯例）；重取 `docs/.gate-baseline.json` | +0.5 人日（估算：规范 + 两组件 + 双主题取证） | 0 | **不改判据 / 阈值 / `[目标]` 数值**：6 个新 token 全标 `[目标]`，480/560/16/24/16px 均属合法刻度；G-06 / G-08 / G-10 不因本批打勾，UI 61 条打勾数不变，G-12 仍 BLOCK；未借改样式夹带业务行为变更（`data-*` 钩子与 emit 不变），未改 S-02/S-05/S-07 状态 | 用户指派、大模型执行者 | **待验证后回填** |
| CR-63 | **G-13 剩余三项按裁决分路收口（用户指派「剩余 3 项全部完成」，并经 AskUserQuestion 裁决「S-02 备齐脚本等你签字 / S-07 你先签 R3 我再做 / S-05 测可测部分+缺口记档」）**：不伪造任何通过证据，**不宣称 G-13 变绿**。① **S-05 可测部分真实采集**：新增 `scripts/drill-s05.mjs`，真实桌面窗口 CDP 注入 `PerformanceObserver('longtask')`；**先做正向对照**（`setTimeout` 制造 180 ms 独立任务阻塞，观察器捕获 1 条 >100 ms 条目，证明非空转——吸取 CR-59「空集通过」教训），再实测基线输入 40 字与图床上传器故障两场景，均 **0 个 >100 ms 长任务且输入被接受**；图床故障用 `upload_image` custom + 不存在命令真实走 Rust 代码路径（返回「无法启动上传器：program not found」）；插件死循环/AI 超时/索引损坏三类无被测对象如实写入 `uncovered`，**不生成 verdict=pass 的 S-05.json**。② **S-02 断电演练包**：操作指引（关闭磁盘写缓存 + 物理断电 + ≥8 轮 W1～W6）+ 空白签字页 + 证据骨架 + `gen-s02-evidence.mjs`（未签拒绝生成、producer 固定 human、无 --force 旁路、实测参数不允许默认值）；实测未签时 exit=3 且 S-02.json 未生成。③ **S-07 R3 签字决策卡**：`docs/evidence/R3-signoff-card.md` 把方案 A/B/C 对 S-07/M-1/G-05 的后果讲清，待人类勾选签字；未签前不实现 M-1、不记 pass。④ 新增 **D-35** 定三项分路口径。 | 改 `docs/PRD.md`（v1.51→v1.52、CR-63、D-35、0.4）、`docs/稳定性与内存优化方案.md`（v1.5→v1.6、5.4 三项状态）、`docs/大模型开发契约.md`（v1.13→v1.14 版本同步）、`CLAUDE.md`（版本同步）；新增 `scripts/drill-s05.mjs`、`scripts/gen-s02-evidence.mjs`、`scripts/verify-cr63.mjs`、`docs/benchmarks/stability/S-05.raw.json`、`docs/evidence/stability/S-02-drill-instructions.md`、`S-02-signoff.md`、`S-02.evidence-skeleton.json`、`docs/evidence/R3-signoff-card.md`、`docs/evidence/cr63-three-items.md`；同步 `scripts/verify-cr62.mjs` 的版本锚定断言（文首 v1.51 → 文中 v1.51 登记，允许版本前进，同 CR-53 同步旧断言惯例）；重取 `docs/.gate-baseline.json` | +0.5 人日（估算：长任务采样 + 三份签字材料 + 校验脚本） | 0 | **不虚报**：S-02/S-07 待人类签字，S-05 只覆盖四类注入源之一（图床的上传器不可达子集），G-13 仍 FAIL 缺 S-02/S-05/S-07，不因本批改动宣称通过；**未改任何 S 判据、ST/FD/M 编号、G 阈值、`[目标]` 数值**；longtask 观察器经正向对照背书，避免「0 即通过」的空集误判（C-18/C-19）；未擅自实现插件/AI/虚拟滚动（C-22） | 本人（指派「剩余 3 项全部完成」）、大模型执行者 | **待验证后回填** |
| CR-62 | **S-06 实现（用户指派「继续完善」，接续 CR-60 裁决 / CR-61 spike）：渲染进程崩溃守卫 + 草稿区 + 恢复面板。① 检测改走原生 `ProcessFailed`（`with_webview` 取 `ICoreWebView2Controller` 注册事件，零误报、即时触发），**不采用 CR-61 的心跳+watchdog**（CR-61 只是测时延的 spike）；只认 `RENDER_PROCESS_EXITED` / `FRAME_RENDER_PROCESS_EXITED` 两类致命 kind，卡顿类只记日志不重载，重载经独立线程延后 50 ms 避开 COM 回调重入。② 草稿落 `<appData>/drafts/<docId>.draft`，存全文+元数据（docId/path/字数/磁盘 mtime/哈希/savedAt），**复用 4.2 原子状态机唯一写盘出口**；docId 只收 16 位十六进制挡路径穿越；7 天 TTL 连带 `.bak`/`.tmp` 清理。③ 写入沿用方案 4.4 的 30 s 或 500 字增量取先到，**不新增数值**；切文档/失焦/退出三类补写点；只对有路径且 dirty 的文档写，无路径新文档不写（无 docId、无磁盘参照，恢复语义不成立，本条为限制登记）。④ 偏好面板「崩溃恢复草稿」开关默认开启（D-34 用户已选），关闭后 S-06 判 N/A 不判 fail。⑤ 恢复面板四候选（恢复草稿/用磁盘版本/丢弃草稿/稍后决定），**只放回编辑器不自动写盘**（5.1 第 6 步）；恢复后撤销栈重置为初始态（与 UQ-07 一致）。**实测（真实桌面窗口 CDP 9222，隔离 appData，10 轮）**：ST-05 检测→可输入中位 868 ms / 最大 916 ms（≤3 s 达标），10/10 草稿落盘、10/10 真实按键、10/10 600 字标记完整恢复、残留 0；检测→重载 53–72 ms（即时非轮询）。**口径差如实登记**：用户实际感知中断（杀进程→可打字）中位约 3.84 s 超 3 s，其中杀→检测含 taskkill 子进程启动 + 事件回调开销 2.9–3.0 s 非应用逻辑耗时——与 CR-61 spike 同口径差，**未改 ST-05 目标值、未改判据、未放宽口径**。**dev 构建实测，release 未复测**，不冒充发布结论；G-13 仍 FAIL（缺 S-02/S-05/S-07）。证据 `docs/evidence/cr62-s06-implementation.md`、`docs/evidence/stability/S-06.json`（producer=ci / produced_at 实取）** |
| CR-60 | **S-06 裁决：纠正「与 UQ-07 冲突」误记 + 补齐草稿区口径（用户指派「S-06 先裁决，你帮我定一个方案」，并选定「草稿默认开启 / 未处理保留 7 天」）**：① **冲突认定不成立**——UQ-07 原文（19.5 第 5 条：重新打开已关闭标签后的撤销栈策略，实测前「不恢复 + 一次性提示」）与 F-02 补录均未出现「不存草稿」，CR-23/CR-58 把它引申为「不存未保存内容」属记录错误；UQ-07 管正常关闭的撤销历史，S-06 管 FD-02 渲染进程崩溃的未保存内容，**作用域与对象均不同**；② **新增 D-34** 定草稿 6 条——默认开启（偏好面板「崩溃恢复草稿」可关，关后 S-06 判 **N/A** 而非 fail）、写入时机**沿用 4.4 既有「30 s 或 500 字增量取先到」不新增数值**（SQ-03 就此关闭）+ 切文档/失焦/退出三类补写点、存**全文 + 元数据**（docId/mtime/字数/原文件哈希）不存差异、落 `<appData>/drafts/` 且**复用 4.2 原子状态机**（唯一写盘出口）、未处理草稿 **7 天**清理并记 `recovery.log`、恢复经 5.1 第 6/7 步四候选面板且**确认前不写盘、恢复后撤销栈重置为初始态**；③ 方案 5.1 补「草稿区写入口径」段、4.4 草稿行与 5.1 第 5 步同步、5.4 S-06 行标注「开关关闭判 N/A」；④ **修 E-15 证据列笔误**（原引 `S-06.json`，S-06 定义是 WebView 崩溃，更新状态机应为 `update-*.json` 待补）；⑤ **ST-05 ≤3 s 不预设达标**——实测 wry 0.57.2 / tauri 2.12.5 源码均未封装 WebView2 `ProcessFailed`，崩溃检测无平台事件，须先 spike A「runtime 崩溃后自动重载」与 B「JS 500 ms 心跳 + Rust watchdog 2 s 超时重建」两条路径的真实恢复时延，再按 SQ-02 决定是否走 CR 校准目标值 | 改 `docs/PRD.md`（v1.48→v1.49、D-34、19.5 UQ-07、F-02 补录）、`docs/稳定性与内存优化方案.md`（v1.2→v1.3、4.4、5.1、5.4、E-15、SQ-02/SQ-03）；新增 `scripts/verify-cr60.mjs` | +0.25 人日（估算：裁决 + 文档登记 + 校验脚本，不含实现） | 0 | **只裁决不实现**：S-06 仍无证据、G-13 仍 FAIL，不因「冲突解除」就记 pass；**不新增任何 `[目标]` 数值**（草稿触发沿用 SQ-03 原值，7 天 TTL 属此前未定义的补充项并已标注）；ST-05 是 `[目标]`，spike 前不承诺达标，不达标只能走 CR 调值、不得改判据；UQ-07 结论（不恢复撤销历史）未被推翻，只澄清作用域 | 本人（指派 S-06 裁决）、大模型执行者 | **已验证：verify-cr60 21/21 PASS（静态契约，无代码改动；含「未新增数值」「ST-05 目标未改」「S-06 仍无证据」反向断言）；D-34 已登记、UQ-07 与 F-02 作用域澄清已写入、方案 v1.3 六条口径齐备、E-15 笔误已修、SQ-03 关闭且 SQ-02 补 spike 前置、裁决记录 `docs/evidence/cr60-s06-ruling.md` 入库；G-13 仍 FAIL（缺 S-02/S-05/S-06/S-07）** |
| CR-54 | **G-09 Round-Trip 判定升级与差异归因（面向 release 门禁）**：原实现只比「归一化文本」，白名单规则一旦写宽就会掩盖真实变化，故升级为**双判据**——① 文本判据（W1～W12 白名单规则）；② **结构判据**：`parse(original)` 与 `parse(roundtrip)` 的渲染结构签名必须完全相同（块类型与嵌套、块文本、行内标记集合、链接 href、图片 src、列表 loose/tight 差异均可见），结构不等价一律记失败，即「格式风格可白名单，语义结构不可白名单」。新增白名单 W6～W12（块间空行增删、表格单元格补白与首尾管道、反斜杠转义可有可无、ATX 收尾 `#`、裸 URL 与 `<URL>`、引用式→内联链接、强调与链接嵌套顺序）**全部经结构判据背书**，逐条留痕于 `docs/evidence/cr54-roundtrip-attribution.md`；23 处历史差异逐条归因（17 条文本白名单 + 6 条结构等价，0 条内容增删/层级变化）。样本集 100 条不变。 | 改 `scripts/verify-roundtrip.mjs`、`docs/PRD.md`（v1.42→v1.43，F-08 补判定方法）、`tests/roundtrip/report.json`（schema v2 增 `structural_equal`/`structural_checked`）；新增 `docs/evidence/cr54-roundtrip-attribution.md` | +0.3 人日（估算：判定升级 + 逐条归因） | 0 | **判定口径变更必须留痕且只增严不放宽**：结构判据使白名单「不可单独放行」；W6～W12 每条均能举出渲染等价证据；不删样本、不降阈值、不改 F-08 验收标准（100+ 样本全通过） | 本人、大模型执行者 | **已验证：100/100（严格 56 + 白名单 38 + 结构等价 6），failures=0** |
| CR-53 | **重项与收口批（用户裁决「重项与收口都做」+「图床端到端复验」，面向 G-12）：① T-011 Pandoc 导入——本机检测有 Pandoc 才启用，格式白名单 docx/latex/tex/ltx/rst/org/wiki/dokuwiki/textile/opml/epub，Rust `pandoc_import` 以 `pandoc -f <fmt> -t markdown <path>` 独立 argv 执行（无 shell、20s 超时、UTF-8 输出上限），导入后作为新文档打开并提示另存为 .md，避免覆盖源文件；无 Pandoc 时菜单项禁用并显示安装指引；验证用 Rust 编译的 mock-pandoc 夹具真实往返。② T-015 自定义导出条目——偏好面板新增分组，条目含名称/命令/argv 参数/输出文件名/启用，支持增删与上下排序，存 `xinfeimd-custom-exports`；Rust 新增 `sync_custom_exports` 在运行时重建原生「自定义导出」子菜单，执行走 `run_custom_export` 无 shell 独立 argv + 命令白名单 + 20s 超时（`{file}`=当前 md，`{out}`=输出路径，输出固定在文档同目录）；默认无预置条目。③ 功能清单收口——69 条状态统一为门禁认的「已关闭（CR-53）」标记（保留已覆盖证据描述）、修 T-046/T-056 历史缺列、C-02 显式标注 T-044/T-049/T-056/T-059 的 1.14+ 新增项移出 L1 对标分母（T 编号保留、不计入 100% 覆盖分母）。④ 图床 T-071 端到端复验——重跑 `verify-cr52.mjs` 真实上传器往返并归档证据，不改功能。 | 改 `docs/PRD.md`（v1.41→v1.42）、`docs/Typora功能清单.md`、`src-tauri/src/lib.rs`、`src/App.vue`、`src/components/PreferencesModal.vue`、`src/composables/useDocument.ts`；新增 `src/composables/useImport.ts`、`src/composables/useCustomExports.ts`、`scripts/verify-cr53.mjs`、`scripts/fixtures/mock-pandoc.rs`、`scripts/fixtures/mock-export.mjs`、证据归档（含偏好面板 2 倍目检截图）；同步 cr43/cr49/cr52 的夹具基线重置与 cr50 滚动前置条件轮询（未放宽断言）；重取 `docs/.gate-baseline.json` | +1.0 人日（估算，2 重项 + 收口 + 复验） | 0 | **补齐 T-011/T-015 两项真缺口并统一 G-12 关闭标记，使清单 69/69 可判；C-02 标注有 PRD 第 10 章验收第 3 条与 D-15 依据，不静默删减；Pandoc 与自定义命令默认关闭/需显式配置，不放宽安全底线**。未改三层范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期 | 本人、大模型执行者 | **待验证后回填** |
| CR-52 | **图床批（T-071，G-12 前置，先易后难第三批）**：沿用 D-2/CR-04 裁决（纳入 V1.0，不设例外），落地 P-01 最小实现：默认关闭（off），显式选择 PicGo/PicList Core（PATH 中的 `picgo upload`）或自定义上传器（可执行文件 + argv 模板，`{file}` 指向本地图片）；图片先按 CR-43/51 本地落盘保底，上传成功插入 http(s) 远程 URL，失败回退本地引用并经状态栏提示、无空链接。Rust 新增 `upload_image`：provider 白名单、无 shell 独立 argv、控制字符/shell 元字符拒绝、canonicalize 防符号链接越界、20 秒超时 kill、仅提取 http(s) URL；右键插入与粘贴/拖入收归 `useImageUpload` 单一入口，偏好面板加三档与自定义命令配置。同步 cr43/cr49/cr51 因统一入口迁移的旧断言、cr42 因 CR-50 编辑区开关增至 3 的旧断言（合法增量） | 改 `src-tauri/src/lib.rs`、`src/App.vue`、`src/components/MilkdownInner.vue`、`src/components/PreferencesModal.vue`、`scripts/verify-cr43.mjs`、`scripts/verify-cr49.mjs`、`scripts/verify-cr51.mjs`、`scripts/verify-cr42.mjs`、`docs/Typora功能清单.md`；新增 `src/composables/useImageUpload.ts`、`scripts/verify-cr52.mjs`、`scripts/fixtures/mock-uploader.mjs`、`docs/benchmarks/ui-contrast/ui-cr52-verification.json`/`ui-cr52.png`；重取 `docs/.gate-baseline.json` | +0.5 人日（估算，后端命令 + 统一入口 + 偏好 + 验证夹具） | 0（上传器用户自备，图床服务费用由用户自担） | 新增「外部进程与网络出域」风险，由默认关闭、无 shell、命令白名单、20 秒超时与本地回退缓解；**未放宽任何阈值**，frontmatter/嵌入安全默认关闭口径不变 | 本人、终端用户 | **评估通过，纳入当期**：真实 Tauri 桌面窗口 CR-52 **23/23 PASS**（真实上传器夹具往返、失败回退本地、shell 元字符/越界/未知 provider 全拒绝），关键回归 cr51 30/30 / cr49 18/18 / cr48 10/10 / cr43 6/6 / cr37 7/7 / cr42 10/10 / cr50 11/11（一次偶发滚动竞态重跑通过），`pnpm build`/`cargo check` 通过；按契约 7.3 走 6 步并重取基线；**未改三层范围、F/M/T 编号、UI 数值、11 条验收与阶段排期** |

> 工期为单人兼职节奏下的**粗估**，不是交付承诺；不以时间倒逼质量，以阶段退出条件为准。CR-02/CR-03 使阶段 3 目标由 3～4 周上调为 4～6 周（估算），见第 9 章。CR-05 属文档与工程门禁基础设施，**不计入阶段 1 全量开发**，与 D-4 允许的零依赖批次同批处理。


### 0.2.1 上轮评审反馈决策表（逐条收敛，单轮 10 条）

| 编号 | 反馈 / 建议 | 决策 | 理由 | 修订落点 |
|---|---|---|---|---|
| RV-01 | 对标版本由 1.9.x 校准为 1.14.15 | 采纳 | 1.9.x 会漏掉 1.10～1.14 十余项已有功能，违反 2.1 | 0.3 D-1、第 3 章、9 章 |
| RV-02 | 图床冲突：提前纳入 V1.0 / 声明为覆盖例外 | 采纳前者，**拒绝**「声明例外」 | 用户本轮「100% 覆盖已有全部功能」为最高约束，例外与之冲突 | 0.3 D-2、F-17、F-26 P-01 |
| RV-03 | 主题口径＝机制覆盖，不复制官方资产 | 采纳 | 7.3 版权红线；资产复制不属于「功能」 | 0.3 D-3、F-15、7.3 |
| RV-04 | 阶段 0 闸门：硬闸门 / 允许部分并行 | **部分采纳**：保留硬闸门，仅允许零依赖批次并行 | 避免闸门架空，同时不浪费可并行产能 | 0.3 D-4、9 章、18 章 |
| RV-05 | 公式引擎：沿用 KaTeX 并接受差异 / 重评 MathJax | **部分采纳**：改为「KaTeX 默认 + 对照样本集 + 不达标切换 MathJax v4」，**拒绝**「接受差异口径」 | 100% 覆盖优先于实现偏好，差异口径会使 F-10 验收不过 | 0.3 D-5、F-10、R7 |
| RV-06 | 补录 10 组复刻缺口 + 并入 R7～R11 | 采纳：按落点卡归并，另设 F-24 汇总卡统一验收入口 | 清单第 3 章范围锁定要求「不允许默默砍掉」 | 4.10 F-24、第 11 章 |
| RV-07 | 新增「其他插件功能」 | 采纳：V1.0 最小完整集 + V1.1 演进 | CR-02 评估通过 | F-25～F-27、2.4、5.1 |
| RV-08 | 新增「AI 相关功能」 | 采纳：V1.0 基础集 + V1.1/V1.2 演进 + 六模块专项 | CR-03 评估通过 | F-28～F-31、4.12 |
| RV-09 | 拒绝「L1+L2+L3 全部一次性塞进 V1.0」 | 拒绝 | 直接兑现 R5/R16 高风险，质量红线与 100% 覆盖同时失守 | 12.1 方案 A、5.1 后续版本池 |
| RV-10 | 拒绝「内置云模型 + 产品侧密钥」 | 拒绝 | 触发 R12/R14 出域合规、密钥与供应商绑定风险 | 12.3 方案 A、F-29 BYOK |

### 0.3 待拍板项裁决（本版不留悬空决策，全部可追溯；推翻需走变更评估）

| 编号 | 决策点 | 裁决结论 | 裁决依据 | 落点 |
|---|---|---|---|---|
| D-1 | 对标版本基准 | **Typora 0.9.98 为唯一基线**（功能 + UI 双基线；CR-10 / D-19 由原 1.14.15 修订，1.14.15 为历史裁决，因付费软件不可安装而替换）；每次 Typora 升级复核一次版本差异并补入清单 | PRD 3 章「以最新版为准」；1.14.15 为付费软件不可安装，改用本机已装 0.9.98 实测（用户 2026-11-13 指令） | 0.1、3 章、9 章、CR-10 |
| D-2 | 图床上传与「100% 覆盖」冲突 | **纳入 V1.0，不设例外**。以官方插件 P-01 实现，兼容 PicGo/PicList 与自定义上传命令；默认关闭、默认本地落盘，上传失败自动回退本地引用 | 用户本轮「100% 覆盖已有全部功能」为最高约束；原第 5 章后置与之不能同时成立 | 4.5、4.10、5 章 |
| D-3 | 主题数量口径 | **功能覆盖 = 主题机制与切换能力覆盖**：2 套自研主题 + 用户自备主题兼容层 + 浅/深色分别指定 + 打开主题文件夹 + 自定义 CSS + 标题自动编号；**不复制官方主题资产** | 7.3 版权红线；资产复制既不合规也不属于「功能」 | 2.1、4.4、7.3 |
| D-4 | 阶段 0 闸门 | **保留硬闸门**：阶段 1 全量开发须经退出评审；但零依赖批次（Round-Trip 样本集与 CI、CSP 与最小权限、Release 配置、合成基准集、F-23 预研）允许并行，不计入阶段 1 开发 | PRD 9 章退出条件；避免闸门架空同时不浪费可并行产能 | 9 章、18 章 |
| D-5 | 公式引擎 | **双轨裁决**：沿用 KaTeX 为默认实现，阶段 0 增做 MathJax v4 对照样本集；若 KaTeX 无法覆盖 `\\` 换行、mhchem/AMSmath/BBox/bboldx/bbegingroup、文本模式宏、自动编号等，则**切换 MathJax v4**，不以「性能偏好」牺牲功能对齐；决策时点为阶段 0 退出评审前 | Typora 1.13.2 起为 MathJax v4；100% 覆盖优先于实现偏好 | 4.2 F-10、11 章 R7、9 章 S0-7 |
| D-6 | 插件与 AI 是否进入 V1.0 | **进入正式范围**：V1.0 交付最小完整集（F-25/F-26 首批 6 插件、F-28/F-29）；V1.1 交付市场与 RAG；V1.2 探索 Agent。不再是「V1.0 后置」 | 用户本轮明确指令 + CR-02/CR-03 评估结论 | 2.1、2.4、5 章、9 章 |
| D-7 | 「其他插件功能」口径 | 定义为**自研插件运行时 + 官方插件集（首批 6 + 后续 6）+ V1.1 第三方生态市场**；不做付费墙、不引入私有文档格式、不强制账号 | 避免范围含糊导致无限蔓延（R5/R16）；守住 2.2 非目标 | 4.10、2.2 |
| D-8 | 需求文档的执行者定位 | **首要执行者＝大模型（AI 编码 Agent）**；人类仅保留 4 类权限：范围变更批准（CR）、需求口径确认（UQ/RC）、例外批准、阶段退出与发布放行 | 用户 2026-11-12 明确指令「需求文档是给大模型开发项目用的，不是全部给人用的」 | 文首、0.1、第 20 章、`CLAUDE.md` |
| D-9 | 门禁判定主体 | **机器判定**：唯一主体为 `scripts/check-gates.mjs` + 证据文件；大模型不得自证通过、不得修改判定脚本 / hash / 证据 / 白名单使门禁变绿（C-18/C-19）；退出码 0/1/2/3 语义固定 | 纸面「阶段退出条件」「CI 阻断」不可判定，等于没有门禁；R17 为 20 分高风险 | 契约第 3 章、G-01～G-15 |
| D-10 | 需求基线对大模型的权限 | **只读**：PRD / 功能清单 / UI 规范 / 契约 / CLAUDE.md 五份文件未经 CR 不得编辑；改动须升版本号、写变更记录、重新生成 `docs/.gate-baseline.json` | 防止「改需求来适配实现」这一最隐蔽的覆盖失效 | 契约 C-01、G-02、7.3 |
| D-11 | UI 设计的落地形态 | 三层：`UI设计规范.md` 第 1 章（人读规范）→ `src/styles/tokens.css`（机读单一事实源）→ 门禁脚本 + 证据 JSON（判定层）；61 条按 A～F 六类断言分类，D/F 类不得由大模型自行判通过 | UI 规范已存在 61 条，但验收形态是人工打勾，证据目录与采集脚本均未建立（RC-04），61 条当前 0 条可判定 | 契约第 6 章、UI 规范第 8 章、G-06～G-08 |
| D-12 | 歧义与未决项处理 | **Ask-first 停问**（C-20）＋**默认降级规则**（契约 7.2）：RC-01 清单默认锁定、RC-02 例外上限默认 6 条、UQ-01 按 UI-L02 单栏三视图、UQ-07 默认不恢复 + 一次性提示。降级不构成擅自决定，均可经 CR 推翻 | 避免大模型因等待人类答复而卡死，同时不擅自编造口径 | 契约第 7 章、19.5 |
| D-13 | 附属文档的版本引用口径 | **禁止硬编码版本号**：一律写「以 `docs/PRD.md` 当前生效版本为准」，PRD 文首为唯一版本事实源；文中出现的 `v1.x` 只能是「历史事实陈述」（说明某决策发生在哪版），不是规范性引用 | v1.1→v1.2 升版后 4 处「现为 v1.1」集中失效，同类缺陷已第二次出现；硬编码是根因 | 各附属文档文首、契约 1.1 / 1.2、CLAUDE.md 加载顺序表、第二轮报告 AR 决策表 |
| D-14 | 两轮审查报告的关系与可发现性 | 第一轮 `docs/需求审查报告.md` **保留原文作历史留痕**；**结论冲突时以 `docs/需求审查报告-第二轮.md` 为准**；两份均列入契约 1.1 加载表与 CLAUDE.md 加载顺序表（按需只读），并在契约 1.2 单一事实源表增「历史审查结论」行 | 首要执行者是大模型，未进加载协议的审查结论等同于不存在；避免两轮结论互相打架 | 契约 1.1 / 1.2、CLAUDE.md、PRD 19.6、第一轮报告头部注记 |
| D-15 | 「100% 覆盖」的判定分母 | **分母 = T-001～T-073 中状态不为「不复制」的条目（当前 69 条）**；「不复制」4 条按第 10 章验收第 3 条明确排除，但须逐条在清单中保留并可追溯；**关闭标记只认状态列**，功能名称内的字词不构成打勾证据 | 脚本原按 73 条全关闭判定，且把 T-005 功能名中的「已关闭」误计为 1 条已关闭，与已批准验收条款冲突；不修正会使「唯一判定主体」失真 | 契约 G-12 / 3.1 判定范围说明、`scripts/check-gates.mjs`、第二轮报告 AR 决策表 |
| D-16 | 稳定性问题的解法口径 | **数据不丢优先于可用性**：采用「journal 事务日志 + tmp→fsync→rename→目录 fsync→校验」原子写入状态机 + `.bak` + 滚动快照 + 外部变更三选一；按 **FD-01～FD-08 故障域**隔离；启动按固定恢复序列自检；**拒绝**「靠自动保存更频繁来兜底」与「崩溃后只提示重新打开」两种做法。可判定性由 S-01～S-08 注入演练与 G-13 承担 | 前一种把磁盘完整性押在时序上，无法覆盖保存过程强杀；后一种把已输入内容丢失转嫁给用户，违反第 8 章硬约束与 F-03 验收 | `docs/稳定性与内存优化方案.md` 第 2～5 章、F-03/F-04、第 17 章 |
| D-17 | 内存优化的解法口径 | **预算制 + 生命周期台账**：`docs/benchmarks/memory/budget.json` 为机读单一事实源，按模块分配工作集上限并合计对齐 6.1 的 150 MB / 300 MB；M-1～M-10 逐条落到实现组件、数据结构、释放点与判定命令；统一 `register(docId, disposer)` / `dispose(docId)` 台账。**所有数值为 `[目标]` 初始分配，S0-1 实测校准前禁止写 `[已校准]`，禁止在组件里写死数值** | 6.1 只给指标、6.2 只给要求，大模型无法据此分配资源或判断「优化做完没有」；预算制把定性要求转为可核对的账目 | 方案第 6～9 章、6.1/6.2/6.3、G-14/G-15 |
| D-18 | 稳定性与内存的门禁形态 | 新增 **`stage=stability`** 与 **G-13（稳定性机制与演练）/ G-14（内存预算与生命周期）/ G-15（采集与回归）**；三者只在 `stability`、`release` stage 生效，`stage=doc` 保持 SKIP；当前无证据一律判 FAIL 属正确行为。方案文档纳入 G-02 hash 基线但**不进 G-01 的 REQUIRED_DOCS**（它是执行层技术方案，不是需求基线） | 把判定挂到既有 G-11 会混淆安全与稳定性语义；把实现层判定塞进 doc stage 会让开工门禁长期红灯，掩盖真正的文档缺陷。C-19 要求脚本改动走 CR，本版按 7.3 六步执行 | 契约 3.1 / 8 章 / 10 章、`scripts/check-gates.mjs`、CLAUDE.md 第 8 节 |
| D-19 | **对标基线版本（功能 + UI）由 1.14.15 改为 0.9.98** | **Typora 0.9.98 为功能与 UI 双基线唯一对标版本**；0.9.98 基线不具备的 1.10～1.14 新增功能，**显式标注移出 L1 对标分母，T 编号保留不删**（C-02 可追溯）；UI 数值以 0.9.98 内置 `github.css` / `base-control.css` 实测校准为 `[已校准 0.9.98]`，未实测确认的条目标 `[待实测]` 不得写「已对齐」（C-06） | 用户 2026-11-13 明确指令「不要安装付费的 1.14.15，参考本地 0.9.98 来设计」；0.9.98 已本机实测（`D:\Program Files\Typora`，Typora.exe ProductVersion=0.9.98，主题 CSS 为证） | 文首、0.1、0.3 D-1、第 3 章、`UI设计规范.md`、`Typora功能清单.md`、`大模型开发契约.md`、`稳定性与内存优化方案.md`、`src/styles/tokens.css` |
| D-22 | **门禁重取的授权与审计口径** | 基线重取须满足三条件：① `--cr=CR-xx` 且该编号已在 PRD 0.4 登记；② 非 CI 环境；③ 每次重取 append-only 写入 `baseline-history.jsonl`，G-02 同时核对 hash 与审计记录。专项门禁证据统一十字段且 `producer` 只接受 `ci`/`human`，台账 `remaining=0`，预算阈值只取受基线保护的 `budget.json`；G-15 在 `merge` stage 生效。审计 `actor` 按脚本实现值记为 `agent`，**不伪称人工批准** | 原脚本允许无编号重取基线且无审计留痕，C-19 可被「改基线 → 无痕重取」绕过；契约 4.2 / 7.3 与 CR-10 / RC-07 已有口径但脚本未完全落地 | 0.2 CR-22、`scripts/check-gates.mjs`、`docs/大模型开发契约.md` 3.1/3.3/7.3、`CLAUDE.md` |
| D-23 | **阶段 0 未退出时的先行批次授权** | 用户 2026-11-22 明确选择「A 直接实现」，授权越过 G-05 落地 R-01～R-04；该授权只覆盖本批四项，不构成阶段 1 全量开发的通用放行。后续批次仍需逐项裁决或按正常阶段退出流程处理 | 冻结稿四项均为既有 F/T 编号补齐、范围争议低；用户明确要求看到功能落地，不接受长期冻结 | 0.2 CR-23、功能清单 T-005/T-030/T-057 状态回写、`ui-cr23-verification.json` |
| D-25 | **验证载体必须是交付载体（桌面软件）** | 凡涉及桌面运行时能力（Tauri IPC、原生菜单、文件 I/O、窗口行为）的验证，必须在 `pnpm tauri dev` 启动的**真实 Tauri 桌面窗口**（WebView2）上取证据，通过 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 暴露 CDP 直连；Edge/Chrome 加载 Vite dev server 的代理验证只能作为开发期快速回归，**不得作为桌面运行时结论的唯一依据**。证据 `meta.source` 必须写明载体类型 | 用户 2026-11-22 指出「我要的是桌面软件，你怎么老是运行浏览器」；CR-21/23/24 的 Edge 结论对编辑器链路有效，但未覆盖原生菜单 IPC 与 Tauri 窗口身份，存在口径偏差 | 0.2 CR-25、`scripts/verify-tauri-window.mjs`、`ui-tauri-window-verification.json` |
| D-26 | **顶部菜单以 Typora 原样为准：只用 Tauri 原生菜单** | 顶部菜单**唯一实现**为 Rust `build_menu` 的 Tauri 原生菜单（窗口顶部系统菜单栏，7 分组 49 项）；**禁止在网页内重建 DOM 菜单/工具条**（UI-W01/AP-01：DOM 中顶部工具区元素数 = 0）。`TitleBar.vue` 仅保留文件名拖拽区 + 窗口按钮；DOM 菜单 id 一律不得再引入 | 用户 2026-11-22 明确「Typora 全部复刻模仿就行」并指出「菜单的位置都不对」；CR-21 误加的 `MenuBar.vue` 与原生菜单并存且挤在标题栏，违反 UI-W01 且位置错误 | 0.2 CR-26、`src/components/TitleBar.vue`、`src-tauri/src/lib.rs` build_menu、`scripts/verify-tauri-window.mjs` |
| D-27 | **新命令快捷键的原生/前端单一归属** | 凡新增快捷键若与浏览器默认键冲突（如 `Ctrl+L/D/E` 地址栏/书签/搜索）或需前端特定逻辑（如 `Ctrl+Shift+V` 读 `text/plain`），一律**只由前端全局键盘监听处理**并 `preventDefault`；Tauri 原生菜单只放**无加速器的同命令入口**供鼠标可达，**不得同时设原生 accelerator**（否则一次按键触发两次） | CR-27 实现 T-023/T-026/T-027 时，若给原生菜单项设加速器会与前端监听重复执行；Typora 键位须覆盖浏览器默认 | 0.2 CR-27、`src/App.vue` onGlobalKeydown、`src-tauri/src/lib.rs` build_menu 编辑分组 |
| D-29 | **窗口控制按钮唯一归属** | 窗口 `decorations` 保持 Tauri 系统默认（`true`），最小化/最大化/关闭一律由 Windows 原生标题栏提供；网页内**禁止自绘同名按钮**。标题栏 webview 侧只保留文件名拖拽区，24px 高度、`data-tauri-drag-region` 与 CR-28 分界阴影不变；原生菜单仍为唯一菜单来源 | 用户 2026-11-22「两个最小最大化和关闭，这样设计感觉不好吧」；系统装饰与自绘副本并存会造成两套按钮，且原生菜单依附系统标题栏，故收敛到系统一套 | 0.2 CR-29、`src/components/TitleBar.vue`、`scripts/verify-cr29.mjs` |
| D-30 | **文件树删除与刷新的实现口径** | 文件树右键删除**必须走系统回收站**（`trash` crate），禁止 `fs::remove_file` 永久删除，删除前二次确认；新建/重命名/删除成功后**整树重扫**（`rescan_folder_tree`）保证磁盘与视图一致，不采用仅前端改节点的局部更新。所有文件操作命令带「目标必须落在已打开根目录内」路径白名单校验 | 用户选「回收站 + 整树重扫」；PRD F-05 硬约束「删除走回收站可找回、操作后树与磁盘一致」，局部更新会使磁盘状态失配 | 0.2 CR-30、`src-tauri/src/lib.rs`（4 命令）、`src/components/FileTreePanel.vue`、`scripts/verify-cr30.mjs` |
| D-31 | **侧栏文件/大纲面板的减法边界** | 文件视图**只保留树**（T-048/T-050 能力不变），文件列表平面视图（`FileListPanel.vue`）与列表/树切换按钮**删除**——Typora 0.9.98 侧栏为「标签 + 内容」两层，无双切换模式；「打开文件夹」入口固定为**侧栏头部 22px 小图标**（与关闭按钮同排），不得在面板内复现大按钮行；紧凑行（文件树/大纲）圆角用 `--radius-control`(6px)，`--radius-panel`(10px) 只用于标签药丸容器；空状态垂直居中、无底色块。侧栏底部「主页/设置/AI」入口**保留**（用户确认「其他的还好」） | 用户 2026-11-23「文件和大纲的布局不行，功能做复杂了」；双视图切换与树功能重叠，面板大按钮占据首行空间，违背侧栏信息密度口径 | 0.2 CR-31、`src/components/Sidebar.vue`、`FileTreePanel.vue`、`OutlinePanel.vue`、`FileTreeNode.vue`、`src/composables/useSidebar.ts`、`scripts/verify-cr31.mjs` |
| D-32 | **空状态与入口的修订边界（CR-32）**：在 D-31 基础上修订一点——文件视图空状态允许**一枚居中文字按钮 CTA「打开文件夹」**（透明底、accent 色文字、6px 圆角），仍**禁止**在面板内复现工具栏按钮行；空状态统一为「图标 + 主文案 + 引导文案」三段体系（`.panel-empty`），大纲空状态仅图标+文案不放 CTA（无用户动作可引导）。标签药丸紧凑靠左（自然宽度），图标区固定靠右；行色块与侧栏边缘之间必须由面板 8px 内边距承担留白 | 用户 2026-11-23「全方面的提升用户体验……我总感觉文件和大纲这个区域不顺眼」；头部小图标在空状态下不可发现，空状态 CTA 是标准可用性模式；标签 flex:1 拉满导致视觉松散 | 0.2 CR-32、`src/components/Sidebar.vue`、`OutlinePanel.vue`、`FileTreePanel.vue` |
| D-33 | **侧栏头部零图标与入口唯一归属（CR-33，修订 D-31/D-32）** | 侧栏头部**只放「文件/大纲」两个 tab，禁止任何图标按钮**（含关闭叉与「以防万一」的备用入口）：① 侧栏开合**唯一入口**=原生「视图→侧边栏」菜单；② 「打开文件夹」**唯一入口**=「文件→打开文件夹」原生菜单项 + 文件视图空状态文字 CTA（两者是同一命令的可达面，不算重复入口）；③ 后端不保留无调用方的命令（死代码即删）。D-31 中「打开文件夹入口固定为侧栏头部小图标」、D-32 中「图标区固定靠右」两条表述**就此废止**，其余边界不变 | 用户 2026-11-23「叉是干嘛的……还有一个打开文件。这不是多余的吗？删除多余的内容和代码，不要过度设计和优化」；头部图标与既有菜单入口功能重复，关闭叉违反「侧栏常驻」默认口径且视图菜单已可达 | 0.2 CR-33、`src/components/Sidebar.vue`、`FileTreePanel.vue`、`src/App.vue`、`src-tauri/src/lib.rs`、`scripts/verify-cr33.mjs` |
| D-34 | **未保存内容的崩溃恢复口径与 UQ-07 作用域（CR-60，纠正误记）** | **UQ-07 只约束「正常关闭文档后的撤销栈」**（不恢复历史 + 一次性提示），**不约束崩溃恢复**——S-06 / FD-02 的未保存内容恢复走 **Rust 侧草稿区**，两者作用域不同、对象不同（撤销历史 ≠ 未保存文本），**不互斥**。PRD 19.5 原文与 F-02 补录均未出现「不存草稿」表述，CR-23/CR-58 记录的「S-06 与 UQ-07 冲突」系把 UQ-07 误引申，就此纠正。草稿定法：① **默认开启**，偏好面板给「崩溃恢复草稿」开关，关闭后 S-06 判 **N/A** 而非 fail；② **写入时机沿用方案 4.4 既有口径**（30 s 或 500 字增量，取先到，SQ-03 就此定为不新增数值），另在切文档 / 窗口失焦 / 退出前各补写一次；③ 存**全文 + 元数据**（docId、mtime、字数、原文件哈希），**不存差异**（差异恢复易漏，全文 5 万字约 150 KB 可接受）；④ 落 `<appData>/drafts/<docId>.draft`，**复用 4.2 原子状态机**（硬约束 6 唯一写盘出口，不另开通道）；⑤ 未处理草稿保留 **7 天**（此项为新补充定义，此前未定）后清理并记 `recovery.log`，恢复成功或用户显式丢弃即删；⑥ 恢复走 5.1 第 6/7 步四候选面板（磁盘当前 / `.bak` / 最近快照 / 草稿），**用户确认前不写盘**，确认后撤销栈**重置为初始态**（不还原崩溃前历史，与 UQ-07 一致）。**ST-05 ≤3 s 不预设达标**：wry 0.57.2 / tauri 2.12.5 均未封装 WebView2 `ProcessFailed` 事件，须先 spike 实测「runtime 自动重载」与「JS 心跳 + Rust watchdog」两条路径的恢复时延，再按 SQ-02 决定是否走 CR 调目标值 | 用户 2026-11-24「S-06 先裁决，你帮我定一个方案」并选定「草稿默认开启 / 保留 7 天」；UQ-07 原文仅涉撤销栈，冲突认定缺少文本依据；崩溃丢内容属 D-16 明令拒绝的做法，草稿是 FD-02 既定恢复动作；ST-05 为 `[目标]`，未实测前承诺达标即为虚报 | 0.2 CR-60、`docs/稳定性与内存优化方案.md`（5.1 / 5.4）、PRD 19.5 UQ-07 与 F-02 补录、`scripts/verify-cr60.mjs` |
| D-40 | **决策弹窗「唯一视觉重点」分级原则（CR-69，修订 CR-58 的「不设首选」视觉口径）**：每个决策弹窗有且只有一个视觉重点——安全/推荐路径用强调描边或 primary 实底标注，破坏性动作用红色文字警示但不得用描边/实底抢重点；功能按钮一个不减、判据一条不改。CR-58 当年「三动作平权、不设 primary 暗示」是功能层正确（三个动作仍各自显式触发，S-04 判据不变），但视觉层平权导致用户无从选择，按用户反馈修订为视觉分级 | 用户「弹窗的按钮过多，没有重点，用户无法知道用哪一个」；推荐项取「另存为新文件」因双方内容均不丢失，是唯一无数据损失路径 | 0.2 CR-69、UI设计规范 3.1（v1.9）、`scripts/verify-cr69.mjs` |
| D-41 | **UI-W05 图标尺寸裁决（CR-75）**：UI-W05 判据「尺寸 16px 占比 100%、彩色图标数 = 0、emoji 数 = 0」保留不降级——不把规范数值改为 14/15px 迁就现状；现存 14/15px 图标本轮不动（「图标先不动」），迁移 16px 列入待办由后续 CR 执行，W05 维持未勾直至迁移完成并通过 `calibrate-ui-s01.mjs` 复测 | 用户「UI-W05 按 16px 改，图标先不动」 | 0.2 CR-75、UI设计规范 v1.13、`scripts/calibrate-ui-s01.mjs` W05 注记、`docs/benchmarks/ui-contrast/ui-s01-batch1.json` |
| D-46 | **拒绝放宽 G-08 判据（CR-86）**：用户原诉求「G-08 判据放宽到 59/74 再提交」——查明 G-08 判据为「73/73 全勾、分母恒 73」（`check-gates.mjs:488` 的 `checked < 73`），「59/74」会把分母与通过线双双改写，属拿改判据匹配现状、并连带重写 G-02 基线与 verify-cr78 断言，等同伪造通过记录。**裁决：拒绝放宽**，改走「补完真条目」路径；机器可判且有被测对象的 W08/K10/F09 先落（3/3 pass），L06/F02/F08/K05 分独立 CR 不凑数，人工判据 7 条不代签。G-08 维持 62/73 BLOCK，判据/阈值/分母一字未改 |
| D-45 | **窄窗自动折叠的判定口径（CR-85）**：UI-S08 判据「正文内容宽不变（≤860px）」按**语义**判——窗口从 1200 缩到 1024 时侧栏自动折叠，正文宽保持 800px 即满足「不变」；800px 档受窗口物理宽度限制、侧栏已归 0 且编辑列占满，正文收敛到 720px 属正常，不按「三档绝对等值」机械判定。以「1024px 强制展开侧栏 → 正文被压到 674px」作反证，证明折叠确实抵消了挤压。**不改判据文字与阈值**，只明确机器判定口径（C-18 不自证：证据由脚本按几何实测机械计算） | 用户本轮指令、S08 原始判据、`verify-cr85.mjs` 三档实测 + 反证 |
| D-46 | **UI-W03 默认态按对话授权落地（CR-92）**：用户在本轮明确要求继续推进「UI-W03 + UI-F02 收口」，据此将浮动格式栏默认态由关闭改为开启；该授权只覆盖默认态选择，不替代 UQ-06 的手写签字，证据 `human_signature` 保持 null 并另记授权来源。UI-F02 六态矩阵 42/42 为机器覆盖，7 类代表控件之外的实例仍需按控件清单扩样；侧栏分段标签焦点环颜色与 H05 的口径差留人工裁决 | 用户「你继续」+ 上轮建议「先做 UI-W03 + UI-F02 收口」 | 0.2 CR-92、`docs/evidence/w03-selection-toolbar.md`、`f02-six-state-matrix.md`、`ui-w03-verification.json`、`ui-f02-verification.json` |
| D-44 | **浮动工具栏与主题注入的判定边界（CR-80）**：用户「先挑浮动工具栏和主题注入这两条做」——① W02/C06/C07 全判据可机器测，实测 pass 即打勾；② W03 的开关、按钮映射、不遮挡正文可机器测，但默认态 UQ-06 属 F 类人工确认，**机器不得自签**，故机器部分留证据、整条维持 ☐，待人类签署默认态后才可打勾；③ 用户 CSS 注入不得放宽 UI-C06 判据（chrome 红色像素 = 0），平台预设限自研轻量样式、不分发第三方主题资产（UI-C09 / AP-15）；④ 新增 `--ui-float-toolbar-h:32px` 为唯一新 token，值来自 UI-W02 判据而非改判据迁就实现 | 用户本轮指令、`docs/UI设计规范.md` v1.17（1.1/2.5/2.6）、`verify-cr80.mjs`、`ui-cr80-verification.json` |
| D-43 | **五项校准口径裁决（CR-79）**：用户「按 5.2 调整目标回写」——① S01 探针误报，改为沿用 G-06 唯一判定（token 定义区已校准值不计）；② H02 字重 600→700、h5/h6 同 1em 列 0.9.98 校准例外（5.2 校准表 T08 已有「调整目标 700」先例）；③ S04/T10 段距 16px→0.8em（12.8px，--sp-paragraph 已校准）。判据随已校准 token 回写，代码不动；S08 窄窗折叠属功能缺口不在本裁决内、维持 FAIL | 用户「按5.2调整目标回写(推荐)」 | 0.2 CR-79、UI 规范 v1.16（1.2 节 + 5.2 校准表 3 行）、`calibrate-ui-s02.mjs`、`ui-s01-batch2.json` |\n| D-41 执行闭环（CR-76） | 已按裁决执行：10 处线性图标迁移 16px，豁免两类非图标元素按语义匹配，真实窗口校准 15/15 pass、UI-W05 转 PASS 并打勾；并行会话在途 AboutModal.vue 的 1 处 14px 未纳入本批（不在 W05 探测容器内、未提交入库，全量 16px 占比 100% 在入库文件范围成立） |
| D-42 | **原生菜单中文化与死菜单补齐口径（CR-77）**：顶部菜单唯一实现仍是 Rust `build_menu` 的 Tauri 原生菜单（D-26 不变），文案默认中文，英文仅保留专有术语与快捷键（Markdown / HTML / Git / F1 等）；系统预定义项须显式传中文标签，遇 metadata 为空不触发（about）或弹框文案硬编码英文时，改自定义 id + 自研中文弹窗，不自造 DOM 菜单。新增命令入口必须真实可达，禁止以「占位静默忽略」长期挂账；多窗口场景下菜单事件只投递到聚焦窗口，子窗口不参与崩溃草稿恢复——草稿归属原窗口，误恢复会覆盖他人内容；新窗口语境由窗口 label 承载，URL query 在 dev 下不可用（实测停在 about:blank） | 用户「所有的菜单必须是默认中文，可以增加英文，中文必须做好」+「把没有做完的功能都完成」+「三个一起补齐」；预定义 about 在 Windows 实测点击无反应、muda 弹框标签硬编码英文，自研才能真正中文 | 0.2 CR-77、`src-tauri/src/lib.rs` build_menu/open_new_window、`src/App.vue` dispatchMenu、`scripts/verify-cr77-windows.ps1` |
| D-39 | **弹窗美化方向交人类选定，范围=全部弹窗 + 整体微调（CR-67）**：用户首次反馈「重新优化」时大模型只调参数（遮罩 / 阴影 / 行距），视觉变化过小被否定（「不好用，难看」）；纠正为「先出三方案可视设计稿 → 人类选定（方案 B 卡片风）→ 全量落地」。边界：只动视觉层与 3.1 布局约定，不改信息架构、不删功能按钮、四级按钮层级语义保留；条目卡收排不丢失元信息字段；改动界面元素仍须过 UI-K12（附证据） | 用户「我认为这个弹窗不好用，难看。整体的UI设计不够漂亮」+ 设计稿选定「方案 B」「弹窗全部 + 整体微调」；教训：纯参数收敛无法满足「美化」诉求，视觉方向必须先给选项再动手（同「给选项不要堆文字」偏好） | 0.2 CR-67、UI设计规范 3.1、`docs/design/modal-restyle-proposal.html`、`scripts/verify-cr67.mjs` |
| D-38 | **功能开发优先级：L1 全关后按 PRD Must 先做 L2 插件地基，且只做可独立验证的内核** | 用户「你继续功能开发吧」+「按推荐的选」；功能清单 L1 项全部「已关闭」，PRD 4.11 的 F-28/F-29（AI）虽 RICE 更高但依赖密钥/联网授权/200 条评测集，风险与被测对象不足；F-25 是 F-26 官方插件与 AI 工具的共同地基，且能补 S-05 的「插件死循环」被测对象。故选 F-25 最小内核，明确不加载远程代码、不实现 F-26/F-27，避免 C-22 越界 | 4.10 F-25、CR-66 |
| D-37 | **C-20 停问留痕的边界：对话授权可对推荐项生效，但不得伪造手写签字、不得放宽门禁（CR-65）** | 用户 2026-11-25「你都选择默认的，或者是推荐的，我都搞不清楚你要做什么」。① C-20 原文要求「停止实现并向人类提问；不得猜测、不得自创默认值」，判定为「任务留痕须含提问记录或降级依据」——要的是**停问 + 留痕**，不强制纸质手写签字；② CR-63 已产出 A/B/C 决策卡完成停问，方案 A 在 `S0-05-risk-conclusions.md`（默认降级）与方案 8.1（推荐）双处标记，故「按推荐」有明确指代、非大模型自创默认；③ 人类对话明确授权据此采纳方案 A，留痕记录授权原话/日期/来源，签字栏留空注明未手写，**不伪造签字**；④ 边界：只接受已列名推荐项，不延伸到未列方案；S-02 物理断电仍必须真人真机执行并签字，大模型不代断不代签；R3 结论齐备不等于 G-05 放行（stage0.exit 仍人类审批）；G-13/G-12 判据与目标值一律不改 | 若一律要求纸质签字则与 7.2 默认降级规则冲突、大模型无限等待；若把「搞不清楚」理解为无授权而自创默认则违反 C-20「不得自创默认值」。以「已列推荐项 + 对话明示按推荐 + 留痕」三者同时满足为最小充分条件，兼顾契约与用户「别再问」的诉求 | 0.2 CR-65、`docs/evidence/R3-signoff-card.md`、`docs/evidence/S0-05-risk-conclusions.md`、`docs/evidence/cr65-r3-signoff.md` |
| D-36 | **模态统一样式只走「规范层 → token → 组件 → 真实窗口」单向链，不打勾不伪造（CR-64）** | 用户 2026-11-25 指派「这个风险未保存的页面设计不好看，要规范一点吧，制定统一的样式布局规范」；UI 规范 8.2 规则 1/2 要求组件禁裸值、新 token 必须先改规范层，规则 7 要求光学居中目测 + 几何双确认；G-08 打勾 14/73 属人类验收权，本批不动 | 若先改组件后补规范违反 8.2 规则 2；若借改样式顺手改业务或给 G-08 打勾，属 C-18/C-19 违规；若只目测不量几何则不满足用户硬性居中要求 | 0.2 CR-64、`docs/UI设计规范.md` 1.1/1.2/1.3/3.1、`src/styles/tokens.css`、`RecoveryPanel.vue`、`ConflictDialog.vue`、`docs/benchmarks/ui-contrast/ui-cr64-*` |
| D-35 | **G-13 剩余三项的分路口径：不伪造通过，缺被测对象/缺签字一律挂账（CR-63）** | 用户 2026-11-25 指派「剩余 3 项全部完成」，经停问裁决后分项定法：① **S-02** 需物理断电 + 人工签字（SQ-04 本就列阶段 2 人工专项），大模型不得代断电/代签（C-18）；本批只备演练指引、空白签字页、证据骨架与「未签拒绝生成」的生成器，不生成 S-02.json；② **S-07** 的虚拟滚动 M-1 在 V1.0 无实现，R3 命中 C-20 停问清单且 S0-05 结论留空，必须先由人类在方案 A/B/C 签字后我才按结论实现或登记，不自行选默认值；③ **S-05** 四类注入源仅图床有实现，本批实测图床上传器不可达 + 基线输入两场景的长任务（经正向对照背书），插件/AI/索引如实记 uncovered，不据局部通过就产出整项 pass 证据。三条共同底线：不手写 verdict=pass、不改门禁脚本/阈值/白名单（C-19）、不越界实现整套插件/AI/虚拟滚动（C-22）；G-13 保持 FAIL 缺 S-02/S-05/S-07，待人类签字/裁决/对象落地后再按判据关闭 | 三项的被测对象或签字权不在大模型手上：S-02 是物理操作 + 人工保留权限，S-07 是 C-20 停问项，S-05 缺 3/4 被测对象；若伪造证据或放宽门禁则违反 C-18/C-19（最严重违规）、使 G-13 假绿并掩盖真实缺口 | 0.2 CR-63、`docs/evidence/cr63-three-items.md`、`docs/evidence/stability/S-02-{drill-instructions,signoff,evidence-skeleton}.*`、`docs/evidence/R3-signoff-card.md`、`docs/benchmarks/stability/S-05.raw.json`、`scripts/verify-cr63.mjs` |
| D-28 | **chrome 分区柔和化的边界（中度圆润）** | 用户反馈页面分区不够圆润时，采「中度圆润」：仅将 chrome 分区的 1px 硬分隔线改为分界阴影、选中行 accent 硬竖条改为抬升阴影、chrome 圆角适度放大（10px）；**禁止**引入卡片化正文、玻璃拟态、彩色实心控件，正文排版度量（`--radius-content:0px`、行内/代码块圆角、限宽、留白）一律不动。本裁决属 RC-02「圆润例外」既有口径的延续，不新增例外条目。本次所改 7 个组件的裸色值由 5 处降为 4 处、非刻度间距持平（15→15），G-06 现有 FAIL 为既有欠账、未被本轮放大，禁止为使门禁变绿而清理本轮之外的文件 | 用户 2026-11-22「整体使用体验不是很好，菜单下方的页面 UI 布局不够圆润」；UI 规范 AP-02/AP-04 将卡片堆叠、大圆角实心按钮列为反模式，故取中度而非明显卡片化 | 0.2 CR-28、`src/styles/tokens.css`、`src/components/TitleBar.vue` / `Sidebar.vue` / `StatusBar.vue` / `FileListPanel.vue` / `OutlinePanel.vue` / `FileTreeNode.vue` |
| D-24 | **headless 限制结论的复测与纠正** | 凡证据标注「headless 下不可用」而需在真实窗口复核的命令链，须用 headed 浏览器 + CDP Input 在真实挂载的视图上复测，不得长期以环境限制结案。本轮据此确认：`get()` 恒 null 不是 headless 限制，而是 `customMarksPlugin` 漏注册 ctx 导致 `editor.create()` reject 的缺陷；修复后真实窗口 12/12 通过 | CR-21 大纲 DOM 重写、CR-23 headless 限制均把 `getEditorView()` 为 null 归因为 headless；用户要求「运行试试」后实测推翻该归因，避免缺陷被长期掩盖 | 0.2 CR-24、`scripts/verify-cr23-realtime.mjs`、`ui-cr23-realtime-verification.json`、`customMarks.ts`、`useEditorCommands.ts` |

> 上述裁决由本人在本版中一次性确定。如需推翻，须按 0.2 的格式提交变更评估并升版本号，禁止在代码中静默改范围。**D-8～D-18 只改执行形态、文档一致性与门禁判定口径，不改 L1/L2/L3 范围、需求编号、11 条全局验收与阶段排期；D-15 的排除项以第 10 章验收第 3 条已批准的「不复制除外」为准，不是新增例外。D-19（CR-10）为基线版本变更，使 L1 对标范围随 0.9.98 收窄，属范围口径变更，已按 0.2 CR-10 评估并经用户 2026-11-13 授权。**

### 0.4 变更记录

| 版本 | 日期 | 变更摘要 |
|---|---|---|
| v0.1 | — | 初版需求骨架 |
| v0.2 | 2026-11-11 | 决策点确认，F-01～F-23、M-1～M-9、R1～R6、阶段 0～3、全局验收 8 条 |
| **v1.0** | **2026-11-11** | **范围锁定定稿**：对标基线校准至 1.14.15；补录 10 组复刻缺口并新增 F-24；新增扩展层 F-25～F-27 与智能层 F-28～F-31；新增 M-10 与 AI 六模块专项；裁决 D-1～D-7；并入 R7～R16；全局验收扩为 11 条；新增阶段 4 与第 12～19 章工程化章节 |
| **v1.1** | **2026-11-11** | **规格细化（范围不变）**：新增 `docs/UI设计规范.md`（7 维度 61 条可量化要求 + 12 条界面硬约束 + 16 条反模式 + 校准流程）；第 7 章新增 7.4 挂接，第 10 章验收第 3 条补「UI 对照清单 100% 关闭」，19.1 RTM 增行。未改任何需求编号、范围层次与排期 |
| v1.1 校订 | 2026-11-12 | **全量需求审查后的文档校订，范围与需求口径均不变**：统一附属文档对 PRD 的版本引用为「当前生效版本」；第 9 章补齐 S0-1～S0-6 批次编号定义；消除 7.1 / UI-L02 优先级歧义、UI-L06 要求与验收矛盾、UI-F01 时延口径混淆；修正 UI 规范 5.1 回写引用与 7.4 禁用词表口径；19.4 自查结论按产物实况标注；F-02 自引用改为可判口径并登记 UQ-07。逐条见 `docs/需求审查报告.md` |
| **v1.2** | **2026-11-12** | **执行层补写（范围不变）**：文首读者改为大模型并新增 0.1 v1.2 口径；CR-05 变更评估与 D-8～D-12 裁决；第 11 章并入 R17/R18；**新增第 20 章「大模型开发执行契约」**；19.1 RTM、19.4 自查、19.6 资料来源挂接；第 9 章阶段 0 退出条件补 G-05 判定说明。配套新建 `docs/大模型开发契约.md`、`scripts/check-gates.mjs`、`docs/.gate-state.json`、`.github/workflows/gates.yml`，改写 `CLAUDE.md`，UI 规范升 v1.2。**未改任何功能范围、F/M 编号、UI 目标数值、11 条全局验收与排期** |
| v1.2 校订 | 2026-11-12 | **CR-06 门禁脚本判定修正**（首次运行发现）：G-04 四态检查作用域收敛到第 2 章要求条目行；0.1 节禁用词表述改为引用 UI 规范 0.3 唯一词表，不再重复列举。按 C-19 走变更评估后重新生成 `docs/.gate-baseline.json`，**未改检查阈值、未扩白名单、未删检查项** |
| **v1.3** | **2026-11-12** | **第二轮全量审查校订（CR-07，范围不变）**：CR-07 变更评估与 D-13/D-14 裁决；0.1 增 v1.3 口径；7.4 / 20 章版本引用改为「当前生效版本」；19.6 挂接第二轮审查报告。配套把 `Typora功能清单.md` 升 v1.2（修文首版本滞后、状态列历史口径说明、第 8 章待办 7 与 RC-01 冲突）、`UI设计规范.md` 升 v1.3、`大模型开发契约.md` 升 v1.1 并挂接两轮报告、`CLAUDE.md` 升 v1.1、`需求差距分析.md` 升 v1.3，新建 `需求审查报告-第二轮.md`，按契约 7.3 重新生成 `docs/.gate-baseline.json`。**未改任何功能范围、F/M/T 编号与结论、UI 61 条数值、11 条验收与排期** |
| v1.3 校订 | 2026-11-12 | **CR-08 门禁判定口径修正**（第二轮审查发现）：G-12 关闭标记改为只认状态列、4 条「不复制」不计入分母（D-15）；0.2 增 CR-08、0.3 增 D-15。按 C-19 走 7.3 六步后重新生成基线 hash；**修正后 G-12 仍判 BLOCK，未使门禁变绿**，未改脚本检查阈值或白名单 |
| **v1.4** | **2026-11-12** | **执行层补写（范围不变）**：CR-09 变更评估与 D-16～D-18 裁决；0.1 增 v1.4 口径；第 6 章挂接实现方案与专用门禁；第 11 章并入 R19/R20；19.1 RTM、19.4 自查、19.6 资料来源同步。配套新建 `docs/稳定性与内存优化方案.md`（故障域、原子写入状态机、恢复序列、隔离降级矩阵、注入演练、内存预算、4 组方案对比、M-1～M-10 实现规格）、`docs/benchmarks/memory/budget.json`、`scripts/collect-memory.mjs`；`scripts/check-gates.mjs` 新增 `stage=stability` 与 G-13～G-15（G-03 计数 12→15）；契约升 v1.2、CLAUDE.md 升 v1.2。**未改任何功能范围、F/M/T 编号与结论、UI 61 条数值、第 10 章 11 条全局验收、阶段排期与功能代码**；`.github/workflows/gates.yml` 的 stage-gates 增 `stability` 报告态（仍不阻断，如实输出 FAIL） |
| **v1.5** | **2026-11-13** | **对标基线变更（CR-10，范围随基线收窄）**：CR-10 变更评估与 D-19 裁决；文首对标基线由 1.14.15 改为 **0.9.98**（功能 + UI 双基线，本机已装实测，`D:\Program Files\Typora`）；D-1 修订、0.1 / 0.3 口径回显。配套 `UI设计规范.md`、`Typora功能清单.md`、`大模型开发契约.md`、`稳定性与内存优化方案.md`、`环境搭建.md`、`UI骨架验证.md`、`需求审查报告*.md`、`需求差距分析.md` 同步基线引用；`src/styles/tokens.css` 数值对齐 0.9.98 内置 `github.css` / `base-control.css` 实测并标 `[已校准 0.9.98]`；**0.9.98 不具备的 1.10～1.14 新增功能在功能清单显式标注移出 L1 对标分母、T 编号保留不删**（C-02）。按契约 7.3 走完 6 步并重新生成 `docs/.gate-baseline.json`；**未改门禁脚本判定逻辑、未改 hash / 白名单 / 证据使门禁变绿**（C-19） |
| **v1.6** | **2026-11-21** | **双线合并与口径统一（CR-17，范围不变）**：项目在 initial commit 后分叉为两条独立演进线——本地线（PRD v1.11，圆润 UI + Grid 骨架 + 0.9.48 分层对标 + 完整证据链，未提交）与远程线（origin/master `969e4d0`，PRD v1.5，原子写入 + 原生菜单全量 + customMarks + CSP + 开源工程化）。本版按用户裁决以远程线为底座，合并本地线的圆润圆角（control 6px / float 8px / code 6px，RC-02 例外 #1）与 Grid 布局骨架（侧栏贯穿全高、状态栏仅属右侧，UI-L09）；基线统一为 **0.9.98 单基线**（用户裁决，弃用本地线的 0.9.48 分层对标）；开源协议统一为 **Apache-2.0**（与 LICENSE / NOTICE / package.json / README 徽章一致，修正 PRD 残留的 MIT）。配套 `README.md` 三处基线由 1.14.15 → 0.9.98；新增 `scripts/measure-grid.mjs`（Grid DOM 度量，5/5 通过）与 `docs/benchmarks/ui-contrast/grid-layout-after-sidebar.png` 证据。按契约 7.3 走完 6 步并重新生成 `docs/.gate-baseline.json`；**未改门禁脚本判定逻辑、未改 hash / 白名单 / 证据使门禁变绿**（C-19）；**未改 L1/L2/L3 范围、F-01～F-31 / M-1～M-10 / T-001～T-073 编号与结论、11 条验收与排期** |
| **v1.7** | **2026-11-21** | **布局复刻校准（CR-18，范围不变）**：用户反馈「页面 UI 布局差距非常大」。以 file:// + CDP 实测本机 Typora `window.html` + 真实 CSS 得权威几何真值（`docs/benchmarks/ui-contrast/typora-0.9.48-layout.json`）；本机 exe 实测 0.9.48，0.9.x 布局骨架与基线 0.9.98 一致，证据如实标注来源版本不谎称。修正三处客观偏差：① 底栏高度 26px→50px 并补左侧 4 个视图图标（侧栏/源码/专注/打字机，点击复用 `dispatchMenu` 既有命令，非新增逻辑）；② 内容区留白 top/bottom 30/70→20/100 对齐 github.css `#write{padding-top:20px;padding-bottom:100px}`，纠正旧 token 误标「已校准 0.9.98 30/70」；③ 侧栏默认态改为常驻（用户裁决保留既有定制，不采用 Typora 默认隐藏；仅显式关闭过才折叠）。配套 `src/styles/tokens.css`、`src/components/StatusBar.vue`、`src/App.vue`、`src/composables/useSidebar.ts`；新增 3 个采集/验证脚本与截图证据；CDP 实测 7/7 通过、`pnpm build` 通过。按契约 7.3 走完 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改 L1/L2/L3 范围、F/M/T 编号、11 条验收与排期** |
| **v1.8** | **2026-11-21** | **布局骨架重构（CR-19，范围不变，纠正 CR-18 度量偏差）**：用户再次反馈「UI 布局差距非常大」。本版放弃 CR-18 的 `file://` CDP 度量（受注入主题与隐藏节点干扰，得出了错误的底栏 50px / 下留白 100px 且漏掉标题栏），改以 Typora 安装目录 **CSS 原文**为可复核真值（`docs/benchmarks/ui-contrast/typora-0.9.48-css-truth.md`；证据截图 `typora-clean-default.png`/`typora-clean-pinned.png`，采集脚本 `scripts/capture-typora-clean.mjs`）。三项修正：① 补 **24px 顶部标题栏** `TitleBar.vue`（`window.css #top-titlebar{height:24px;top:4px}`，左侧菜单+文件名、右侧窗口按钮走 Tauri window API，无 Tauri 环境静默降级）；② 底栏 50px→**30px**、常驻→**默认隐藏+鼠标近底 30px 浮现**（`window.css footer{height:30px;display:none}`+`.show-footer`+`footer:hover`）；③ 内容下留白 100px→**70px**（`base.css #write{padding-bottom:70px}`，纠正 CR-18 对 github.css 的误读——github.css `#write{padding:20px 30px}` 未覆盖 bottom）。Grid 双列两行→双列三行（标题栏/编辑区/底栏），侧栏贯穿三行、标题栏与底栏仅属编辑区列。配套 `src/App.vue`（引入 TitleBar+hover 监听+hotzone）、`src/styles.css`、`src/styles/tokens.css`；新增 `scripts/verify-layout-cr19.mjs`。CDP 实测 **11/11 通过**、`pnpm build` 通过。按契约 7.3 走完 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改 L1/L2/L3 范围、F/M/T 编号、11 条验收与排期** |
| **v1.9** | **2026-11-22** | **下留白二次纠错（CR-20，范围不变）**：CR-19 摘录 github.css 时截断 `padding` 规则，漏看尾部 `padding-bottom:100px`，误将内容下留白改为 70px。本版补全完整规则并经三重证据（github.css 完整原文 + CDP 度量 `write.padding="20px 30px 100px"` + 采集脚本注入源）确认真值为 **100px**，`--ui-content-pad-bottom` 70px→100px，验证脚本断言同步更正。CR-19 的标题栏 24px、底栏 30px 隐藏+hover、Grid 三行经核对为真，保留。`docs/benchmarks/ui-contrast/typora-0.9.48-css-truth.md` 补全完整规则、历次校准对照表与方法论教训（可见元素 CDP 可信 / CSS 摘录须完整 / 真值 ≥2 来源交叉验证）。CDP 实测 **11/11 通过**、`pnpm build` 通过。按契约 7.3 走完 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改 L1/L2/L3 范围、F/M/T 编号、11 条验收与排期** |
| **v1.10** | **2026-11-22** | **界面与交互优化（CR-21，范围不变）**：用户诉求侧栏视觉统一、顶部菜单覆盖完整且操作可达、编辑区便利、稳定流畅低内存。① 侧栏视觉：去文件项/侧栏/header 的硬边框，tab 由 4px 硬下划线改圆润药丸，文件列表/文件树/大纲三者选中态统一为柔和底色 + 左侧 accent 指示条，新增 5 组柔和视觉 token（浅色+深色）；② 顶部菜单：新建 `MenuBar.vue` 五分组下拉（文件/编辑/段落/格式/视图）覆盖 46 命令 + 快捷键提示 + 键盘可达，替换原无功能的 `file-menu` 空按钮，dispatchMenu 补 `view-files` 并静默 4 个原生占位 id；③ 大纲重写：原依赖 `getEditorView()` 在 headless 恒 null 导致「暂无标题」（既有缺陷），改为直读 `.ProseMirror h1~h6`，支持点击跳转/滚动高亮/光标跟随（selectionchange）、rAF 合并与 title DOM 缓存，MilkdownInner getView 增实例缓存；④ 编辑便利：文件列表/树/大纲项加 tabindex + Enter/Space + focus 环；⑤ 性能：底栏 hover 用视窗高度替代逐帧 rect、autoSaveTimer 与 Tauri unlisten 纳入卸载清理。CDP 实测 **14/14 通过**、`pnpm build` 通过；按契约 7.3 走完 6 步并重取基线；**未改门禁脚本判定逻辑、未放宽阈值、未改 L1/L2/L3 范围、F/M/T 编号、11 条验收与排期** |
| **v1.11** | **2026-11-22** | **门禁信任锚加固（CR-22，范围不变）**：`--init-baseline` 须带 0.4 已登记的 CR 编号且拒绝 CI 环境；新增 `docs/benchmarks/gates/baseline-history.jsonl` append-only 审计，G-02 同时校验 hash 与审计记录；基线只读清单增 `.gate-state.json`、`budget.json`、`collect-memory.mjs`；G-08 补 AP-01～AP-16 排除记录，G-13 补十字段 / `producer` / 证据存在 / `recovery.log`，G-14 补 `remaining=0`，G-15 阈值只取 `budget.json` 且 `merge` stage 生效。契约同步升版。**阶段 0 仍为 BLOCK，专项门禁 FAIL/BLOCK 保持真实状态**；按契约 7.3 走 6 步并重取基线；**未改 L1/L2/L3 范围、F/M/T 编号、UI 数值、11 条验收、阶段排期与任何阈值** |
| **v1.12** | **2026-11-22** | **阶段 1 先行批次（CR-23，范围不变）**：用户裁决「A 直接实现」越过 G-05，按冻结稿落地 R-01～R-04：① 状态栏补齐 UTF-8/换行、Markdown、字数、行列、光标位置；② `Alt+↑/↓` 相邻块交换，IME 组词与浮层不拦截，源码模式 textarea 行交换；③ `Ctrl+Shift+T` 最近关闭栈（上限 20、只存路径与已保存内容、空栈状态栏提示）；④ 侧栏底栏主页/设置/AI 三入口（主页接快速打开，设置/AI 只给状态提示，AI 默认离线）。CDP 新增 **14/14 PASS**，CR-21/CR-20 回归 **25/25 PASS**，`pnpm build` 通过；headless 限制与 GBK 未支持在证据 `limitations` 中如实标注。按契约 7.3 走完 6 步并重取基线；**未改 L1/L2/L3 范围、F/M/T 编号、UI 数值、11 条验收与阶段排期，未放宽阈值** |
| **v1.37** | **2026-11-23** | **完善编辑器右键菜单（CR-48，范围不变）**：新增「段落」二级子菜单（15 项，复用既有 para-* 命令）与「全选」，hover + focus-within 双通道展开；样式同体系全 token。CR-48 **10/10**、回归 227 项全 PASS（cr34 旧断言同步 24 项口径）、`pnpm build`/`vue-tsc` 通过；基线按 CR-48 重取，**未放宽任何阈值** |
| **v1.39** | **2026-11-24** | **功能清单易项批（CR-50，范围不变）**：T-027 跳到选区 Ctrl+J、T-062 标题自动编号（CSS counter 偏好开关）、T-016 打印（菜单 + `window.print()` + `@media print`）。同步 verify-cr48 旧断言 9→10 项。CR-50 **11/11**、关键回归 cr48/cr49/cr37/cr42 全 PASS、`pnpm build` 通过；基线按 CR-50 重取，**未放宽任何阈值** |
| **v1.44** | **2026-11-24** | **UI 证据链与实测缺陷修复（CR-55，范围不变）**：新增 UI 证据采集器，产出 sample.md / computed-styles.json / dom-metrics.json，G-07 转 PASS；修复内容盒因滚动条占宽左偏 10px（改 `scrollbar-gutter: stable both-edges`，实测 0px 偏差）；修复对比度不达标（侧栏/状态栏/链接调整明度至 ≥4.5:1，深浅双主题）；归集 7 项规范阈值与 0.9.98 校准真值冲突待裁决。未改任何验收标准，不为凑绿改阈值 |
| **v1.45** | **2026-11-24** | **UI 规范跟随实测 + 门禁判定自洽 + 偏好面板重做（CR-56，范围不变）**：① 7 条 UI 阈值按 Typora 0.9.98 实测校准（行高 1.6、代码 0.9em/14.4px、引用 4px/15px、粗体 700、编辑区上下 20/100、列表缩进 30px、状态栏 30px），每条附 0.9.98 选择器依据，S02 验收口径改为量取上下内边距；② 修 `pre code` 二次缩放（12.96→14.4px）、补 `==高亮==` 低饱和底色（饱和度 28%/18% ≤30%）；③ 修 G-03 判定缺陷——原以「含 ☐ 的行」计数 61 条，与 G-08「含 ☑ 的行」方向相反，打勾必使 G-03 变红（61→47），改锚定行尾状态单元格计数并增严（标记唯一 + 无重复条目）；④ 偏好面板 360×70vh 单列长卷 → 760×460 左 4 分类 + 右内容两列，开关改行式、输入行改固定标签列、控件补 `data-pref`、分类键盘可换页。**未改任何功能范围，7 条阈值只跟随实测不放宽** |
| **v1.46** | **2026-11-24** | **G-06 欠账清零（CR-57，范围不变）**：① 12 处非刻度间距收敛到既有 token（侧栏 6/10px → `--sp-panel-pad-y`/`--sp-btn-pad-x`，状态栏 2/6px → `--sp-actions-gap`/`--sp-actions-pad-x`），文件树与大纲 3 处 1px 行间隙按 0.9.98 连续行移除（行高实测仍 27.5px、相邻行间隙 0）；② 4 处裸色值清零（新增 `--bg-mask`；`StatusBar` 的 `--item-hover-bg` 从未定义、兜底裸 rgba 一直在生效，改引 `--bg-sidebar-hover`）；③ 补齐 CR-28 登记却未定义的 `--shadow-divider-bottom/top/right`（浅深各一套），移除 CR-46 已废弃的 `--ui-titlebar-h` 登记；④ 修规范 1.1 表与 tokens.css 三处值漂移（状态栏 26→30、内容区上 30→20、下 70→100）。**G-06 由 FAIL 转 PASS；未重取阈值、未放宽任何门禁，未改功能范围** |
| **v1.47** | **2026-11-24** | **数据不丢内核落地（CR-58，G-13 首批）**：① 唯一写盘出口改走 D-16 状态机（写 tmp → fsync 文件 → journal+fsync → `.bak` → rename → 目录 fsync → 删 journal），崩溃后磁盘上始终是旧完整版或新完整版；② 启动自检实现方案 5.1 的 1/2/3/8 步并在菜单构建前完成，全程写 `recovery.log`；③ W1～W6 注入点 + 仅环境变量触发的演练入口；④ 补 E-03「保存失败明确提示」与 E-02「外部变更三选一」两项前置能力；⑤ 实测修正「目录登记晚于写 tmp 导致 W1/W2 孤儿 tmp 清不掉」「演练未隔离应用数据目录」两处缺陷。**S-01 18 轮 0 半截 0 残留、S-03 五项全过、S-04 10/10；G-13 缺项由 9 降到 5 但仍 FAIL（S-02 需真实断电人工签字、S-05 无插件/AI 场景、S-06 与 UQ-07 冲突待裁决、S-07 依赖 R3 与 M-1、S-08 未排期），5.1 第 4～7 步与 M-1～M-10 明确挂账，未宣称通过** |
| **v1.48** | **2026-11-24** | **S-08 泄漏冒烟落地（CR-59，G-13 第二批）**：① 新增 `drill-s08.mjs`，真实桌面窗口 20 轮「打开 32 万字大文档 → `file-new` 关闭」，逐轮采工作集（口径同 collect-memory）/JS 堆/台账/对象 URL；② 四判据实采通过——基线 215.22 MB → 末轮 215.16 MB（-0.03%，预热后最大 +2.1%）、LIS 7/20 非单调、台账 remaining=0、对象 URL 0/0/0；③ M-8 首次真实接线：`useDocument.releaseDoc()` 在四条文档离开路径调 `dispose(旧 docId)`，台账导出仅 DEV 构建挂 window；④ 证据机械判定 + 曲线算术复算。**G-13 缺项 5→4 仍 FAIL（余 S-02/S-05/S-06/S-07）；台账 entries=0 与对象 URL 天然为 0 的局限已写入证据，待 M-1～M-4 落地后重跑，未宣称通过** |
| **v1.50** | **2026-11-24** | **S-06 恢复时延 spike（CR-61，ST-05/SQ-02 前置验证）**：① **A「runtime 自动重载」否掉**——杀渲染进程后 60 s 零恢复、无新渲染进程、Rust 壳存活；② **B「500 ms 心跳 + 2 s watchdog → reload()」成立**——10/10 恢复、10/10 真实按键成功；检测中位 1423 ms、reload→boot 1961 ms（重建渲染进程 1139 + JS 装载 821）、**ST-05 检测→可输入中位 2113 ms ≤ 3 s**；③ 登记口径差：用户感知中断中位 **3528 ms** 超 3 s（ST-05 从检测起算），**不改判据与目标值**；④ 修两个真缺陷（watchdog 须首心跳才武装、证据脚本 boot 判定跨进程错位）；⑤ 新增 `spike.rs`（仅 debug 编译）+ `drill-s06-spike.mjs` + 证据文件。**只做 spike，S-06 无证据、G-13 仍 FAIL** |
| **v1.82** | **2026-11-29** | **F-28 200 条评测集与评测器（CR-101，模型阈值 not-run）**：`tests/ai/eval/generate.mjs` 确定性生成 200 条虚构中英样本（六类任务、中 100/英 100），每条带锚点/目标语言/长度/结构断言；`eval-ai.mjs` 三模式（数据集校验 14/14、度量自测 6/6、真实模型流式评测），全量 200 条才判 pass/fail；临时 echo SSE 冒烟 `partial` 证明采集链路；本机无本地模型/密钥、192.168.20.130 模型端口未通，故四项阈值未跑，不以代理指标签字 |
| **v1.81** | **2026-11-29** | **F-29 重试退避与日志导出（CR-100，范围不变）**：重试默认 1 次（0～3），仅连接失败/超时/408/425/429/5xx 按 300/600/1200 ms 退避封顶 1500 ms；流式只在响应头前重试；日志按成功/失败筛选并导出 JSON 至下载目录，不含正文/密钥；失败无增量时清除空占位；真实窗口 15/15，503→200 两次请求、attempts=2、922 ms/首字 677 ms；中途断流不续传、不读 Retry-After、200 条评测集与 RAG/Agent 仍未做 |
| **v1.80** | **2026-11-29** | **F-29 请求治理（CR-99，范围不变）**：输入/输出单价（元/百万 token）估算费用；请求日志默认关闭、只记元数据、上限 100 条可清空；保存密钥记录端点并可一键清理系统凭据；重生成重新走逐次确认；真实窗口 11/11，费用 ¥0.006500、日志无密钥/正文、清理后 `ai_key_status=false`；自动重试退避、日志导出、未记录端点枚举、200 条评测集与 RAG/Agent 仍未做 |
| **v1.79** | **2026-11-29** | **F-29 流式输出（CR-98，范围不变）**：`ai_chat_stream` 以 SSE 解析 OpenAI 兼容流，Tauri Channel 逐段推 `delta`，前端边收边渲染；`done` 回传首字延迟/模型/token，无 usage 时估算并标注；非 SSE 服务降级一次增量；并发上限 2、90 s 超时、单次不重试；真实窗口 8/8，增量轨迹 0→2→7→10→17 字、首字 73 ms，密钥仍只存系统凭据库；`cargo check`/`pnpm build` 通过；费用估算、请求日志、重试退避、旧端点凭据清理仍未做 |
| **v1.78** | **2026-11-29** | **F-29 AI BYOK 接入（CR-97，范围不变）**：AI 面板默认关闭；端点/模型可配；Rust `reqwest` 请求、`keyring` 写 Windows 凭据管理器，前端不持密钥明文；`/models` 连接测试；逐次发送确认；六类模板 + 三种作用域；原文/建议并排，应用为可撤销事务、不自动写盘；网络失败保留正文并明示错误；本地记录可清空；真实窗口 7/7（本地假模型），`pnpm build`/`cargo check`/G-06 通过；未改门禁判据/阈值；F-28 200 条评测集、RAG/Agent 与流式仍未做 |
| **v1.77** | **2026-11-29** | **Mermaid 11.13 + 主题导入 + 导出完整性 + 拼写检查（CR-93～CR-96，范围不变）**：① 导出克隆实时 DOM 并内联 CSS/本地图片，9/9；② Mermaid 六类图预览、源码折叠、错误降级、导出 SVG，Worker 因无 DOM 改为类型/配平门禁、主线程 `mermaid.render`，7/7；③ Rust `import_theme_css` + Typora 选择器映射，用户自备 `.css` 只作用编辑区、切换不重启，11/11；④ WebView2 缺英文系统词典，改用 MIT 离线词表 Worker 装饰，中文不参与、开关即时、导出剔除，5/5；`pnpm build` 通过；未改任何门禁判据/阈值 |
| **v1.76** | **2026-11-29** | **UI-F02 六态 42/42 + UI-W03 默认开启（CR-92）**：7 类代表控件补 7 个 active、6 个 disabled、设置输入框 hover、自定义导出行选中，六态矩阵 100% 且每格与默认态有计算样式差异；浮动格式栏无记录时默认开启，开关关闭即时生效并可恢复默认；真实窗口 W03 6/6、F02 42/42，`pnpm build`/G-06 通过；UQ-06 默认态按用户本轮「你继续」对话授权留痕，不伪造手写签字 |
| **v1.75** | **2026-11-29** | **P-05 模板系统落地（CR-91，F-26，范围不变）**：模板以普通 `.md` 存应用配置目录，首次访问写入会议纪要/周报/技术方案；`list/save/import/export_template` 四命令，名称过滤路径与非法字符、1MB 上限；原生「编辑 → 插入模板…」打开 540px 面板，支持载入/插入/导入/导出/保存；插入追加到当前文档并交给编辑器序列化；Rust 2/2、真实窗口 5/5，`pnpm build`/G-06 通过 |
| **v1.74** | **2026-11-29** | **P-04 双链落地（CR-90，F-26，范围不变）**：Rust `workspace_links` 纯文件扫描 `[[...]]`，忽略行内/围栏 code，唯一文件名或相对路径解析，同名歧义不猜；前端侧栏「链接」视图展示反链/出链/未解析/SVG 关系图，点击可打开文档；`.md` 改名后旧名引用进入未解析并告警；Rust 3/3、真实窗口 6/6，`pnpm build`/G-06 通过 |
| **v1.73** | **2026-11-29** | **P-03 Git 面板写操作落地（CR-89，F-26，范围不变）**：Rust `git_status / git_stage / git_commit / git_pull / git_push`；前端状态列表、逐文件/全部暂存、只提交已暂存、`pull --ff-only`、push 与中文失败提示；临时仓库 + bare 远端真实窗口 **12/12 pass**，`pnpm build` 通过；未放宽任何门禁阈值 |
| **v1.72** | **2026-11-28** | **P-02 工作区全文检索落地（F-26，范围不变）**：Rust 倒排索引（CJK 二元组、ASCII 词、路径入索引）、磁盘索引 + 按 `mtime + size` 增量刷新、删除摘 postings；前端快速打开「文件 / 正文」双模式、命中行号/片段/选区定位；真实窗口 **5/5**、Rust 单测 **4/4**、`pnpm build`/G-06 通过；P-03 未开始，未放宽任何门禁阈值 |
| **v1.71** | **2026-11-28** | **右键菜单/恢复默认/加载门控落地（CR-86）**：W08 右键菜单 token 宽度行高 + 快捷键灰色右对齐；K10 偏好页脚唯一「恢复默认」（5 项核心状态 + 偏好键回归出厂）；F09 200ms 门控一行加载指示器；D-46 拒绝放宽 G-08 判据；真实窗口 3/3 pass，打勾 59→62/73；L06/F02/F08/K05 留独立 CR；G-08 仍 BLOCK |
| **v1.70** | **2026-11-28** | **UI-S08 窄窗自动折叠侧栏落地（CR-85）**：`useSidebar` 派生 `isNarrow`/`effectiveVisible`（断点 1200），Sidebar 渲染跟随、折叠去 1px 边框，App 菜单勾选同步；不写 localStorage，保留用户开合意图、拉宽自动恢复。真实窗口 18/18 PASS、三档截图；D-45 明确「正文宽不变」按 1200→1024 等值 + 强制展开反证判定，不改判据；打勾 58→59/73，G-08 仍 BLOCK |
| **v1.69** | **2026-11-27** | **恢复面板回到方案 B 原型布局（CR-82，纯视觉）**：图标头部 + `--bg-chrome` 信息卡 + 卡右竖排「恢复草稿 / 丢弃（danger 描边）」+ 页脚两个 quiet；标题 700；多草稿「用磁盘版本」逐卡落元信息下方、单草稿仍在页脚；data-* 钩子 / emit / token 数值 / 判据 / 打勾状态未改，真实窗口 42/42 PASS |
| **v1.67** | **2026-11-26** | **浮动工具栏与编辑区作用域主题注入（CR-80）**：W02/C06/C07 真实窗口实测打勾（55→58/73），W03 默认态 UQ-06 人工未签维持 ☐；新增编辑器 CSS 作用域注入 + 选中浮动工具栏 + 偏好三入口；判据/阈值未改，G-08 仍 BLOCK |
| **v1.66** | **2026-11-26** | **五项口径裁决（CR-79，范围不变）**：D-43——S01 探针误报修（沿用 G-06），H02/S04/T10 按 5.2 调整目标回写至 0.9.98 校准值（字重 700、段距 0.8em、h5/h6 同 1em），补 5.2 校准表 3 行；代码未动，打勾 51→55/73，S08 功能缺口维持 FAIL，G-08 仍 BLOCK |\n| **v1.65** | **2026-11-26** | **S0-1 校准第二批（CR-78，范围不变）**：真实窗口采集 + 静态扫描，22 条 UI 条目实测 pass 打勾（29→51/73），证据十字段落 `ui-s01-batch2.json`；5 条 fail（S01/H02/S04/T10/S08）与 17 条不可判条目如实保留，判据/阈值未动，G-08 仍 BLOCK（51/73） |
| **v1.64** | **2026-11-26** | **三个死菜单补齐 + 多窗口定向投递（CR-77，范围不变）**：自研全中文关于弹窗替代 Windows 上无反应的预定义项；新建窗口接 Rust `open_new_window`（label 承载语境、子窗口不参与草稿恢复）；F1 打开内置离线使用文档；菜单事件改 `emit_to_focused` 定向投递聚焦窗口，避免多窗口同时执行。Win32 原生菜单中文取证留档；关于弹窗图标入库前收敛 16px。未改菜单结构 / F/M/T 编号 / UI 判据与阈值；G-05/G-08/G-12 仍 BLOCK、G-13 仍 FAIL |
| **v1.63** | **2026-11-25** | **UI-W05 图标迁移 16px 落地（CR-76）**：D-41 执行闭环——10 处 14/15px 图标迁移 16px，校准脚本判定收紧（16px 100%，豁免按语义），真实窗口校准 15/15 pass，UI-W05 勾 ☑（28→29/73）；判据与阈值未动，G-08 仍 BLOCK（29/73） |
| **v1.62** | **2026-11-25** | **UI-W05 裁决登记（CR-75，范围不变）**：D-41——判据「16px 占比 100%」保留不降级，现存 14/15px 图标不动、迁移 16px 列入待办；W05 停问状态关闭、维持未勾（28/73 不变）；校准脚本 W05 补裁决注记。判据 / 阈值 / 打勾 / 代码均未动，G-08 仍 BLOCK（28/73） |
| **v1.61** | **2026-11-25** | **S0-1 校准第一批（CR-74，范围不变）**：真实窗口采集 + 静态扫描，14 条 UI 条目实测 pass 打勾（14→28/73），证据十字段落 `ui-s01-batch1.json`；修 `.footer-entry` 1px 透明边框残留；UI-W05 图标尺寸冲突停问待裁决。判据与阈值未动，G-08 仍 BLOCK（28/73） |
| **v1.60** | **2026-11-25** | **恢复面板逐卡动作组（CR-71）+ Esc 关闭与提示修正（CR-72）+ 表述合规修复（CR-73，范围不变）**：CR-71 修「用磁盘版本」只作用于首卡的多草稿真 BUG（逐卡生效、动作组横排垂直居中、页脚只留「稍后决定」）；CR-72 让 Esc 在恢复面板 / 冲突弹窗等同「稍后决定」、侧栏去掉过期「未实现」提示；CR-73 把四份基线文档的设计语言旧称按 0.3 词表改写为「卡片风 / 轻量卡片」（纯措辞），并按契约 7.3 第 6 步以 `--init-baseline --cr=CR-73` 重取基线留审计。data-* / emit / 门禁判据未动；G-05/G-08/G-12 仍 BLOCK、G-13 仍 FAIL |
| **v1.59** | **2026-11-25** | **CR-70 恢复条目卡改「推荐卡」同语言**：用户裁定冲突弹窗风格更好——草稿信息卡改 `--bg-selected` 底 + `--fg-selected` 强调描边，整卡即视觉重点；UI 规范 v1.10；verify-cr69/cr67 同步通过；G-05/G-12 仍 BLOCK、G-13 仍 FAIL |
| **v1.58** | **2026-11-25** | **CR-69 弹窗按钮唯一视觉重点分级**：用户「弹窗的按钮过多，没有重点，用户无法知道用哪一个」——恢复面板卡上只留主按钮、「丢弃」降级红色文字链接；冲突弹窗安全项加「推荐」徽标与强调描边、破坏项去红描边只留红字；UI 规范 v1.9 登记「唯一视觉重点规则」。钩子 / emit / S-04 行为全不变（D-40）；verify-cr69 真实窗口实测通过；G-05/G-12 仍 BLOCK、G-13 仍 FAIL |
| **v1.57** | **2026-11-25** | **CR-68 状态栏插件贡献与文档信息分离（走查 BUG 修复）**：真实窗口 16 区域走查（16 截图 + console 零报错）确认唯一真 BUG——样例插件常驻文本顶掉状态栏文档信息（文件名/未保存/缩放/无标题不可见、字数重复两次）；修复为插件独立 `.status-plugin` 字段，note 只承载 notice + 文档信息。真实窗口复验 verify-cr68 12/12（文件名/缩放 120%/无标题/插件字段实测）；排除假 BUG 两项（状态栏自动隐藏系设计、遮罩层级像素实测正常）。同步 verify-cr66 旧断言；G-05/G-12 仍 BLOCK、G-13 仍 FAIL |
| **v1.56** | **2026-11-25** | **CR-67 模态「卡片风」重做**：用户反馈弹窗「不好用，难看」——三方案设计稿（轻量卡片 / 卡片风 / 原生系统风）交人类选定方案 B 后全量落地：遮罩浅 0.4 / 深 .55、卡片 14px 圆角 + `--shadow-modal`、图标头部 40/20、条目信息卡、按钮 32px/8px 竖排贴卡、偏好设置与 QuickOpen 同语言；UI 规范 v1.8 + 7 个新 token。真实窗口几何居中 δX=0 / δY=0.008px、双主题 2x 截图复验；新增 D-39 定「设计稿先选方向再动手」。data-* / emit / 四级按钮语义 / 门禁判据全未动；G-05/G-12 仍 BLOCK、G-13 仍 FAIL |
| **v1.55** | **2026-11-25** | **CR-66 F-25 插件运行时内核**：用户「你继续功能开发吧」，L1 全关后按 PRD Must 选 L2 地基。新增纯前端 Worker 沙箱（无 DOM/Tauri 直访、受限消息 API）+ 默认零权限网关（逐项授权/撤销）+ watchdog 死循环隔离 + 状态栏/命令贡献点 + 4 内置样例插件；接 M-8 台账、Worker 独立 chunk 不进首屏。真实窗口三路径全过（正常/权限拒绝/崩溃隔离且编辑区仍输入）；新增 D-38 定优先级。未改任何门禁判据、F-26/F-27 仍未开始、S-05 仍无 pass、G-05/G-12 仍 BLOCK、G-13 仍 FAIL |
| **v1.54** | **2026-11-25** | **CR-65 R3 按人类对话授权采纳推荐方案 A**：用户「你都选择默认的 / 推荐的」——C-20 停问+留痕已由 CR-63 决策卡满足，方案 A 双处标「默认降级 / 推荐」，据此采纳并如实留痕（来源=对话、签字栏留空不伪造）。V1.0 不含虚拟滚动、M-1 延至阶段 2（编号与需求保留），R3 在 V1.0 不成立、S-07 记 N/A 不出 pass 证据；同步 gate-state R3 blocker 描述（不动 approved/exit）、9 章阶段范围与 12 章阶段表；新增 D-37。**G-05 stage0 仍人类审批、G-13 仍 FAIL、G-12 仍 BLOCK，未改任何门禁判据/阈值/S 编号/[目标] 数值，S-02 断电仍待真人真机** |
| **v1.53** | **2026-11-25** | **CR-64 模态统一布局规范**：UI 规范新增 3.1 与 6 个 token，按规范重做恢复 / 冲突面板（padding 24px、标题 16px、四级按钮）；真实窗口几何 δX=0 / δY=0.008px + 2 倍放大浅深双主题截图目测无偏移；新增 D-36，**不打勾、不改判据**，G-12 仍 BLOCK |
| **v1.52** | **2026-11-25** | **CR-63 剩余三项按裁决分路收口（不伪造通过）**：① S-05 真实窗口采集长任务（正向对照 180 ms 阻塞被捕获，证明观察器有效）+ 图床上传器故障 0 个 >100 ms、输入接受，插件/AI/索引三类无被测对象记 uncovered，不出 S-05.json；② S-02 备演练指引/空白签字页/证据骨架/未签拒绝生成器，未签时 exit=3 拒绝且未生成 S-02.json；③ S-07 出 R3 签字决策卡（方案 A/B/C 对 S-07/M-1/G-05 的后果），待人类签字。新增 D-35；**G-13 仍 FAIL 缺 S-02/S-05/S-07**，未改任何判据/阈值/目标值 |
| **v1.51** | **2026-11-25** | **CR-62 S-06 实现落地**：① 崩溃守卫改走原生 `ProcessFailed` 事件（两类致命 kind + 50 ms 延后 reload + 卡顿不重载），ST-05 检测→重载 53–72 ms；② 草稿区复用 4.2 原子状态机、全文+元数据、7 天 TTL、docId 白名单；③ 写入沿用 30 s / 500 字不新增数值，三类补写点，偏好开关默认开启；④ 恢复面板四候选、只放回编辑器不自动写盘。**10 轮实测 ST-05 中位 868 ms / 最大 916 ms（≤3 s），10/10 完整恢复 + 残留 0**；字符口径已区分（磁盘 md 329074 vs 编辑器纯文本 250682 vs 恢复后 251282）；端到端中断中位 3.84 s 超 3 s 如实登记、不改判据。**dev 实测，release 未复测；G-13 仍 FAIL（S-02/S-05/S-07）** |
| **v1.49** | **2026-11-24** | **S-06 裁决（CR-60，不含实现）**：① 纠正「S-06 与 UQ-07 冲突」误记——UQ-07 只约束正常关闭后的撤销栈（不恢复历史 + 一次性提示），S-06 属 FD-02 渲染进程崩溃恢复，作用域与对象均不同，该条自此不再作为 S-06 阻塞项；② 新增 D-34 定草稿 6 条（默认开启 + 偏好可关、写入时机沿用 4.4 的 30 s·500 字不新增数值、全文 + 元数据不存差异、复用 4.2 原子写、未处理保留 7 天、确认前不写盘且恢复后撤销栈重置）；③ 方案 5.1 补「草稿区写入口径」、4.4/5.1/5.4 同步、SQ-03 关闭、SQ-02 补 spike 前置、修 E-15 证据列笔误；④ **ST-05 ≤3 s 不预设达标**：wry 0.57.2 / tauri 2.12.5 未封装 WebView2 `ProcessFailed`，须先 spike「自动重载」与「心跳 watchdog」两条路径。**本批只裁决与登记、不改代码，S-06 仍无证据、G-13 仍 FAIL** |
| **v1.43** | **2026-11-24** | **G-09 Round-Trip 判定升级（CR-54，只增严不放宽）**：在原「文本归一」基础上增加**结构签名等价**判据（parse 原始 md 与 parse 序列化 md 的块类型/嵌套/块文本/行内标记/href/src 必须一致），结构不等价一律计失败、白名单不得单独放行；新增 W6～W12 并逐条留痕；23 处历史差异归因 17 条文本白名单 + 6 条结构等价，0 条内容增删。样本集 100 条与 F-08 验收标准不变 |
| **v1.42** | **2026-11-24** | **重项与收口批（CR-53，范围不变）**：T-011 Pandoc 导入（格式白名单、无 shell 独立 argv、无 Pandoc 禁用+安装指引）、T-015 自定义导出条目（偏好增删排序/命令与输出文件名、运行时同步原生子菜单）、功能清单 69 条收口标记 + C-02 标注 1.14+ 新增项、图床端到端复验。范围仅补缺口与状态收口，未删改 T 编号、未放宽任何阈值 |
| **v1.41** | **2026-11-24** | **图床批（CR-52，范围不变）**：T-071 图床上传落地——默认关闭；PicGo/PicList Core（`picgo upload`）与自定义可执行文件 + argv 模板两条入口；先本地落盘保底，上传成功插入远程 URL，失败回退本地引用并提示；Rust `upload_image` 无 shell、白名单校验、canonicalize 防越界、20 秒超时、仅接受 http(s) URL；右键插入与粘贴/拖入收归 `useImageUpload`。CR-52 **23/23 PASS**（真实 Tauri 桌面 + 真实上传器夹具），关键回归 cr51/cr49/cr48/cr43/cr37/cr42/cr50 全 PASS（cr50 偶发竞态重跑通过），`pnpm build`/`cargo check` 通过；同步 cr43/cr49/cr51/cr42 旧断言，**未放宽任何阈值** |
| **v1.40** | **2026-11-24** | **功能清单中项批（CR-51，范围不变）**：T-017 导出后动作 + 自定义目录、T-018 YAML frontmatter 覆盖（默认关白名单）、T-069 图片尺寸/根目录/网络图下载、T-070 视频嵌入安全模式（默认不信任、不注入 DOM）。CR-51 **30/30**、关键回归 cr49/cr48/cr43/cr37/cr36 全 PASS（cr50 偶发竞态重跑通过）、`pnpm build`/`cargo check` 通过；基线按 CR-51 重取，**未放宽任何阈值** |
| **v1.38** | **2026-11-23** | **右键菜单补「插入」组（CR-49，范围不变）**：新增「插入」二级子菜单（图片/表格/链接 3 项）；表格经 `insertTable` 用 gfm 节点装配 3×3；图片经隐藏 file input + `save_image_file` 落盘 assets/ 后插入相对路径 image 节点；链接复用 fmt-link。CR-49 **18/18**、回归 cr23~cr44 全 PASS（cr45 起按用户指令终止 dev 实例，其余沿用上次证据）、`pnpm build`/`vue-tsc` 通过；基线按 CR-49 重取，**未放宽任何阈值** |
| **v1.36** | **2026-11-23** | **原生标题栏文件名 + 侧栏去过度颜色（CR-47，范围不变）**：标题栏 watch 文件名/脏标记实时联动（`* 文件名`），capabilities 补 `allow-set-title`；侧栏 tab/大纲条目/文件树文字统一正文黑，删除蓝色选中文字与多级灰阶（层级靠字重）。CR-47 **8/8**、回归全量 PASS、`pnpm build`/`vue-tsc` 通过；基线按 CR-47 重取，**未放宽任何阈值** |
| **v1.35** | **2026-11-23** | **删除 DOM 标题栏（CR-46，范围不变）**：移除 `TitleBar.vue`（窗口拖拽/控制由原生标题栏承担，文件名走状态栏）；`.app` 骨架三行→两行，编辑区顶到内容区顶；tokens 删 `--ui-titlebar-h`。CR-46 **7/7**、回归全量 PASS（五脚本旧断言同步）、`pnpm build`/`vue-tsc` 通过；基线按 CR-46 重取，**未放宽任何阈值** |
| **v1.34** | **2026-11-23** | **Git diff 状态栏常驻化（CR-45，范围不变）**：移除侧栏第三标签「Git」回归两 tab；StatusBar 常驻 Git 统计字段（非仓库不渲染、无改动淡色、有改动 +N -M）点击 toggle 浮层；新增 GitDiffPopup 浮层（点外部收起）；useGitDiff 改共享 store（防抖不再依赖标签可见、非仓库结论按路径缓存、stats 行数聚合）。CR-45 **11/11**、回归全量 PASS（五脚本旧断言按 CR-45 口径同步）、`pnpm build`/`vue-tsc`/`cargo check` 通过；基线按 CR-45 重取，**未放宽任何阈值** |
| **v1.33** | **2026-11-23** | **Git diff 视图（CR-44，范围不变，P-03 只读子集先行）**：侧栏第三标签「Git」+ unified 单栏 diff（三种行样式，无词级/折叠——v1.3 简约化裁决）；Rust 只读 `git_head_text`（quotepath/超时/防穿越）；jsdiff 行级 + 相似度守卫 + 过大跳过；编辑器内存文本防抖进 diff；Ctrl+Shift+G 前端接管；MilkdownInner emit 双通道修正。CR-44 **15/15**（真实磁盘临时 git 仓库）、设计预验证 3 项（fixture 11/11、jsdiff 性能、CDP 6/6）、回归全量 PASS、`pnpm build`/`vue-tsc`/`cargo check` 通过；基线按 CR-44 重取，**未放宽任何阈值** |
| **v1.32** | **2026-11-23** | **粘贴图片落盘（CR-43，范围不变）**：paste 拦截图片→`save_image_file` 落盘文档同目录 `assets/`（文件名白名单防穿越）→插入 image 节点相对链接；未保存文档提示先保存。CR-43 **6/6**（含磁盘断言）、回归全量 PASS、`pnpm build`/`vue-tsc`/`cargo check` 通过；基线按 CR-43 重取，**未放宽任何阈值** |
| **v1.31** | **2026-11-23** | **只读+快捷键批（CR-42，范围不变）**：只读模式（偏好开关→editable prop 链→view.setProps 接管，重启保持，只读链接 open_external 打开）；视图菜单文件树 Ctrl+Shift+3/大纲 Ctrl+Shift+1（Articles 不适用）；完成《开源同类编辑器优势调研》需求输入。CR-42 **10/10**、回归全量 PASS、`pnpm build`/`vue-tsc`/`cargo check` 通过；基线按 CR-42 重取，**未放宽任何阈值** |
| **v1.30** | **2026-11-23** | **GitHub Alert 批（CR-41，范围不变）**：decoration 插件五型渲染（GitHub 配色 token + color-mix 底色）、段落菜单五型转换、`\[!TYPE]` 转义还原保 Round-Trip、fixture 五型文档。CR-41 **7/7**、回归 **176 项全 PASS**、`pnpm build`/`vue-tsc`/`cargo check` 通过；基线按 CR-41 重取，**未放宽任何阈值** |
| **v1.29** | **2026-11-23** | **编辑体验批（CR-40，范围不变）**：默认复制=富文本（text/html 语义 HTML 无主题样式 + text/plain 兜底）；智能粘贴按 schema 解析 HTML（h1→标题、strong→加粗，Word/网页清洗为 Markdown）；选区语义补 Ctrl+E 样式范围与 Ctrl+Shift+D 删词（菜单新增两项）。CR-40 **9/9**、回归全量 PASS、`pnpm build`/`vue-tsc`/`cargo check` 通过；基线按 CR-40 重取，**未放宽任何阈值** |
| **v1.28** | **2026-11-23** | **删除阴影晕染特效（CR-39，范围不变）**：四处柔和阴影分界（标题栏下/状态栏上/侧栏右缘/侧栏底栏上）改 1px `--divider-soft` 细线，`--shadow-divider-*` token 全删；选中行抬升 `--shadow-panel` 保留；verify-cr28/ui-cr21/cr29 断言同步。CR-39 **8/8**、回归 **157 项全 PASS**、`pnpm build`/`vue-tsc` 通过；基线按 CR-39 重取，**未放宽任何阈值** |
| **v1.27** | **2026-11-23** | **侧栏头部加高与标签去药丸（CR-38，范围不变）**：头部 36→44px；「文件/大纲」标签去药丸轨道（容器底色/圆角/投影全删），两枚 tab `flex:1 1 0` 各占一半铺满头部，选中态柔和底色+加粗无 box-shadow；tab 文字 flex 居中（垂直偏差 0px）。CR-38 **6/6**、回归 **145 项全 PASS**、`pnpm build`/`vue-tsc` 通过；基线按 CR-38 重取，**未放宽任何阈值** |
| **v1.26** | **2026-11-23** | **导出增强第一批（CR-37，范围不变）**：新建导出底座（ProseMirror doc → 独立 HTML 原子落盘）+ 文件菜单「导出」子菜单；T-014 覆盖上次导出（记忆路径一键重写）；T-017 默认导出目录两模式（上次/同文档，偏好面板第五组）；后端 `pick_export_path`。T-015/T-018 重型项拆后续。CR-37 **7/7**、回归 **131 项全 PASS**、`pnpm build`/`vue-tsc`/`cargo check` 通过；基线按 CR-37 重取，**未放宽任何阈值** |
| **v1.25** | **2026-11-23** | **偏好设置中心（CR-36，范围不变）**：`PreferencesModal.vue` 模态四组偏好（主题/自动保存/Ctrl+滚轮缩放/侧栏默认视图）全部只接已有能力；`file-preferences` 占位提示移除；`useSidebar` 新增 `setSidebarDefaultView`；自动保存可关（`xinfeimd-autosave`）。CR-36 **7/7**、既有回归 **131 项全 PASS**、`pnpm build`/`vue-tsc` 通过；基线按 CR-36 重取，**未放宽任何阈值** |
| **v1.24** | **2026-11-23** | **缩放快捷键批次（CR-35，范围不变）**：T-054 由缺失转已覆盖——`zoomReset` 新增、缩放持久化（`xinfeimd-zoom`）、Ctrl+Shift+0/=/- 与无 Shift 变体前端接管（阻止 WebView2 默认页面缩放键）、原生菜单缩放三项改无加速器（D-27）、Ctrl+滚轮接偏好开关（UI 由 CR-36 接入）。CR-35 **8/8**、既有回归全量 PASS、`pnpm build`/`vue-tsc`/`cargo check` 通过；基线按 CR-35 重取，**未放宽任何阈值** |
| **v1.23** | **2026-11-23** | **阶段 1 收尾（CR-34，范围不变）**：① T-023 编辑器右键菜单 7 项剪贴板簇（新增 `copyAsPlainText`，源码模式保留原生菜单）；② T-052 源码模式滚动专项验证抓到真缺陷（textarea 不撑高致滚动恢复失效），修复为 autosize 三路径重算，往返 0.5→0.5→0.5；③ 功能清单 T-023 校准为已覆盖。CR-34 **9/9**、既有回归 **122/122**、`pnpm build`/`vue-tsc` 通过；基线按 CR-34 重取，**未放宽任何阈值** |
| **v1.22** | **2026-11-23** | **侧栏头部去冗余（CR-33，范围不变）**：用户指出头部「叉」与「打开文件夹」图标多余。删除 `Sidebar.vue` 头部整个图标区及 `treePanel`/`openFolder`/`defineExpose` 转发链路，头部只留「文件/大纲」两个 tab；侧栏开合唯一走「视图」菜单，「打开文件夹」唯一走「文件→打开文件夹」原生菜单项（新增 `Ctrl+Shift+O`）+ 空状态文字 CTA；标签轨道头部水平居中（几何偏差 0px）；顺带删除后端死代码 `open_folder_list`。新增 D-33「侧栏头部零图标与入口唯一归属」（废止 D-31/D-32 中头部图标相关表述）。真实桌面窗口 CDP 验证通过、既有回归全量 PASS、`pnpm build`/`vue-tsc`/`cargo check` 通过；门禁基线按 CR-33 重取，**未放宽任何阈值** |
| **v1.21** | **2026-11-23** | **侧栏视觉打磨（CR-32，范围不变）**：用户反馈「文件和大纲区域不顺眼」。标签药丸紧凑靠左（不再各占半宽）、行色块左右收进 8px 不贴边、大纲标题层级四档字色字重（缩进步长 14px）、文件/大纲空状态统一图标+主文案+引导体系且文件空状态加文字按钮 CTA（D-32 修订 D-31）、`file-notice` 弱化。CR-31 **6/6**、既有回归 **114/114**、`pnpm build` 通过；门禁基线按 CR-32 重取，**未放宽任何阈值** |
| **v1.20** | **2026-11-23** | **侧栏文件/大纲面板减法（CR-31，范围不变）**：用户反馈「文件和大纲的布局不行，功能做复杂了」。删除文件列表/文件树双视图切换与 `FileListPanel.vue`，文件视图只保留树（T-048/T-050 能力不变）；「打开文件夹」上移为侧栏头部 22px 小图标（Typora「+」模式）；文件树/大纲紧凑行圆角 10px→6px；空状态垂直居中。新增 D-31「侧栏面板减法边界」；`useSidebar` 移除 `fileStyle` 状态。真实桌面窗口 CDP **6/6 PASS**、既有回归 **107/107 PASS**、`pnpm build` 通过；门禁基线按 CR-31 重取，**未放宽任何阈值** |
| **v1.19** | **2026-11-23** | **文件树键盘导航 + 右键菜单（CR-30，范围不变）**：继续补齐阶段 1 的 T-050。`FileTreeNode` 加 `data-tree-row` 与右键事件；`FileTreePanel` 实现方向键/Home/End 焦点导航、左右折叠、Delete 菜单、右键 5 项（新建文件/文件夹、重命名、复制路径、删除），新建/重命名走内联表单；后端新增 `rescan_folder_tree`/`create_file_entry`/`rename_file_entry`/`trash_file_entry` 四命令（路径白名单校验，删除走 `trash` crate 回收站 + 二次确认），操作后整树重扫；新增 `xinfeimd:tree-load` 自动化加载入口；顺带校准 T-004/T-007/T-052 滞后状态。新增依赖 `trash 5.2.3`。真实 Tauri 桌面窗口 **16/16 PASS**（含真实键盘导航、剪贴板、新建/重命名落盘、回收站删除、视图同步）、既有回归 **92/92 PASS**，`pnpm build` 与 `cargo check` 通过。按契约 7.3 走完 6 步并重取基线；**未改 L1/L2/L3 范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，未放宽阈值** |
| **v1.18** | **2026-11-22** | **窗口控制按钮去重（CR-29，范围不变）**：用户指出「两个最小最大化和关闭，这样设计感觉不好吧」。核对确认系统装饰默认开启、`TitleBar.vue` 又自绘同一组按钮，真实窗口两套并存；按用户选择「只留系统原生」，删除自绘 `title-controls`/`win-btn`/`winAction`/`getCurrentWindow` 及对应样式，标题栏只留文件名拖拽区。24px 高度、`data-tauri-drag-region` 与 CR-28 分界阴影不变，系统装饰与原生菜单不动；新增 `scripts/verify-cr29.mjs`，同步把 `verify-cr28.mjs` 的空工作区前置条件改为 SKIP。真实 Tauri 桌面窗口 **12/12 PASS**、既有回归 **67/67 PASS**、CR-28 **12/12 PASS**、`pnpm build` 通过。按契约 7.3 走完 6 步并重取基线；**未改 L1/L2/L3 范围、F/M/T 编号、UI 度量数值、11 条验收与阶段排期，未放宽阈值** |
| **v1.17** | **2026-11-22** | **分区柔和化（CR-28，范围不变）**：用户反馈「整体使用体验不是很好，菜单下方的页面 UI 布局不够圆润」，经确认取「中度圆润 + 侧栏与编辑区」。四处 1px 硬分隔线（标题栏下/底栏上/侧栏右缘/侧栏底栏上）改为分界阴影；文件列表/树/大纲选中行 `inset` accent 硬竖条改为抬升阴影、行圆角放大至 10px；标签药丸容器同步放大。新增 5 个 chrome token（浅/深两套）于 `src/styles/tokens.css`，新增 `scripts/verify-cr28.mjs`。正文 `--radius-content:0px`/代码块 6px/标题栏 24px/底栏 30px/侧栏宽度逻辑与原生菜单（DOM 工具区=0）均不变；不引入卡片化。真实 Tauri 桌面窗口 **14/14 PASS**、既有回归 **67/67 PASS**、`pnpm build` 通过。按契约 7.3 走完 6 步并重取基线；**未改 L1/L2/L3 范围、F/M/T 编号、正文排版度量、11 条验收与阶段排期，未放宽阈值** |
| **v1.16** | **2026-11-22** | **功能补齐首批（CR-27，范围不变）**：用户裁决「先把功能补齐」。调研确认代码缺口后落地阶段 1 四项：① T-023 `Ctrl+Shift+V` 粘贴为纯文本；② T-022 复制为 Markdown/HTML；③ T-026 选区命令 `Ctrl+L/D/E`（选行/词/段，覆盖浏览器默认键）；④ T-027 跳转 `Ctrl+Home/End`。`useEditorCommands` 扩 8 方法、`App.vue` 加 8 dispatch case + 6 全局键绑定、Rust 编辑菜单加 8 个无加速器项（D-27 单一归属口径，避免双触发）。真实桌面窗口 **14/14 PASS**（含真实键盘与剪贴板权限授予后验证），既有回归 **53/53 PASS**，`pnpm build` + `cargo check` 通过。文件树键盘导航（T-050）延后下一批。按契约 7.3 走完 6 步并重取基线；未改范围、编号、UI 度量与阈值 |
| **v1.15** | **2026-11-22** | **顶部菜单回归 Typora 原生（CR-26，范围不变）**：用户明确「Typora 全部复刻模仿就行，页面 UI 布局等都模仿」并指出「菜单的位置都不对」。核对发现两套菜单并存——Rust `build_menu` 原生菜单（7 分组 49 项，窗口顶部）与 CR-21 误加的 DOM 假菜单（挤在标题栏里）。按 Typora 原样移除 DOM 假菜单：`TitleBar.vue` 只留文件名 + 窗口按钮，`App.vue` 移除 `@menu`，删除 `MenuBar.vue`；验证脚本菜单断言改为「DOM 顶部工具区元素数=0」。实测桌面窗口 **18/18 PASS**、CR-21 **10/10**、CR-23 14/14、布局 11/11、CR-24 12/12，`pnpm build` 通过。原生菜单 49 id 与 dispatchMenu 49 case 一一对应无功能丢失。按契约 7.3 走完 6 步并重取基线；未改范围、编号、UI 度量与阈值 |
| **v1.14** | **2026-11-22** | **验证载体纠正（CR-25，范围不变）**：用户指出验证总用浏览器而非桌面软件。以 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 启动 `pnpm tauri dev`，新增 `scripts/verify-tauri-window.mjs` 直连真实 Tauri 桌面窗口 WebView2 的 CDP（不启动浏览器），实测 **18/18 PASS**：桌面身份、编辑器实例、Alt+↑/↓、撤销、上下边界、状态栏跟随、Tauri IPC、原生菜单事件往返（侧栏显隐真实改变）、状态恢复、无未接线告警。首次覆盖 CR-24 遗留的真实 Tauri WebView2 与原生菜单 IPC 复核。**生产代码零改动**；真实物理原生菜单点击仍需人工复核。按契约 7.3 走完 6 步并重取基线；未改范围、编号、UI 数值与阈值 |
| **v1.13** | **2026-11-22** | **编辑器实例缺陷修复（CR-24，范围不变）**：用户要求「运行试试」，用 headed Edge + CDP Input 在真实挂载的 ProseMirror 上复测 CR-23 headless 未覆盖的命令链，暴露并修复两个既有缺陷：① `customMarksPlugin` 漏注册 `$markSchema`/`$remark` 返回的 ctx（`Context "underline"/"customMarksRemark" not found`），致 `editor.create()` reject、`get()` 恒 null、**全环境编辑命令失效**（此前误判为 headless 限制），改为整体展开二元组；② `moveSiblingBlock` 顶层 `depth=1` 时 `before(0)` 抛错，改 `parentStart=0` + `tr.mapping`。真实渲染窗口 CDP **12/12 PASS**（编辑器实例可用 + console.error 清零 + Alt+↑/↓ + 撤销 + 边界 + 状态栏），CR-23 headless 14/14、CR-21 14/14、CR-20 布局 11/11 回归全过，`pnpm build` 通过。按契约 7.3 走完 6 步并重取基线；**未改 L1/L2/L3 范围、F/M/T 编号、UI 数值、11 条验收与阶段排期，未放宽阈值** |

### 0.5 15 段标准结构索引（本版保留 v0.2 章节编号以兼容既有引用，逐段给出落点）

| # | 标准段落 | 本文落点 | 状态 |
|---|---|---|---|
| 1 | 文档信息 | 文首表格 + 0.4 变更记录 | 齐全 |
| 2 | 背景与目标 | 第 1 章、2.1 | 齐全 |
| 3 | 名词术语 | 2.3 范围层次 + 4.10/4.11 术语 | 齐全 |
| 4 | 需求范围（含/不含） | 2.1、2.2、2.4、第 3 章、第 5 章 | 齐全 |
| 5 | 方案对比与选型说明 | 第 12 章（3 组方案 + 演进路径与触发条件） | 齐全 |
| 6 | 用户角色 | 1.2、第 13 章 | 齐全 |
| 7 | 功能需求 | 第 4 章（F-01～F-31，逐卡验收） | 齐全 |
| 8 | 非功能需求 | 第 6 章（M-1～M-10）、第 7 章、第 8 章 | 齐全 |
| 9 | 业务流程与状态流转 | 第 14 章 | 齐全 |
| 10 | 数据与埋点 | 第 15 章（指标口径与最小看板） | 齐全 |
| 11 | 权限与安全 | 第 16 章（插件权限矩阵、AI 出域授权、密钥） | 齐全 |
| 12 | 异常处理清单 | 第 17 章 | 齐全 |
| 13 | 上线计划、依赖与上线后验证 | 第 9 章、第 18 章、第 10 章 | 齐全 |
| 14 | 风险与遗留问题 | 第 11 章（R1～R20 量化登记册） | 齐全 |
| 15 | 附录 | 第 19 章（RTM、RICE、评审自查、合规声明、资料来源） | 齐全 |

> **输出分层判定**：本需求信息充足（v0.2 基线 + 功能清单 + 差距分析 + 用户明确的范围指令），且涉及范围变更、AI 功能与权限安全，属复杂需求，**直接出 15 段完整版**，不再先出精简版。

---

## 1. 产品概述

### 1.1 一句话定位

xinfeimd 是一款**本地优先、纯 Markdown 文件、所见即所得（即时渲染）**的桌面编辑器：功能与手感 100% 对齐 Typora，在内存占用、大文档流畅度、文件管理能力上明显优于 Typora，并在此之上提供**可扩展的官方插件体系**与**默认离线、用户自带模型的 AI 辅助能力**。

### 1.2 目标用户

- Markdown 日常写作者：笔记、技术文档、博客、论文、公众号稿件
- 从 Typora 迁移的用户（核心人群）：要求零学习成本、原有主题可复用、快捷键一致
- 开发者：要求文件不被私有格式锁定，可与 VSCode / Git / 其他 md 工具自由互通
- 效率型用户（本次新增）：希望通过插件扩展工作流（图床、全文检索、Git、双链），并通过 AI 降低改写、翻译、摘要成本，但**不接受文档内容被动上传**

### 1.3 核心价值（优先级排序，不可倒置）

1. **数据安全与开放**：永远只读写标准 `.md` 文件；AI 与插件不得绕过同一条落盘通道
2. **手感与功能完整对标**：即时渲染、标记自动隐藏、光标行为自然，Typora 已有功能逐项关闭
3. **低内存、高流畅**：同场景内存显著低于 Typora，万字长文不卡顿；扩展能力开启后仍不劣化
4. **可扩展与智能化（本次新增）**：官方插件 + 可插拔 AI，但**默认离线、默认最小权限、默认不自动写盘**
5. **轻量**：安装包小、冷启动快；插件与 AI 代码不进首屏包
6. **开源免费**：Apache-2.0 协议，核心功能永久免费

---

## 2. 目标、非目标与范围层次

### 2.1 本期目标（V1.0 必须达成）

- **L1｜100% 覆盖 Typora 0.9.98 已有的全部功能**：即时渲染、全语法、表格、公式、图表、主题、全格式导入导出、快捷键、编辑辅助与偏好设置；不以「高频」为由删减；逐项映射 `docs/Typora功能清单.md` 的 T-xxx 条目，V1.0 关闭全部对标点（0.9.98 不具备的 1.10～1.14 新增功能按 CR-10 / D-19 显式标注移出对标分母，不计入 100% 覆盖要求）
- **L2｜插件体系最小完整集**：插件运行时与 SDK（沙箱、权限、贡献点）+ 首批 6 个官方插件全部可验收
- **L3｜AI 基础能力最小完整集**：续写/改写/翻译/摘要/大纲/解释 + 模型可插拔与出域授权，通过 4.12 六模块专项验收
- 同机器、同文档场景下，内存占用与冷启动速度优于 Typora（口径见第 6 章）；**插件与 AI 开启后内存劣化 ≤10%**
- 具备完整的本地文件工作区能力：打开文件夹、文件树、多标签、自动保存
- 建立可回归的性能基准与 Markdown 往返（Round-Trip）测试体系

### 2.2 非目标（Won't，V1.0 明确不做；显式列出防止范围蔓延）

| 不做的事 | 理由 | 重新考虑的条件 |
|---|---|---|
| 私有库/数据库式文档管理 | 违背纯文件、本地优先原则 | 永不做；双链与全文索引基于文件扫描与磁盘索引实现 |
| 强制云同步、**账号体系**、强制联网 | 增加复杂度与隐私风险 | 永不做强制项；AI/图床均为用户显式配置的可选能力，默认离线 |
| 实时多人协同 | 单机写作产品不需要 | 有明确社区需求且插件体系成熟后单独立项 |
| 移动端 | Tauri Mobile 成熟度与精力限制 | V1.0 稳定后单独立项 |
| 内置收费功能 / 订阅 / 付费墙 | 开源定位 | 仅保留未来「高级插件市场」的可能性，核心永不收费 |
| 自研 Markdown 解析器 | 重复造轮子且风险高 | 仅当 Milkdown 无法满足 Round-Trip 与光标手感时评估替换内核 |
| 内置任何第三方模型权重、API 密钥或官方主题/图标/Logo 资产 | 授权、体积与合规风险 | 永不做；模型由用户 BYOK 或本地部署，主题由用户自备 |
| 强制遥测上报 | 隐私与本地优先 | 永不做；埋点仅本地存储、可关闭、可清空、可导出 |

> 与 v0.2 的差异：原「V1.0 之后以独立可选插件形式评估」的云同步表述收紧为「不做账号体系」；AI 与图床不再列为非目标或后置，已按 D-2/D-6 转入正式范围。

### 2.3 范围层次定义（名词口径）

| 层次 | 名称 | 定义 | 验收门槛 |
|---|---|---|---|
| **L1** | 对标层 | Typora 0.9.98 已有功能全集，唯一依据为 `docs/Typora功能清单.md`（T-001～T-073 中 0.9.98 具备的条目及实测补录项；0.9.98 不具备的条目按 CR-10 / D-19 显式标注移出，不计入分母） | 清单 100% 关闭，V1.0 硬门槛 |
| **L2** | 扩展层 | 自研插件运行时 + 官方插件集 + （V1.1）第三方生态市场 | F-25/F-26 全绿，插件崩溃不拖垮编辑器 |
| **L3** | 智能层 | 默认离线的 AI 辅助能力（基础 → RAG → Agent 三阶段），模型由用户自带或本地部署 | 4.12 六模块专项全达标 |

**裁决序（冲突时由高到低）**：数据安全与质量红线 > L1 功能对齐 > 阶段 0 退出条件 > 需求基线正确性 > L2/L3 功能 > 性能与体验增强 > 排期。

### 2.4 原「V1.0 后置」7 项去向（本次变更，全部有明确归属，不允许默默砍掉）

| 原后置项 | v1.0 归属 | 目标版本 | 对应需求 |
|---|---|---|---|
| 图床上传 | **纳入 V1.0**，官方插件 P-01 | V1.0 | F-17、F-26 |
| 双链与反向链接、关系图谱 | **纳入 V1.0**，官方插件 P-04（纯文件扫描） | V1.0 | F-26 |
| 工作区全文检索（倒排索引） | **纳入 V1.0**，官方插件 P-02 | V1.0 | F-26 |
| Git 轻量面板 | **纳入 V1.0**，官方插件 P-03 | V1.0 | F-26 |
| AI 侧边栏 | **纳入 V1.0 基础集**；RAG 问答 V1.1、Agent V1.2 | V1.0 / V1.1 / V1.2 | F-28～F-31 |
| 插件系统与插件市场 | 运行时与官方插件集 **V1.0**；第三方市场 **V1.1** | V1.0 / V1.1 | F-25～F-27 |
| 远程仓库 URL 拉取 | **纳入正式范围**，官方插件 P-11 | V1.1 | F-26 |

---

## 3. Typora 对标范围总览

对标结论分三档：**打平**（体验一致）、**超越**（明确更好）、**不复制**（授权/付费/品牌素材）。

| 能力域 | Typora 现状 | xinfeimd 目标 | 档位 | 优先级 |
|---|---|---|---|---|
| 即时渲染（标记输入后自动隐藏） | 核心卖点 | 完全一致的交互模型 | 打平 | P0 |
| 源码模式 | 有 | 有，并额外支持分屏对照 + 切换保留滚动位置 | 超越 | P0 |
| GFM 全语法（含 1.8.6 Alerts、1.11.4 分隔符） | 支持 | 全支持，Round-Trip 不丢格式 | 打平 | P0 |
| 数学公式 | MathJax v4（1.13.2 起） | 按 D-5 双轨裁决，功能口径 100% 对齐 | 打平 | P0 |
| Mermaid 图表 | 11.13（含 Venn/Ishikawa/Radar/Treemap 等） | 固定版本逐图类型对齐，Worker 异步渲染 | 打平 | P1 |
| 表格编辑（Tab 跳转、对齐、拖拽列宽） | 成熟 | 逐项对齐 | 打平 | P0 |
| 文件夹/文件树 | 1.14.6 支持键盘导航与 glob 过滤 | 递归文件树、多标签、外部变更监听、Quick Open | 超越 | P0 |
| 大纲面板 | 有 | 有，点击跳转、跟随高亮、标题锚点规范化 | 打平 | P0 |
| 专注/打字机/全屏/缩放/只读/浮动工具栏 | 有（1.14 新增部分） | 全部对齐（F-24） | 打平 | P1 |
| 主题系统 | CSS 主题生态 | 机制覆盖：自研主题 + 用户自备主题兼容层（D-3） | 打平/超越 | P0 |
| 搜索替换、全局搜索 | 有 | 对齐，倒排索引增强由 P-02 提供 | 打平/超越 | P0 |
| 导入导出（含 Pandoc 导入、自定义导出条目） | 依赖 Pandoc | 内置 HTML/PDF/图片；Pandoc 可选接入；自定义条目 | 打平 | P1 |
| 图片粘贴与管理 | 基础 + 图床上传 | 粘贴自动落盘 + 懒加载 + 图床插件（D-2） | 超越 | P0/P1 |
| 自动保存与恢复 | 有 | 原子写入 + 快照恢复 | 超越 | P0 |
| 快捷键与菜单 | 完整 | 默认完全一致（键表见清单第 4 章），支持自定义 | 打平 | P0 |
| 内存占用 | Electron，普遍偏高 | 同场景显著更低，扩展开启后仍达标 | 超越 | P0 |
| 大文档性能 | 长文易卡顿 | 虚拟滚动 + 增量解析，万字流畅 | 超越 | P0 |
| 双链/反向链接 | 无 | 官方插件 P-04（L2，超越项） | 超越 | P1 |
| 插件系统 | 弱 | 自研沙箱运行时 + 官方插件集（L2，超越项） | 超越 | P1 |
| AI 辅助 | 无 | 默认离线、可插拔模型（L3，超越项） | 超越 | P1 |
| README 平台预览 | 无 | GitHub/Gitee 双渲染预设，一键/分屏切换 | 超越 | P1 |

> **范围锁定（v1.5 生效，CR-10 修订）**：本矩阵只列能力域摘要，不代表完整清单。**唯一完整依据为 `docs/Typora功能清单.md`**，以 Typora 0.9.98 逐菜单、逐设置项盘点，每项标注需求编号、实现阶段、验收方式；清单经本人确认后锁定，后续发现遗漏随时补入，**不允许默默砍掉**。V1.0 发布前清单中所有「不复制」以外的、且 0.9.98 具备的条目必须 100% 关闭并附验收证据。每次 Typora 升级复核一次版本差异。

---

## 4. 详细功能需求

> 编号规则：F-01～F-23 为 v0.2 既有需求卡；F-24 为 1.14 补齐汇总卡；F-25～F-27 为扩展层；F-28～F-31 为智能层。每张卡必须可验收，验收证据路径写入 RTM（第 19 章）。

### 4.1 文件与工作区（P0）

#### F-01 打开文件夹与文件树

- **触发**：启动页/侧边栏按钮/菜单/快捷键 `Ctrl+O`
- **系统行为**：系统原生目录选择器；Rust 侧异步递归扫描生成文件树；文件夹优先、同类按名称排序；默认隐藏点开头文件/目录与 `node_modules` 等典型无关目录（过滤名单可配置）
- **v1.0 补录**：① 显示隐藏文件 / 全部文件 / **自定义 glob 过滤**三种模式（1.14.6）；② **文件树键盘导航**（方向键/回车/右键，与 Typora 一致）；③ **Articles 文件列表面板**与 `Ctrl+Shift+2`；④ **Quick Open `Ctrl+P`** 模糊搜索当前文件夹；⑤ **重新打开已关闭文件 `Ctrl+Shift+T`**
- **异常与恢复**：目录无权限给明确提示不崩溃；扫描中文件被删除则标记失效，点击提示「文件不存在」
- **验收**：3 层子目录、500 文件，2 秒内文件树可交互且扫描期间窗口不卡死；三种过滤模式与 glob 规则生效；Quick Open 在大文件夹响应达标；键盘导航逐项对照 Typora（交互清单第 5 章）

#### F-02 多标签页

- 打开的文件以标签展示，支持关闭、切换、`Ctrl+Tab` 轮换；关闭未保存文件时弹确认
- 每个标签只保留一份文档数据模型；非活动标签不保留编辑器 DOM（仅保留模型与撤销栈）
- 标签上限可配置（默认 20），超出提示
- **v1.0 补录（v1.1 校订）**：重新打开已关闭标签后的撤销栈策略登记为 **UQ-07**（见 19.5 遗留问题），须按 Typora 0.9.98 实测后定稿；**实测前默认「不恢复」**——关闭标签时撤销栈随该标签的编辑器实例一并释放，重新打开后在标签上给出一次性文字提示，磁盘内容不变。原表述「按 F-02 口径恢复」构成自引用、且 F-02 并未定义该口径，导致验收无法判定，已移除
- **作用域澄清（CR-60 / D-34）**：本条与 UQ-07 只约束**正常关闭后**的撤销栈；崩溃恢复（S-06 / FD-02）由 Rust 侧草稿区承担——恢复经 5.1 第 6/7 步四候选面板、用户确认前不写盘，确认后撤销栈重置为初始态、不还原崩溃前历史，与本条结论一致，二者不构成冲突
- **验收**：连续打开 10 个文件后切换，内容与撤销栈正确；进程内存不随标签数线性暴涨

#### F-03 保存与自动保存

- **手动保存** `Ctrl+S`：**原子写入** `文件名.md.tmp` → fsync 校验 → rename 覆盖；覆盖前保留 `文件名.md.bak`
- **自动保存**：编辑后防抖 30 秒或窗口失焦时保存（间隔可配、可关闭）
- **v1.0 补录**：`Ctrl+Shift+S` 另存为/复制副本，原文件不变、新文件路径下的相对引用正确解析
- **硬性约束**：插件与 AI 写入文档**必须复用同一原子写入通道**，禁止直接写盘（第 8 章）
- **验收**：保存后原文件内容完整、目录不留临时文件；保存中强制结束进程后重新打开，内容为保存前或保存后的完整版本，不出现半截损坏文件

#### F-04 外部变更监听

- Rust 侧 notify 监听工作区，防抖处理批量事件
- 当前文件被外部修改且本地无未保存改动：自动重载并提示
- 本地有未保存改动与外部变更冲突：**弹窗让用户选择**（保留我的/采用磁盘版本/另存对比），绝不静默覆盖
- **验收**：外部编辑器修改当前文件并保存时，三种选择结果均正确

#### F-05 新建文件/文件夹、重命名、删除

- 文件树右键菜单提供新建、重命名、删除；删除走系统回收站而非永久删除
- 重命名/删除时检查被引用关系（图片、链接），V1.0 至少给出警告
- **验收**：每项操作后文件树与磁盘实际状态一致；删除的文件可在回收站找回

### 4.2 编辑器内核（P0，最高风险模块）

#### F-06 即时渲染模式（默认主模式）

- 输入 Markdown 标记并完成语法后自动隐藏标记呈现结果；光标进入该块时重新显示标记，离开后恢复渲染
- 标记显隐切换**只作用于光标所在块**，不触发全文档重绘
- 覆盖语法：标题 1–6、粗体、斜体、删除线、行内代码、代码块（含语言高亮）、引用、有序/无序列表、任务列表、链接、图片、分割线、表格、脚注、YAML frontmatter、转义字符
- **验收**：逐语法执行「输入标记 → 自动渲染 → 光标回去编辑 → 离开」流程，与 Typora 对照无肉眼可见差异（交互清单第 7 章 / 清单第 5 章）；逐字符物理按键确认 input rule（骨架报告 4.3 遗留项）

#### F-07 源码模式与分屏对照

- `Ctrl+/` 切换源码模式，显示纯 Markdown；额外提供分屏（左源码、右即时渲染、双向同步滚动）
- 模式切换不改变底层文档内容与撤销栈
- **v1.0 补录**：源码模式 ↔ 正常视图**切换保留滚动位置**（1.13.2）
- **验收**：任一模式下编辑后切换内容一致；源码模式字符与磁盘内容一致；长文档切换后滚动位置一致

#### F-08 Markdown Round-Trip 一致性（硬性质量红线）

- 测试样本集 **100+ 样本**，覆盖全部语法与边界：嵌套列表、空行、中文、特殊字符、混合格式、异常/残缺语法
- CI 中执行：原始 md → 文档模型 → 序列化回 md，对比语义一致性；允许空白风格的**明确白名单差异**（逐条评审），不允许内容增删、标记错乱、列表层级变化
- **判定方法（v1.43 / CR-54 升级，只增严不放宽）**：双判据——① 文本归一（W1～W12 白名单规则，逐条评审留痕）；② **结构签名等价**：`parse(原始 md)` 与 `parse(序列化 md)` 的块类型与嵌套、块文本、行内标记集合、链接 `href`、图片 `src` 必须完全一致。结构不等价一律计失败，**白名单不得单独放行**；判定分级 strict / whitelist / structural / fail，产物 `tests/roundtrip/report.json`（schema v2）逐条留痕
- 粘贴富文本（Word/网页）清洗为纯净 Markdown；智能粘贴把剪贴板 HTML 的标题/列表转为对应 Markdown
- **v1.0 补录**：传统内联解析规则 / 传统 LaTeX 分隔符兼容开关（1.13.6 / 1.12.2）纳入开关设置，其序列化差异逐条进入白名单评审
- **验收**：样本集全部通过，任一失败阻断合并；粘贴 Word 富文本与 ChatGPT/AI 来源 LaTeX 公式后序列化为干净 md

#### F-09 表格编辑

- 可视化增删行列、对齐设置、`Tab`/`Shift+Tab` 单元格跳转、回车移动到下一行
- **v1.0 补录**：拖拽改列宽 / 行序
- **验收**：对照 Typora 完成建表、填内容、加行、改对齐、键盘导航、拖拽改列宽全流程

#### F-10 公式与图表

- 行内/块级 LaTeX 渲染，失败降级显示源码且不影响文档其他部分；Mermaid 在 Web Worker 中异步解析，编辑时占位、完成替换、失败显示错误与源码；渲染结果按块 LRU 缓存
- **v1.0 补录（按 D-5 与 100% 覆盖要求）**：
  - 公式引擎默认 KaTeX，阶段 0 建立 **MathJax v4 对照样本集**；若 `\\` 换行、mhchem/AMSmath/BBox/bboldx/bbegingroup、文本模式宏、公式自动编号、宏定义、`\(...\)`/`\[...\]` 分隔符有任一无法覆盖且无等效实现，则切换 MathJax v4
  - 代码块 math（` ```math `，1.9.3）、YAML frontmatter 公式设置、标题锚点无关
  - Mermaid 固定版本对齐 **11.13** 图类型全集（flowchart/sequence/gantt/class/state/pie/XY/Block/Packet/Kanban/Architecture/Radar/Treemap/Venn/Ishikawa/ZenUML 等），逐图类型验收
  - **flowchart.js / sequence.js**：阶段 0 判定纳入或声明例外（R9），结论写入清单；若判定纳入则本卡新增语法与验收
- **验收**：50 公式 + 20 Mermaid 文档可正常滚动编辑；单个语法错误只影响该块；对照样本集全部通过或按 D-5 完成引擎切换

#### F-11 撤销/重做

- 所有编辑基于 ProseMirror 事务，撤销栈与操作语义一致；`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`
- **硬性约束**：AI 建议应用、插件写入、批量替换都必须进入同一撤销栈
- **验收**：连续操作逐步撤销逐状态正确，无脏状态、无光标错位；AI 建议一键撤销回原文

### 4.3 视图与导航（P0/P1）

#### F-12 大纲面板（P0）

- 自动提取标题层级、点击跳转、当前光标所在标题高亮跟随；frontmatter 与代码块内 `#` 不识别为标题
- **v1.0 补录**：标题锚点规范化规则（小写、空白转 `-`、en dash → `--`、em dash → `---`、移除其他标点）用于跳转与导出
- **验收**：长文档大纲层级正确、点击定位准确、滚动高亮跟随；锚点与 Typora 1.9.3 规则一致

#### F-13 专注/打字机/全屏/缩放/只读（P1）

- 专注模式弱化非当前段落；打字机模式当前行保持视口垂直居中附近；`F8`/`F9`/`F11`
- **v1.0 补录**：缩放（`Ctrl+Shift+0` 实际大小 / `Ctrl+Shift+=` 放大 / `Ctrl+Shift+-` 缩小）+ `Ctrl+滚轮` 缩放开关；**只读模式**（不可编辑、单击可打开链接、切回窗口保持只读）
- **验收**：模式开关流畅，大文档不引发输入掉帧；缩放后布局与光标定位正常且设置持久；只读模式下编辑操作被拒绝

#### F-14 搜索替换（P0）

- 文档内查找替换，支持区分大小写、全词匹配、正则、全部替换；命中数定位高亮，`Enter` 跳下一个
- **验收**：正则、全部替换、无结果提示均正确；替换操作可撤销

### 4.4 主题与外观（P0）

#### F-15 主题系统

- 内置 2 套自研主题（浅/深色），排版参数对标 Typora 默认观感，代码全部自研
- **Typora 主题兼容适配层**：把编辑器 DOM 类名/结构映射到 Typora 主题 CSS 选择器规范，用户自备 `.css` + 资源可直接或少量修改后加载
- 支持自定义全局字体、字号、行高、编辑区最大宽度、首行缩进、浅/深色分别指定、打开主题文件夹、自定义 CSS
- **D-3 口径**：功能覆盖指主题机制与切换能力，不含官方主题资产复制
- **版权边界（强制）**：不分发 Typora 官方主题源码、图标、Logo 与任何品牌素材；对外只称「兼容用户自备主题」，不宣称官方授权
- **验收**：导入一份用户自备第三方主题后标题/正文/引用/代码块/表格样式正确；切换主题无需重启

### 4.5 图片（P0 基础 / P1 增强）

#### F-16 图片基础能力（P0）

- 粘贴/拖拽/插入图片自动复制到文档相对路径（默认 `./assets`，可配置）并插入正确相对引用
- 图片懒加载；对象 URL 台账登记，离开视口/关闭文档及时 `revokeObjectURL`
- **验收**：截图粘贴后磁盘生成图片、文档引用正确；关闭文档后对象 URL 台账归零

#### F-17 图片增强（P1）

- 插入时可选自动压缩（尺寸/质量阈值可配）；失效图片引用状态栏汇总告警；`<img>` 自定义尺寸、图片根目录、网络图片下载
- **v1.0 变更（D-2）**：**图床上传纳入 V1.0**，由官方插件 P-01 实现，兼容 PicGo/PicList 与自定义上传命令；默认关闭、默认本地落盘；上传失败自动回退本地引用并给出提示；上传器设置在 F-22 有入口
- **验收**：压缩阈值生效；上传成功插入远程 URL；断网/上传器失效时文档仍保留可用的本地引用，不产生空链接

### 4.6 导入与导出（P1）

#### F-18 导出能力（全格式对标 Typora）

- **不依赖 Pandoc**：HTML（样式内联、单文件可选）、PDF（系统打印能力、页眉页脚、页边距可配）、导出为图片（PNG/JPG）
- **Pandoc 全格式**：检测到系统装有 Pandoc 时启用 DOCX/ODT/RTF/EPUB/LaTeX/MediaWiki/reST/Textile/OPML 等；未安装时选项禁用并给安装指引，不捆绑
- **Pandoc 导入（v1.0 补录）**：docx/latex/tex/ltx/rst/org/wiki/dokuwiki/textile/opml/epub 导入后转为干净 md，Round-Trip 不丢内容
- **导出设置（v1.0 补录）**：用上次设置导出/覆盖上次导出、自定义导出条目（排序/重命名/增删/自定义命令/绑定快捷键）、导出后打开所在目录/文件、默认导出目录（auto/同目录/自定义）、YAML frontmatter 覆盖导出设置（**默认关闭**，安全考虑）、PDF 书签大纲与深色主题背景、HTML 大纲、EPub 章节层级
- 批量导出当前工作区 md，输出目录与命名规则可配；打印（预览、分页、中文渲染）与 PDF 共用排版引擎
- **验收**：含中文/表格/公式/图片的文档导出 HTML/PDF 可正常打开、样式完整、分页正确；Pandoc 各格式逐一生成且可被对应软件打开、无 Pandoc 时禁用并说明；Pandoc 导入各格式结果为干净 md；批量导出文件齐全、命名符合规则

### 4.7 快捷键与菜单（P0）

#### F-19 快捷键与原生菜单

- 顶部菜单栏与 Typora 对齐（文件/编辑/段落/格式/视图/帮助），**默认快捷键完整键表以 `docs/Typora功能清单.md` 第 4 章为验收基线**
- 提供快捷键自定义设置页；所有快捷键在设置中可查看，冲突时提示
- 编辑区右键菜单、文件树右键菜单覆盖常用操作
- **v1.0 补录**：`Alt+↑/↓` 移动行/段落、选区命令全集（`Ctrl+L` 选行/句、`Ctrl+D` 选词、`Ctrl+E` 选样式范围/单元格、`Ctrl+Shift+D` 删词、`Ctrl+J` 跳到选区）、右键「Copy as Plain Text」、`Ctrl+Shift+2` Articles 面板
- **验收**：按清单第 4 章逐键验证默认行为一致；自定义持久化且冲突有提示

### 4.8 Typora 其余功能全覆盖（P0/P1）

> 本节锁定 Typora 菜单与设置中存在、但前面需求卡未展开的功能。以 0.9.98 逐项核对，遗漏直接补入清单，不允许默默砍掉。

#### F-20 扩展语法与编辑辅助

- **扩展语法**：高亮 `==文本==`、上标 `x^2^`、下标 `H~2~O`、下划线、HTML 注释编辑与渲染；每项设置可开关
- Emoji 短代码（`:` 触发补全）、文档内目录 `[TOC]` 自动更新、智能标点（智能引号/破折号/省略号，各自可开关）
- 公式增强（公式块编号、宏定义）、按标题/代码块折叠、frontmatter 折叠显示
- **v1.0 补录**：**GitHub Alerts / Callouts 编辑器内语法与菜单转换**（View / Paragraph → Alert，`> [!NOTE]/[!WARNING]/[!TIP]` 等，Round-Trip 不丢）；代码块 math 与 `\(...\)`/`\[...\]` 分隔符（与 F-10 联动）
- **验收**：每项语法执行「输入 → 渲染 → 回源编辑 → 序列化」闭环且 RT 不丢内容；关闭开关后按源码显示；折叠不改变文件内容

#### F-21 文档操作与系统能力

- 剪贴板：复制为 Markdown、复制为 HTML（带格式）、粘贴为纯文本 `Ctrl+Shift+V`；**默认 Copy = 复制为 HTML、默认 Paste = 从 HTML 智能粘贴**（与 Typora 语义一致）
- **v1.0 补录**：复制不带主题样式、右键 Copy as Plain Text
- 最近打开、文档统计（字符/单词中英文分口径/行/段落/阅读时长）、拼写检查（系统能力，中文不参与）、侧边栏文件夹搜索基础版
- **安全模式**：未受信任文档禁用脚本/外部内容执行，防 XSS；用户可显式信任当前文档；**v1.0 补录**：iframe sandbox、mermaid/math/HTML embed 相关 XSS 加固纳入验收（1.14.x）
- 编码与行尾：自动探测 UTF-8/GBK 并在状态栏显示、手动重选编码打开、保存编码可选、LF/CRLF/CR 识别与切换
- **验收**：GBK 文件打开不乱码；含外部脚本的不可信文档默认不执行、显式信任后放行；复制为 HTML 粘贴到富文本编辑器保留格式、粘贴为纯文本不带样式；工作区搜索命中文件名与正文且点击定位

#### F-22 偏好设置中心

- 设置分类对齐 Typora：通用、外观、编辑器、Markdown 语法偏好、代码、公式、图片、导出、快捷键；全部持久化到用户目录应用专属文件夹，提供「恢复默认设置」
- 任何新增功能（含插件与 AI）必须同步有设置入口与默认值，不允许无法配置的硬编码行为
- **v1.0 补录**：Markdown 设置变更后 **reload 按钮即时生效、无需重启**（1.13.2）；缩放选项、只读模式、浮动工具栏开关、上传器设置、导出条目自定义、插件管理页、AI 模型与隐私页
- **验收**：逐项对照 Typora 设置面板；修改即时生效或按提示重启；恢复默认后全部值回出厂状态

### 4.9 平台渲染预设（程序员 README 场景）

#### F-23 GitHub / Gitee 渲染预设（P1，阶段 0 预研）

**问题依据**：Typora 本地渲染与 Gitee/GitHub 浏览器端排版不一致，根因是平台 CSS、语法特性、HTML 白名单与解析器细节不同。

- **预设**：写作预设（默认，Typora 式即时渲染）；GitHub 预设（引入 MIT 的 `github-markdown-css`，作用域隔离，对齐 cmark-gfm：GFM 表格/任务列表/删除线/autolink/脚注/emoji/告警块、`@mention` 与 `#123` 静态样式模拟）；Gitee 预设（自研 CSS 对齐观感，不复制其源码）
- **工作方式（双模式并存）**：一键切换；分屏（左编辑、右平台预览、同步滚动）；每个文件记住上次预设
- **智能识别**：README/CHANGELOG 或 git 仓库远程地址时状态栏提示可切换，不强制改变
- **HTML 白名单模拟**：按各平台 sanitization 规则过滤/显示
- **能力边界（写入对外文档）**：平台动态元素只做静态样式模拟；预设随平台改版版本化维护并标注对齐版本与日期，不承诺永久像素级一致；V1.0 只处理本地 clone 仓库文件，远程 URL 拉取由插件 P-11 在 V1.1 提供
- **验收**：含表格/任务列表/代码块/公式/Mermaid/告警块/图片/mention 的 README 逐块对照真实平台截图，排版语义一致；预设 CSS 严格作用域隔离；阶段 0 建立 `docs/benchmarks/platform-contrast/` 对照测试集

### 4.10 扩展层（L2，本次新增）

#### F-24 Typora 1.10～1.14 新增能力补齐（P1，汇总卡）

> 本卡是「补录 10 组」的统一验收入口。具体落点卡如下，逐项以 `docs/Typora功能清单.md` 的 T-xxx 编号核对；**不允许以「已并入某卡」为由跳过验收**。

| 补录项 | 落点卡 | 阶段 | 验收要点 |
|---|---|---|---|
| Quick Open、重新打开已关闭文件、Articles 面板、文件树键盘导航/glob 过滤 | F-01/F-02/F-19 | 阶段 1/2 | 见各卡补录验收 |
| 只读模式、浮动编辑器工具栏（View → Toolbar）、缩放与 `Ctrl+滚轮` | F-13/F-22 | 阶段 2 | 开关生效、按钮集合与快捷键一致 |
| 源码/正常视图切换保留滚动位置、右键 Copy as Plain Text、Markdown 设置免重启 | F-07/F-21/F-22 | 阶段 1/2 | 逐项对照 1.13.2 行为 |
| GitHub Alert 菜单转换、代码块 math、`\(...\)`/`\[...\]`、标题锚点规范化 | F-20/F-10/F-12 | 阶段 2 | RT 不丢内容、锚点规则一致 |
| Mermaid 11.13 图类型全集、MathJax v4 能力对照、flowchart.js / sequence.js 判定 | F-10 | 阶段 0 判定 / 阶段 2 实现 | 逐图类型验收；R7/R8/R9 出书面结论 |
| Pandoc 导入、上次设置导出、自定义导出条目、导出后动作/默认目录、frontmatter 覆盖、PDF 书签/深色背景、EPub 章节层级 | F-18/F-22 | 阶段 2 | 逐格式/逐设置验收 |
| 传统内联解析与 LaTeX 分隔符兼容开关 | F-08/F-22 | 阶段 1/2 | 白名单逐条评审 |
| 复制不带主题样式、复制/粘贴默认语义 | F-21 | 阶段 1/2 | 剪贴板内容校验 |
| `Alt+↑/↓`、选区命令全集、完整键表 | F-19 + 7.2 | 阶段 1 | 逐键物理按键确认 |
| 1.14.x XSS / iframe sandbox 加固 | F-21 | 阶段 2 | 未信任文档脚本不执行 |

- **验收**：本表 10 组逐项在功能清单中标记「已核对 / 已实现 / 已验收」，V1.0 前全部关闭；阶段 0 只做书面判定的 R7/R8/R9 须有结论文件

#### F-25 插件运行时与 SDK（V1.0，Must）

- **Manifest**：`id` / `version` / 兼容范围 / 入口 / **权限声明** / 贡献点，明文可读、安装前展示
- **贡献点（API 面）**：命令、菜单项、右键菜单、侧边栏面板、状态栏、设置项、导出器、主题、受控的编辑器扩展、AI 工具（仅 V1.1 后）
- **沙箱与隔离**：插件运行在独立 Web Worker + CSP 约束下，无 DOM 直访，仅通过消息 API 通信；禁止加载未签名远程代码；单插件超时/内存配额可配；**插件崩溃、死循环、异常不得影响编辑区输入与已打开文档**
- **权限模型**：默认零权限；文件读写、网络、剪贴板、命令执行逐项授权，授权范围可限定到当前工作区，随时可撤销（详见第 16 章）
- **生命周期**：install → enable → activate → deactivate → uninstall；版本兼容检查与升级回滚
- **性能纪律**：插件代码按需动态加载，**不进首屏包**（M-6/M-10）；空闲超时销毁 Worker；关闭文档清空插件侧缓存
- **可观测**：插件错误、耗时、内存占用本地记录，可在开发者面板查看
- **验收**：提供 3 个样例插件（只读状态栏 / 注册命令 / 需文件写权限），验证正常路径、权限拒绝路径、崩溃隔离路径；开启 6 个官方插件后空闲内存较基线劣化 ≤10%；插件写入文档必须走 F-03 原子写入且可撤销

#### F-26 官方插件集（V1.0 首批 6 个 + V1.1 后续 6 个）

> 全部由本项目自研开源，**不分发第三方插件代码**；每个插件默认可卸载、有独立设置入口、不引入私有文档格式、不改变磁盘上的标准 md。

| 编号 | 插件 | 版本 | 核心规则 | 验收方式 |
|---|---|---|---|---|
| P-01 | 图床上传 | V1.0 | 兼容 PicGo/PicList 与自定义上传命令；默认关闭；失败回退本地引用 | 成功插入远程 URL；断网时本地引用可用；无空链接 |
| P-02 | 工作区全文检索 | V1.0 | Rust 侧倒排索引、增量更新、索引存磁盘不进前端内存 | 万文件目录检索响应达标；索引重建后结果一致；内存平稳 |
| P-03 | Git 面板 | V1.0 | diff / commit / pull / push；不改写未跟踪文件；不自动提交 | 各操作与命令行结果一致；冲突时不静默覆盖 |
| P-04 | 双链与反向链接 | V1.0 | 纯文件扫描 `[[文档名]]`，反链面板与关系图谱；不建私有库 | 重命名后引用同步或明确告警；磁盘仍为标准 md |
| P-05 | 模板与代码片段 | V1.0 | 模板存用户配置目录，插入后为普通 md | 插入内容 RT 无损；模板可导入导出 |
| P-06 | 导出扩展 | V1.0 | 自定义导出条目、批量、上次设置复用（承接 F-18） | 自定义条目出现在导出菜单并可用 |
| P-07 | 看板 / 数据库视图 | V1.1 | 基于 md 表格或 frontmatter，不引入私有存储 | 视图与源码双向一致 |
| P-08 | 日历与日记 | V1.1 | 按日期创建标准 md | 文件命名与磁盘状态一致 |
| P-09 | 思维导图与增强图表 | V1.1 | Mermaid 扩展，仍为标准 md 代码块 | RT 无损 |
| P-10 | 拼写/语法增强（含中文） | V1.1 | 可开关，词典可配置 | 不误改 md 标记 |
| P-11 | 远程仓库 URL 拉取 | V1.1 | 公开/私有鉴权、相对路径资源处理；只读拉取，不自动推送 | 拉取结果与本地 clone 一致；鉴权信息不明文落盘 |
| P-12 | 写作统计与目标 | V1.1 | 本地统计，可导出 | 与 F-21 状态栏口径一致 |

- **验收**：V1.0 首批 6 个逐插件有测试用例与验收记录；每个插件卸载后配置与索引清理干净、内存回落

- **P-02 交付记录（2026-11-28）**：Rust `src-tauri/src/search.rs` 落实倒排索引、磁盘持久化、增量刷新与删除摘除；前端 `useQuickOpen` / `QuickOpen.vue` 增加「文件 / 正文」双模式与命中定位。真实窗口 5/5、Rust 4/4、`pnpm build` 与 G-06 通过；证据 `docs/evidence/p02-workspace-search.md`、`docs/benchmarks/ui-contrast/ui-p02-verification.json`。
- **P-03 交付记录（2026-11-29）**：Rust `git_status / git_stage / git_commit / git_pull / git_push`；前端 Git 面板补状态列表、逐文件/全部暂存、只提交已暂存、`pull --ff-only`、push 与中文失败提示。临时仓库 + bare 远端真实窗口 **12/12 pass**，`pnpm build` 通过；证据 `docs/evidence/p03-git-panel.md`、`docs/benchmarks/ui-contrast/ui-p03-verification.json`。
- **P-04 交付记录（2026-11-29）**：Rust `workspace_links` 扫描 `[[...]]`，唯一文件名/相对路径解析，同名歧义不猜；前端侧栏「链接」视图展示反链、出链、未解析与 SVG 关系图；`.md` 改名后旧名引用告警。Rust 3/3、真实窗口 6/6；证据 `docs/evidence/p04-wikilinks.md`、`docs/benchmarks/ui-contrast/ui-p04-verification.json`。
- **P-05 交付记录（2026-11-29）**：Rust `templates.rs` 以普通 `.md` 存应用配置目录，首次写 3 个默认模板；`list / save / import / export_template`，名称过滤路径与 Windows 非法字符、1MB 上限；前端「编辑 → 插入模板…」540px 面板支持载入、插入、导入、导出、保存，插入后仍是标准 Markdown。Rust 2/2、真实窗口 5/5；证据 `docs/evidence/p05-templates.md`、`docs/benchmarks/ui-contrast/ui-p05-verification.json`。

#### F-27 插件市场与第三方生态（V1.1，Should）

- 插件发现、安装、更新、卸载、版本兼容提示、**签名校验**、安装前权限复核与明示、本地评分与反馈（可选、可关闭）、开源插件清单
- **不做付费墙、不做强制账号、不做遥测上报**；第三方插件的安全责任与授权在协议中明示
- **验收**：安装一个签名第三方插件与一个未签名插件，前者正常、后者被拒并给出明确原因；卸载后无残留文件与权限授权

### 4.11 智能层（L3，本次新增）

#### F-28 AI 基础能力（V1.0，Must）

- **入口**：AI 侧边栏、命令面板、选中文本浮动入口、可配置快捷键；默认不自动触发
- **能力**：续写、改写润色、翻译（中英为主）、摘要、标题/大纲生成、选中代码或公式的解释、用户自定义提示词模板；作用域可选（选中片段 / 当前段落 / 当前文档 / 工作区检索结果，后者仅 V1.1）
- **输出形态**：**diff 式建议**，展示原文片段定位与建议文本；用户「应用 / 放弃 / 重新生成」；**AI 绝不自动写盘**；应用后进入 F-11 同一撤销栈且走 F-03 原子写入
- **可观测**：每条建议记录模型 ID、提示模板版本、耗时、token 用量（本地记录）
- **验收**：4.12 六模块专项全部达标；200 条评测集阈值通过；应用建议后 RT 无损、可一键撤销；断网时编辑器完全可用

#### F-29 模型接入与数据出域（V1.0，Must）

- **BYOK**：OpenAI 兼容 API、自定义 endpoint、国内厂商兼容 endpoint；**本地模型**：Ollama / llama.cpp；模型可插拔配置，提供连接测试
- **默认离线、默认关闭**：首次使用必须显式启用；发送任何文档内容到外部模型前**逐次或按范围授权**（第 16 章）
- **密钥**：存操作系统凭据库（keychain / Credential Manager），不明文落盘、不写入日志、不进入导出配置
- **请求治理**：超时、重试上限、流式输出增量渲染、token 与费用估算、并发上限；请求日志本地留存、默认关闭、可清空
- **降级**：网络失败/限流/密钥失效 → 明示失败并保留原文，可降级到本地模型或仅保留离线命令入口，**不伪造输出、不阻塞编辑**
- **验收**：拔网后核心编辑与本地模型可用；未授权时零出域请求（本地日志与系统抓包核验）；密钥扫描确认无明文；授权可随时撤销

#### F-30 文档问答与检索增强（V1.1，Should）

- 基于工作区 md 的本地索引与本地 embedding；回答必须带**引用溯源**（文件路径 + 行号）；未找到依据时明确回答「未找到依据」而非编造
- **验收**：引用溯源命中率 ≥95%（200 条评测集，估算阈值，见 4.12）；无来源引用的事实性断言判为不可接受

#### F-31 AI Agent 与自动化（V1.2 探索，Could）

- 多步任务、白名单工具调用、批量改写预演（先出全量 diff，用户确认后逐文件应用）、生成图表草稿
- **约束**：每一步动作前确认；Never 自动提交 Git、自动上传、自动删除文件、绕过权限修改正式数据
- **触发条件**：F-30 引用溯源达标且 V1.1 用户反馈中「多步自动化」诉求明确占比达到阈值（阈值在 V1.1 复盘时按真实反馈设定，当前不编造数值）

### 4.12 AI 功能需求六模块专项（**必过项，禁止只写理想流程**）

| 模块 | 内容（F-28～F-31 统一适用） |
|---|---|
| **1. 任务定义** | 写作者在编辑标准 md 时，基于**用户显式选择的上下文范围**（选中片段/段落/当前文档/工作区）与指令，让 AI 生成续写、改写、翻译、摘要、大纲或解释；AI 只出**草稿建议**，不自动写盘，用户确认后以可撤销事务写入；帮到「给出可审阅的建议」为止，不代替用户决策 |
| **2. 输入输出契约** | 输入＝上下文文本 + 指令 + 模型配置 + 文档语言（可选），缺失或空上下文时禁用生成并提示；输出＝结构化建议（原文定位、建议文本、变更类型、模型 ID、提示模板版本、耗时、token 用量）；RAG 输出额外必带文件路径 + 行号；**禁止**输出无来源的事实断言、禁止返回可执行脚本直接运行、禁止把密钥或他人文档内容带入输出 |
| **3. 质量标准与验收样本** | 评测集 `tests/ai/eval/`：200 条中英混合样本（**虚构样本**，不含真实个人信息），覆盖改写/翻译/摘要/续写/大纲/解释；阈值（初始目标，阶段 3 首次评测后按实测校准）：语义保真通过率 ≥90%、事实性错误率 ≤1%、建议可应用率 ≥95%（应用后 RT 无损、格式不破坏）、首字延迟 ≤2 s（固定测试机 + 本地小模型）、引用溯源命中率 ≥95%（F-30）；**不可接受条件**：未经确认写盘、无引用却给事实断言、生成内容破坏 md 结构、泄露密钥 |
| **4. 异常降级与人工接管** | 超时/限流/网络失败/密钥失效 → 明示失败原因并保留原文，降级到本地模型或离线命令入口；低置信或模型自检不确定 → 标注「仅供参考」并以草稿呈现；模型拒答或内容策略拦截 → 原样展示原因，不伪造输出；任何失败都不阻塞编辑；用户一键放弃回原文，接管时携带原上下文与已生成草稿 |
| **5. 行为约束三层** | **Always**：输出带模型/提示版本、全程可撤销、默认离线、写入走原子通道；**Ask first**：向外部模型发送任何文档内容前授权、启用工作区 RAG 前授权、批量改写前确认、安装/启用插件前授权、切换模型前确认；**Never**：不自动写盘、不读取未授权目录、不上传密钥、不绕过 F-03/F-11、不在未信任文档执行脚本、不自动提交 Git / 上传 / 删除文件、不承诺效果、不生成违规内容 |
| **6. 反馈与版本闭环** | 记录采纳/拒绝/修改（字段级 diff 摘要）与拒绝原因标签；关联模型 ID、提示模板版本、评测集版本；每次提示或模型变更跑回归评测集，任一指标较上一基线劣化 >5% 阻断发布；反馈数据本地存储、可导出、可清空，不上报 |

> 合规提示：AI 能力的模型服务条款、数据出域与个人信息处理由用户自行负责配置与授权；产品不内置任何需付费的密钥或模型权重，不承诺生成效果。涉及个人信息时按第 15/16 章脱敏口径处理。

> 评测落地状态（2026-11-29 CR-101）：`tests/ai/eval/` 已有 200 条虚构样本与评测器，数据集校验 14/14、度量自测 6/6；本机无可用本地模型与密钥，四项阈值尚未执行（not-run）。锚点保真/新数字/结构预检均为代理指标，不能替代人工语义评审与应用后 RT 真机补测，不得据此签字达标。

---

## 5. 后续版本与明确不做（范围收口）

### 5.1 后续版本池（计划内，不是「不做」）

| 版本 | 内容 | 触发条件 |
|---|---|---|
| V1.1 | F-27 插件市场、F-30 RAG 问答、P-07～P-12 六个插件、插件生态安全审计、AI 评测集扩容与多模型编排 | V1.0 发布且第 10 章 11 条验收全过；功能清单 100% 关闭 |
| V1.2 | F-31 AI Agent 与自动化（探索转正需单独评审） | 见 F-31 触发条件 |
| 后续 | macOS / Linux 体验完善、移动端单独立项、实时协同（若社区需求明确且插件体系成熟） | 单独立项评审 |

### 5.2 明确不做（Won't）

见 **2.2 非目标 8 项**（私有库、账号体系/强制联网、实时协同、移动端、收费/付费墙、自研解析器、内置第三方资产/密钥、强制遥测）。此外：复制 Typora 官方主题/图标/Logo/启动页/软件名称、TextBundle（macOS 实验性，标注为已知平台差异）、匿名统计（Typora 1.13.2 起默认关闭，本产品不复制）。

> 凡是「后续版本池」中的条目，均已在第 4 章或 5.1 有需求编号与触发条件，**不属于被砍掉的范围**；只有 2.2 与 5.2 列出的才是 Won't。

---

## 6. 内存与性能专项需求（核心红线）

### 6.1 指标口径与采集方式（先定口径，再谈数字）

所有指标在**固定测试机、固定测试文档集**上采集，xinfeimd 与 Typora 用同一口径对照，结果写入 `docs/benchmarks/`（阶段 0 建立）。

| 指标 | 采集口径 | 初始目标（待基线校准） |
|---|---|---|
| 安装包体积 | 发布安装文件大小 | < 15 MB |
| 冷启动时长 | 进程启动到编辑区可输入的墙钟时间，10 次中位数 | < 1.0 s |
| 空闲内存 | 打开 1 个普通文档（约 500 字、2 张图）静置 1 分钟后，应用相关全部进程（含 WebView2 子进程）工作集之和 | 显著低于同口径 Typora；暂定 < 150 MB |
| 大文档内存 | 打开 5 万字、含 100 公式/20 图表的单文档稳定后总工作集 | 增长可控，暂定 < 300 MB |
| 输入响应 | 大文档连续输入 60 秒，长任务（>50 ms）次数与帧丢失 | 0 个 >100 ms 长任务，无肉眼卡顿 |
| 虚拟滚动有效性 | 5 万字文档 DOM 节点数 | 与视口内块数同量级，不随总字数线性增长 |
| 内存泄漏 | 打开/关闭大文档循环 20 次后静置内存 vs 首次基线 | 回落至基线 ±10% 以内，不单调上升 |
| **扩展能力开销（v1.0 新增）** | 启用首批 6 个官方插件 + AI 基础能力后的空闲内存 / 首屏包体积 vs 未启用基线 | 内存劣化 ≤10%；插件与 AI 代码不进首屏包 |
| **AI 首字延迟（v1.0 新增）** | 固定测试机 + 本地小模型，从发起请求到首个字符渲染的墙钟时间，取 30 次中位数 | ≤2 s（估算目标，阶段 3 实测校准） |

> 采集方式：Windows 下用 `Get-Process` 按进程名汇总工作集（可脚本化）；前端用 Performance API 记录长任务与帧时间；WebView2 进程按父进程关系归组。所有数字为初始参数，阶段 0 拿到 Typora 实测值后若目标明显不合理，按实测修订并在文档记录原因（R4）。

### 6.2 内存优化需求（每条可验证）

#### M-1 虚拟滚动（P0）
视口外文档块只保留数据模型，不渲染 DOM；滚动时动态挂载/卸载并保留少量缓冲块；卸载块同步释放 DOM 事件监听与临时订阅。**验证**：DOM 节点数口径达标、快速拖动不白屏、光标定位准确（含中文 IME 组合输入，R3）。

#### M-2 块级渲染缓存与 LRU 淘汰（P0）
代码高亮/公式/Mermaid 结果按块哈希缓存；条目数与总内存预算双上限，超出 LRU 淘汰；文档关闭整份缓存清空。**验证**：重复内容不重复计算；关闭大文档后内存回落。

#### M-3 图片内存治理（P0）
统一懒加载（`loading=lazy`、`decoding=async`）；离开视口释放解码缓冲；所有 `Blob`/对象 URL 登记台账，文档关闭强制 `revoke`；避免同一张图在多处重复持有解码副本。**验证**：台账关闭后归零；大图快速滚动内存不持续爬升。

#### M-4 重计算 Worker 化（P1）
Mermaid 解析、大文档语法拆分、批量导出、全文索引构建放 Worker；Worker 空闲超时自动终止。**验证**：Worker 运行期间主线程无 >50 ms 长任务。

#### M-5 文档模型与渲染分离、多标签不重复持有（P0）
一份文档只有一个模型实例；渲染层卸载后模型与撤销栈保留；大文档模型用 `shallowRef` 非深度响应式包装。**验证**：切换标签 DOM 被卸载；10 标签内存曲线平稳。

#### M-6 前端资源按需加载（P0）
设置、导出、主题管理、公式、图表等非首屏代码全部动态 import；引入依赖前评估体积；Vite chunk 体积报告纳入检查。**验证**：首屏 JS（gzip 后）暂定 < 300 KB（阶段 0 校准），Mermaid 等不进首屏包。

#### M-7 Rust 侧 IO 与索引的内存纪律（P0/P1）
目录扫描与文件读取流式/分块；全文索引采用增量倒排索引、存磁盘按需查询；编辑快照滚动保留固定份数（默认 20 份/文档）；Release 配置 `opt-level`、`lto = true`、`codegen-units = 1`、`strip = true`。**验证**：1 万文件目录扫描期间 Rust 侧内存平稳；快照目录有上限。

#### M-8 泄漏防护与生命周期纪律（P0）
编辑器、插件、订阅、定时器、全局监听统一登记，组件/文档销毁时反注册；20 次开关循环内存冒烟测试自动采集。**验证**：6.1 泄漏指标通过。

#### M-9 可选内置内存面板（P1）
开发者选项中提供实时内存/长任务/帧时间面板，默认关闭。

#### M-10 插件与 AI 的资源隔离（v1.0 新增，P0）
插件独立 Worker、按插件设内存与 CPU 配额、空闲销毁；AI 请求全异步流式，不得在主线程做 tokenize/解析；AI 上下文与生成结果随文档关闭清空；插件与 AI 的动态 import 不进入首屏 chunk；插件索引与 AI 评测数据不常驻内存。**验证**：6.1「扩展能力开销」达标；单个插件死循环时编辑区输入仍无 >100 ms 长任务；关闭文档后上下文对象被回收。

### 6.3 性能回归机制

- 固定基准文档集（普通文档、5 万字长文档、公式图表密集文档、万文件目录）纳入仓库
- 每次合并前跑基准脚本输出指标快照；任一指标较上一基线劣化 >10% 标记回归，需解释或修复后才能合并
- 性能问题与功能缺陷同等对待，**插件或 AI 引起的回归同样阻断合并**

### 6.4 实现方案与判定挂接（v1.4 新增）

> 6.1 定义**指标口径**、6.2 定义**要求**、6.3 定义**回归机制**，本节指向**解法与判定**：完整的稳定性机制（故障域、原子写入状态机、崩溃恢复序列、隔离降级矩阵、注入演练）与内存优化实现（预算分配、生命周期台账、4 组方案对比、M-1～M-10 实现规格、采集脚本）见 **`docs/稳定性与内存优化方案.md`**（纳入 G-02 hash 基线）。

| 项 | 事实源 | 判定 |
|---|---|---|
| 内存预算（机读） | `docs/benchmarks/memory/budget.json` | G-14 校验字段、合计上限、M-1～M-10 映射完整性 |
| 稳定性机制与演练 | 方案第 2～5 章 + `docs/evidence/stability/S-*.json` | G-13 校验章节齐备与 S-01～S-08 证据 |
| 采集与回归 | `scripts/collect-memory.mjs` + `docs/benchmarks/memory/run-*.json` | G-15 校验指标齐全与劣化 ≤10%（沿用 6.3） |
| 命令 | `pnpm gates --stage=stability` | 退出码 0 PASS / 1 FAIL / 2 BLOCK；当前无证据判 FAIL 属正确行为 |

**边界**：本节与方案文档**不改** 6.1 任何指标定义与数值、不改 M-1～M-10 编号与验收、不改第 10 章 11 条全局验收与阶段排期；方案内全部数值为 `[目标]` 初始分配，S0-1 实测校准后方可改标 `[已校准]`。

---

## 7. UI / 交互对标要求与版权边界

### 7.1 布局对标

- 默认布局：顶部原生菜单 + 标题栏，左侧文件树（可折叠），中间编辑区，右侧大纲（可折叠），底部状态栏（编码、语法、字数、行列）
- **v1.0 新增区域**：左侧 Articles 文件列表面板、右侧 AI 侧边栏（可折叠）、插件贡献的侧栏/状态栏区域；三者均可隐藏，不改变默认布局
- 编辑区默认居中、限宽、大留白，参数对标 Typora 默认值；侧边栏宽度可拖拽调整，布局状态持久化

> **v1.1 注**：本节只写能力域摘要，**所有可测的尺寸、字号、间距、颜色、动效与控件样式见 7.4 与 `docs/UI设计规范.md`**。其中「左文件树 + 右大纲」的双栏写法，与官方快捷键表（`Ctrl+Shift+L` 侧栏开关、`Ctrl+Shift+1/2/3` 大纲 / Articles / 文件树三视图切换）存在分歧，已登记为 **UQ-01**；阶段 0 实测后须统一修订本节与 UI-L02，实测前不得按任一版本宣称「已对齐」。
>
> **实现优先级（v1.1 校订）**：UQ-01 结论前，**开发实现以 UI-L02 的暂定方案（左侧单栏 + 大纲 / Articles / 文件树三视图切换）为准**；本节双栏写法仅作为待实测的历史描述保留，**不得作为开发依据**。7.4 的「具体界面度量以 UI 规范为准」在此扩展为：**布局结构与界面度量均以 UI 规范为准**，范围与优先级仍以本文为准。实测后两处同步改写为同一结论。

### 7.2 交互细节清单（阶段 0 产出完整 Checklist，逐项打勾）

必须覆盖的类别（详见 `docs/Typora功能清单.md` 第 5 章可勾选用例）：

1. **光标行为**：标记边缘进出、行首行尾、中英文混排、表格内导航、中文 IME 组合输入、标题锚点跳转
2. **输入行为**：成对符号自动补全、回车延续列表/引用/任务项、退格解除列表、缩进 `Tab`/`Shift+Tab`、`### ` 敲空格即时转标题（物理按键确认）、`Alt+↑/↓` 移动行/段落、智能标点、Emoji 补全
3. **粘贴行为**：富文本转 md、纯文本保留、图片落盘、URL 转链接、ChatGPT/AI 来源公式兼容、复制为 HTML/Markdown/不带主题样式
4. **选中与浮动工具栏**：选中后格式按钮、位置与集合对齐；选行/选词/选样式范围/选单元格
5. **右键菜单**：编辑区与文件树分别对齐（含 Copy as Plain Text）
6. **拖拽**：文件拖入打开、图片拖入落盘、表格拖拽改列宽/行序、列表项拖拽排序（内核支持则做，否则按清单标注后置）
7. **模式与视图切换（v1.0 补）**：源码模式内容一致且**滚动位置保留**、专注/打字机/全屏、缩放后光标定位、折叠不改变磁盘源码
8. **扩展层交互（v1.0 补）**：AI 建议的「应用/放弃/重新生成」三步内完成、授权弹窗可撤销、插件权限拒绝有明确提示

### 7.3 版权红线（强制）

- 不复制 Typora 的图标、图片、官方主题 CSS 源码、Logo、启动页、软件名称、菜单文案；不宣称官方授权或兼容认证
- 图标使用开源图标库（Phosphor 等），自研布局与样式；主题兼容层只提供「加载用户自备主题」的能力
- **v1.0 扩展**：官方插件与 AI 模块不得分发第三方插件代码、模型权重、需授权的主题/字体/图标资产；示例提示词与评测样本全部原创或虚构
- 功能与交互模式可以对齐，**品牌与受版权保护的资产一律不分发**

### 7.4 UI 设计规范（v1.1 新增，逐项对照的唯一依据）

**唯一依据**：`docs/UI设计规范.md` **当前生效版本（版本号以该文档文首为准；第 8 章为面向大模型的实现契约）**。本节与其冲突时，**范围与优先级以本文为准，界面度量与布局结构以 UI 规范为准**（后者由 7.1 实现优先级条款确认）。按 D-13，本文不在规范性引用中硬编码附属文档版本号。

| 项 | 要求 |
|---|---|
| 对齐口径 | 对齐空间关系、信息层级、排版度量、视觉权重、交互反馈模式、主题机制；**不复制**官方主题 CSS / 图标 / Logo / 启动页 / 菜单文案（承接 7.3 与 D-3） |
| 七维度 | 整体布局（UI-L01～08）、信息层级（UI-H01～06）、字体与排版（UI-T01～10）、留白与间距（UI-S01～08）、配色与主题（UI-C01～09）、工具栏及控件（UI-W01～10）、交互反馈（UI-F01～10），共 **61 条**，每条含量化目标、验收方法、证据路径与打勾状态 |
| 硬约束 | **UI-K01～K12 共 12 条**：版权、资产自研、原生感、design token 单一事实源、CSS 作用域隔离、默认布局不可侵占、无商业化干扰、可访问性、UI 性能、可恢复默认、UI 不改磁盘数据、一致性闸门 |
| 反模式 | **AP-01～AP-16 共 16 条**负面清单（双行 Ribbon、卡片式侧栏、实心彩色按钮、常驻浮动工具栏、简单反色深色模式、全局主题污染、toast 滥用、扩展侵占编辑区等），并列出当前骨架 5 处已知偏离 |
| 数值口径 | UI 规范内全部数值为 **`[目标]` 初始目标参数**，不是 Typora 实测值；须按该规范第 5 章在本机用已装 0.9.98 逐项校准为 `[已校准 0.9.98]`，**未校准前不得判为「已对齐」** |
| 待确认分歧 | **UQ-01～UQ-06** 六个分歧点（侧栏单/双栏、默认配色、内容区宽度、状态栏字段、标签栏定位、浮动工具栏默认态）须在阶段 0 给出书面结论 |
| 归属与排期 | 校准工作归入**阶段 0 的 S0-1 批次**（编号定义见第 9 章阶段 0 批次表），不新增阶段、不改变任何阶段退出条件 |
| 验收 | V1.0 发布前 61 条 + 12 条硬约束全部打勾并附截图 / 计算样式证据；「声明例外」项须经本人确认并写入 `docs/Typora功能清单.md`；对应第 10 章验收第 3 条 |
| 表述红线 | 完整禁用词表**以 `docs/UI设计规范.md` 0.3 节为唯一依据**（此处「简洁 / 美观 / 现代 / 舒适 / 流畅（未量化）」仅为示例，不得据此认为词表只有这 5 项）；相关词不得作为设计要求或验收签字依据，一律替换为 UI 编号 + 可测阈值 |

---

## 8. 技术架构约束（需求层面的约束，非详细设计）

```
┌──────────────────────────────────────────────────────────────┐
│ Tauri 壳层（Rust）：窗口/菜单/原生对话框、原子文件 IO、目录监听、 │
│                     凭据库（密钥）、全文索引、子进程、自动更新    │
├──────────────────────────────────────────────────────────────┤
│ 应用层（Vue 3 + TS + Pinia + UnoCSS）：文件树、标签、大纲、设置、 │
│                     状态栏、AI 侧边栏、插件管理                  │
├──────────────────────────────────────────────────────────────┤
│ 编辑器内核（Milkdown / ProseMirror）：文档模型、事务、增量渲染、  │
│                     语法插件、序列化（唯一写盘出口）              │
├──────────────────────────────────────────────────────────────┤
│ 能力层：渲染缓存、Worker、快照、基准测试、平台渲染预设            │
├──────────────────────────────────────────────────────────────┤
│ 扩展层（L2）：插件 Worker 沙箱 + 权限网关 + 贡献点 API            │
│ 智能层（L3）：模型适配层（BYOK / 本地）+ 出域授权 + 建议事务      │
└──────────────────────────────────────────────────────────────┘
```

**硬性约束**：

1. 磁盘上的文件永远是标准 Markdown；任何功能不得要求用户先「导入库」
2. 重 IO、重计算优先放 Rust 侧或 Worker，前端主线程只承担交互
3. 配置、快照、索引、插件、密钥放用户目录应用专属文件夹，不污染文档工作区
4. 依赖引入需过体积/必要性评估；禁止引入功能重复的大型库
5. 内核替换是最后选项：若 Milkdown 无法满足 Round-Trip 与光标手感，先评估 CodeMirror 6 等备选，替换决策需单独评审并记录
6. **（v1.0 新增）唯一写盘出口**：AI 建议应用、插件写入、批量替换都必须经编辑器事务 → F-03 原子写入通道，进入 F-11 撤销栈
7. **（v1.0 新增）默认最小权限**：插件默认零权限、AI 默认离线且默认关闭；任何出域或越权动作需用户显式授权
8. **（v1.0 新增）扩展不进首屏**：插件与 AI 代码动态加载，冷启动路径不依赖网络、不依赖任何插件
9. **（v1.0 新增）失败隔离**：插件崩溃、模型不可用、索引损坏都不得影响编辑器输入与已保存文件

---

## 9. 里程碑与版本规划

> 目标排期为单人兼职节奏下的**估算**，实际以阶段验证结果为准；每个阶段退出条件不达标不进入下一阶段。CR-02/CR-03 使阶段 3 由 3～4 周上调为 4～6 周（估算）。

### 阶段 0：基线与原型验证（目标 1–2 周，估算）

- 实测 Typora 0.9.98 全部性能基线（第 6 章口径），校准指标表并记录校准结论
- **逐菜单、逐设置项盘点，产出 `docs/Typora功能清单.md` 正式版**（每项映射需求编号、阶段、验收方式），经本人确认后锁定为 L1 唯一依据
- 三件最高风险验证：即时渲染与标记隐藏手感、Round-Trip 无损、虚拟滚动可行性（含中文 IME）
- **F-23 预研**：`github-markdown-css` 作用域引入、Milkdown 多预设切换、平台对照测试集
- **（v1.0 新增）S0-7 公式引擎对照样本集（D-5）**、**S0-8 插件 Worker 沙箱可行性预研**、**S0-9 AI 出域授权与密钥存储方案预研**
- 产出：功能清单、交互 Checklist、基准脚本与合成基准文档、平台预设预研结论、风险结论（R1～R11）、校准后的指标表、三项新预研结论

**阶段 0 批次编号（v1.1 校订补齐定义，供 7.4、`UI设计规范.md` 与差距分析文档统一引用）**：此前 PRD 只定义了 S0-7～S0-9，S0-1～S0-6 仅出现在 `需求差距分析.md` 却被 7.4 与 UI 规范引用，属「引用未定义」，现补齐为单一事实源。

| 编号 | 批次 | 主要产出 |
|---|---|---|
| S0-1 | 功能清单逐项核对 + UI 校准采集 | 清单正式版、逐菜单/设置项实测证据、`docs/benchmarks/ui-contrast/` 截图与计算样式、UQ-01～UQ-07 结论 |
| S0-2 | 交互 Checklist | 7.2 六类逐项打勾，含物理按键人工确认 |
| S0-3 | 基准脚本与合成基准文档 | `docs/benchmarks/` 样本集 + 采集脚本 + 指标快照 |
| S0-4 | 平台预设预研（F-23） | 作用域隔离、多预设切换、平台对照测试集 |
| S0-5 | 风险结论 | R1～R20 阶段性书面结论（R3 为阻塞项） |
| S0-6 | 校准后的指标表 | 第 6 章目标值按 Typora 实测修订并记录原因 |
| S0-7 | 公式引擎对照样本集（D-5） | KaTeX vs MathJax v4 覆盖对照，阶段 0 退出前出结论 |
| S0-8 | 插件 Worker 沙箱可行性预研 | F-25 前置结论 |
| S0-9 | AI 出域授权与密钥存储预研 | F-29 前置结论 |

> UI 校准按 7.4 与 `UI设计规范.md` 第 5 章归入 **S0-1**，不新增阶段、不改变阶段退出条件。

**退出条件**：三项高风险均有明确结论（通过或确定替代方案）；R7/R8/R9 有书面结论；功能清单与基线数据入库并经本人确认；S0-7～S0-9 结论归档。**闸门保留（D-4）**：未通过不得启动阶段 1 全量开发，但零依赖批次可并行。

> **v1.2 执行口径**：本退出条件由 `docs/大模型开发契约.md` 的 **G-05** 机器判定，状态存 `docs/.gate-state.json`（人类维护、大模型只读）。未获批准时 `pnpm gates --stage=1` 返回退出码 2（BLOCK）；大模型不得自行把 `stage0.exit` 写成 `approved`（C-19）。

### 阶段 1：V0.1 MVP（目标 4–6 周，估算）

- 范围：F-01～F-04、F-06～F-08、F-11、F-12、F-14、F-15、F-16、F-19，F-20/F-21/F-22 的 P0 部分，M-2、M-5、M-6、M-8（**M-1 按 CR-65 方案 A 延至阶段 2，编号与需求保留、不在本阶段实现**）；F-24 中阶段 1 的补录项（Quick Open、滚动位置保留、键表、`Alt+↑/↓` 等）
- 即：文件工作区 + 即时渲染编辑器 + 源码模式 + 主题 + 快捷键 + 核心内存机制
- **退出条件**：Round-Trip 100+ 样本全绿；核心内存指标达标；可支撑本人日常写作；`csp` 与最小权限基线落地

### 阶段 2：V0.5 公测（目标 4–6 周，估算）

- 范围：F-05、F-09、F-10、F-13、F-17、F-18、F-23，F-20/F-21/F-22 的 P1 部分，**F-24 全部补齐项**，M-3、M-4、M-7、M-9，性能回归体系完整运行；**F-25 插件运行时进入联调**（并行，不占 L1 关键路径）
- **退出条件**：基准无回归；功能清单 P0/P1 项全部关闭；崩溃与数据丢失类缺陷清零；小范围试用反馈收敛；插件沙箱样例验证通过

### 阶段 3：V1.0 正式版（目标 4–6 周，估算）

- **L1 收口**：功能清单 100% 关闭、交互 Checklist 100% 关闭，打磨细节与帮助手册
- **L2 交付**：F-25 插件运行时 + F-26 首批 6 个官方插件全部验收
- **L3 交付**：F-28 AI 基础能力 + F-29 模型接入与隐私，4.12 六模块专项与 200 条评测集全达标
- 三平台打包（Windows 实测发布，macOS/Linux 出包）、自动更新、i18n 基础、无障碍基础、M-10 验收
- **分发**：Gitee + GitHub 双仓库同步并发布 Release；B 站、抖音等国内平台发布演示/教程，素材必须来自真实运行环境
- **退出条件**：**第 10 章 11 条全局验收全部通过**

### 阶段 4：V1.1 / V1.2 演进（持续迭代）

- F-27 插件市场、F-30 RAG 问答、P-07～P-12 六个插件、插件生态安全审计；F-31 按触发条件单独立项评审
- 每次 Typora 升级复核版本差异并补入功能清单

---

## 10. 全局验收标准（V1.0 发布门槛，11 条）

1. **数据安全**：原子写入 + 快照恢复全程可用；任何异常退出后无损坏文件、无内容丢失；**AI 与插件写入不绕过同一通道**
2. **Round-Trip**：100+ 样本集全部通过，粘贴清洗规则生效
3. **L1 功能对齐**：`docs/Typora功能清单.md` 全部条目（「不复制」除外）100% 关闭并附验收证据；交互 Checklist 100% 关闭（P1 遗留需有明确说明）；**7.4 的 UI 对照清单（61 条要求 + 12 条硬约束）100% 关闭**，数值已按 UI 规范第 5 章校准或登记为经本人确认的例外，且 AP-01～AP-16 反模式项全部排除
4. **内存性能**：第 6 章指标在基准机上全部达标且同口径优于 Typora；20 轮开关循环无泄漏；**启用插件与 AI 后劣化 ≤10%**
5. **大文档**：5 万字文档输入无肉眼卡顿，DOM 节点数符合虚拟滚动口径
6. **稳定性**：错误边界覆盖非核心模块；单块公式/图表渲染失败、单插件崩溃、AI 请求失败均不拖垮文档；公测期 P0 级崩溃清零
7. **版权合规**：产品内无 Typora 受版权保护的素材，主题仅通过用户自备方式加载；插件/AI 不分发第三方代码、模型权重或授权资产
8. **工程基线**：CI 自动构建、测试、Round-Trip、基准回归、chunk 体积报告可运行；README 与使用文档齐备
9. **插件体系（新增）**：F-25 沙箱/权限/生命周期与 3 个样例插件验收通过；F-26 首批 6 个官方插件逐项验收通过；卸载无残留
10. **AI 六模块（新增）**：4.12 全部模块落地；200 条评测集阈值全达标；**零未授权出域请求**；建议可撤销、RT 无损；失败降级不阻塞编辑
11. **数据能力（新增）**：第 15 章最小指标看板可用，指标可本地导出与清空，无强制遥测

---

## 11. 风险登记册与决策记录

> 概率 / 影响按 1～5 级主观评级，为**静态估算值**非统计结论；风险值 = 概率 × 影响，15～25 高 / 8～14 中 / 1～7 低。类别覆盖：需求、技术、合规、数据、进度、体验、运营。责任人统一为本人（研发/测试/产品），后续贡献者加入后另行指派。

| 编号 | 风险描述 | 类别 | 概率 | 影响 | 值 / 等级 | 应对 | 状态 |
|---|---|---|---|---|---|---|---|
| R1 | Milkdown/ProseMirror 无法完全达到 Typora 光标手感 | 技术 | 3 | 5 | 15 高 | 阶段 0 优先验证；CodeMirror 6/Vditor 备选评估 | 阶段 0 验证中 |
| R2 | Round-Trip 出现无法消除的格式差异 | 数据 | 3 | 5 | 15 高 | 100+ 样本集 + CI 阻断；差异白名单逐条评审 | 未闭环 |
| R3 | 虚拟滚动与编辑器定位、中文 IME 冲突 | 技术 | 4 | 4 | 16 高 | 阶段 0 专项预研，无结论不得退出阶段 0 | **阻塞中** |
| R4 | WebView2 多进程内存偏高，目标值不现实 | 技术 | 3 | 3 | 9 中 | 以实测基线校准；必要时改为「相对 Typora 百分比优势」表述 | 未实测 |
| R5 | **扩展层（L2/L3）挤占 L1 人力导致 100% 覆盖延期** | 需求/进度 | 4 | 4 | 16 高 | 2.3 裁决序 + 2.1 不可挤占原则；L1 未关闭不发布 | 持续 |
| R6 | 兼职投入导致排期失真 | 进度 | 4 | 2 | 8 中 | 以阶段退出条件为准，不以时间倒逼质量 | 持续 |
| R7 | MathJax v4 vs KaTeX 命令/宏覆盖差异 | 技术 | 4 | 4 | 16 高 | D-5 双轨：对照样本集 → 不达标则切换 MathJax v4 | 阶段 0 待决 |
| R8 | Mermaid 版本与图类型不全 | 技术 | 3 | 3 | 9 中 | 固定 11.13，逐图类型验收 | 待处理 |
| R9 | flowchart.js / sequence.js 是否纳入 | 需求 | 3 | 2 | 6 低 | 阶段 0 判定纳入或声明例外，结论书面化 | 待决 |
| R10 | PDF/打印引擎差异（书签、深色背景、中文字体） | 体验 | 3 | 3 | 9 中 | 导出对照样本逐项截图比对 | 待处理 |
| R11 | 1.14 新 UI 与 XSS / iframe sandbox 加固遗漏 | 合规/安全 | 3 | 4 | 12 中 | F-24 汇总卡 + F-21 安全模式验收 | 待处理 |
| R12 | **AI 文档内容出域引发隐私/合规问题** | 合规/数据 | 4 | 5 | **20 高** | 默认离线、逐次授权、范围可选、日志可清空、密钥入凭据库、零未授权出域验收 | 待落地 |
| R13 | **AI 幻觉 / 事实性错误被用户直接采用** | 数据/体验 | 4 | 4 | 16 高 | diff 建议 + 人工确认、评测集阈值、RAG 强制引用溯源、低置信标注 | 待落地 |
| R14 | 密钥泄露、模型供应商变更或停服 | 合规/运营 | 3 | 4 | 12 中 | 密钥不明文落盘、模型可插拔、本地 Ollama 兜底、连接测试与降级 | 待落地 |
| R15 | **插件沙箱逃逸、越权读写或性能拖累主编辑器** | 技术/合规 | 3 | 5 | 15 高 | Worker 隔离 + 默认零权限 + 配额/超时 + 签名校验 + 崩溃隔离验收 | 待落地 |
| R16 | **范围扩大（+L2/L3）导致 V1.0 整体失控** | 需求/进度 | 4 | 5 | **20 高** | CR-02/03 变更评估、V1.0 最小完整集切分、阶段 4 演进、每阶段硬闸门 | 已评估，持续监控 |
| R17 | **大模型自证通过 / 绕过门禁**：自行写「已通过」，或修改判定脚本、基线 hash、证据文件、白名单使门禁变绿 | 需求/合规 | 4 | 5 | **20 高** | C-18/C-19；G-02 对脚本自身取 hash；CI 独立运行同一脚本；退出码语义固定；门禁脚本改动须走 CR | v1.2 新增，持续监控 |
| R18 | **文档与代码漂移**：UI 规范第 1 章与 `src/styles/tokens.css` 数值不一致，或 `CLAUDE.md` 与执行契约脱节 | 技术/体验 | 3 | 4 | 12 中 | G-06 token 名与裸值校验；C-15 单一事实源；CR 流程同步入口文件 | v1.2 新增，持续监控 |
| R19 | **稳定性不可判定**：只有异常清单而无崩溃窗口分析与演练证据，保存过程强杀 / WebView 崩溃导致内容丢失却无人发现 | 技术/数据 | 3 | 5 | **15 高** | D-16 原子写入状态机 + journal；S-01～S-08 注入演练；G-13 校验演练证据；E-01～E-15 逐条映射机制 | v1.4 新增，持续监控 |
| R20 | **内存预算被当成实测值**：`[目标]` 初始分配未经 S0-1 校准即写成结论，或组件内写死数值绕过预算制 | 需求/技术 | 4 | 4 | **16 高** | D-17 预算单一事实源 + 生命周期台账；G-04 四态标记检查；G-14 校验 budget.json 合计与 M 映射；校准前禁止写 `[已校准]` | v1.4 新增，持续监控 |

### 11.1 已确认决策记录（v0.2 沿用，不漂移）

| 决策项 | 结论 |
|---|---|
| 桌面平台策略 | Windows 优先，V1.0 实测发布 Windows 安装包；macOS/Linux 保证可编译出包 |
| 自动保存 | 默认开启，停止输入 30 秒防抖或窗口失焦保存；间隔可配、可关闭 |
| 图片目录 | 默认文档同级 `./assets`，可修改 |
| 开源协议 | Apache-2.0 |
| 代码托管 | Gitee + GitHub 双仓库同步，Release 双平台发布 |
| 宣传渠道 | B 站、抖音等国内视频平台发布演示与教程，素材来自真实运行环境 |
| 对标范围 | Typora 已有功能全部纳入，不删减；功能清单逐项映射 |
| 平台预览 | 双模式并存：写作即时渲染 + GitHub/Gitee 预设，一键/分屏；动态元素静态模拟 |
| 远程能力 | V1.0 只处理本地 clone 仓库文件；URL 拉取由插件 P-11 在 V1.1 提供 |
| 基准样本 | 阶段 0 先建合成基准集（字数梯度、公式/图表/表格密集型），后续补真实文档 |

### 11.2 v1.0 新增决策记录

| 决策项 | 结论 | 来源 |
|---|---|---|
| 对标基线 | Typora 0.9.98 唯一基线 | D-1 / D-19 |
| 图床上传 | 纳入 V1.0，官方插件 P-01，不设 100% 覆盖例外 | D-2 |
| 主题口径 | 功能覆盖 = 主题机制覆盖，不复制官方主题资产 | D-3 |
| 阶段 0 闸门 | 保留硬闸门，零依赖批次可并行 | D-4 |
| 公式引擎 | KaTeX 默认 + 对照样本集，不达标切 MathJax v4 | D-5 |
| L2/L3 范围 | 纳入正式范围，V1.0 最小完整集 + V1.1/V1.2 演进 | D-6、CR-02/03 |
| 插件口径 | 自研运行时 + 官方插件集 + V1.1 市场；无付费墙/私有格式/强制账号 | D-7 |
| AI 默认态 | 默认离线、默认关闭、BYOK 或本地模型、不自动写盘 | 4.11、4.12 |
| 插件默认态 | 默认零权限、Worker 沙箱、按需加载不进首屏包 | F-25、8 章 |
| 评测集 | 200 条虚构中英混合样本，阈值见 4.12；劣化 >5% 阻断发布 | 4.12 |

---

## 12. 方案对比与选型说明

### 12.1 范围组织方案

| 方案 | 实现成本 | 开发复杂度 | 用户体验 | 风险 | 上线时间 | 综合评价 |
|---|---|---|---|---|---|---|
| A. L1+L2+L3 全部塞进 V1.0 一次性发布 | 高 | 高 | 功能一次到位但质量不可控 | 极高：质量红线与 100% 覆盖同时失守 | 最晚 | 不推荐 |
| **B. 三层分层 + 阶段硬闸门 + V1.0 最小完整集（推荐）** | 中 | 中 | 核心手感先稳，扩展逐步可用 | 可控：L1 不被挤占 | 可预期 | **推荐** |
| C. 维持 v0.2，只做 L1，插件与 AI 继续后置 | 低 | 低 | 无扩展能力 | 违反用户本轮明确指令 | 最早 | 拒绝 |

**推荐结论**：选 B。理由：用户要求 100% 覆盖 + 插件 + AI 三者同时成立，B 通过「正式范围 + 分层交付」同时满足范围与质量红线；A 会让 R5/R16（高风险）直接兑现；C 违反本轮指令。**不选原因**已列于表内。
**演进路径与触发条件**：本期 B（L1 优先、V1.0 交付 L2/L3 最小完整集）→ V1.1 开放第三方生态与 RAG（触发：第 10 章 11 条全过且功能清单 100% 关闭）→ V1.2 探索 Agent（触发：F-31 条件）。

### 12.2 插件架构方案

| 方案 | 实现成本 | 开发复杂度 | 用户体验 | 风险 | 上线时间 | 综合评价 |
|---|---|---|---|---|---|---|
| A. 主渲染进程内直接加载 JS 插件 | 低 | 低 | 插件能力最强 | **极高**：可直访 DOM/文件，崩溃拖垮编辑器 | 最早 | 拒绝 |
| **B. Worker 沙箱 + 声明式贡献点 + 权限网关（推荐）** | 中 | 中 | 能力够用、隔离可靠 | 可控：配额/超时/签名 | 中等 | **推荐** |
| C. 独立进程 / 独立 WebView 扩展 | 高 | 高 | 隔离最彻底 | 中：IPC 复杂、内存开销大 | 最晚 | 备选 |

**推荐结论**：选 B。理由：满足 F-25 的崩溃隔离、默认零权限、内存配额与 M-10，且与 Tauri 2 + Worker 架构一致；A 违反第 8 章硬约束 7/9；C 成本过高，与「低内存」红线冲突。**演进路径与触发条件**：本期 B → 若出现沙箱逃逸事件或插件确需原生能力（触发条件），评估 C 的独立进程隔离，单独评审后实施。

### 12.3 AI 接入方案

| 方案 | 实现成本 | 开发复杂度 | 用户体验 | 风险 | 上线时间 | 综合评价 |
|---|---|---|---|---|---|---|
| A. 内置某一家云模型 + 产品侧密钥 | 中 | 低 | 开箱即用 | **极高**：出域合规、密钥与成本、供应商绑定 | 早 | 拒绝 |
| **B. BYOK + 本地模型可插拔适配层 + 出域授权（推荐）** | 中 | 中 | 需配置一次，之后可控 | 可控：默认离线、可降级 | 中等 | **推荐** |
| C. 自研/内置本地推理引擎 | 高 | 高 | 离线体验最好 | 中：体积、硬件适配、维护成本 | 最晚 | 后续评估 |

**推荐结论**：选 B。理由：符合本地优先、默认离线、零产品侧成本、模型可插拔，且能同时服务「有 API Key」与「只用本地模型」两类用户；A 触发 R12/R14；C 与安装包 < 15 MB 目标冲突。**演进路径与触发条件**：本期 B → 若 V1.1 复盘显示「无 API Key 且强离线诉求」用户占比达到阈值（阈值按真实反馈设定，当前不编造），再评估内置轻量本地推理（C 的裁剪版）。

---

## 13. 用户角色与用户故事

### 13.1 用户画像

| 角色 | 特征 | 核心诉求 | 信息不足处的假设 |
|---|---|---|---|
| 迁移用户（核心） | 长期使用 Typora，已有主题与肌肉记忆 | 零学习成本、快捷键一致、原有 md 无损 | 假设其主题为用户自备的第三方 CSS，已标注待实测核对 |
| 开发者 | README/技术文档写作，用 Git 管理 | 标准 md、平台预设、Git 面板 | 假设以 Windows 为主 |
| 效率型用户（新增） | 需要图床、全文检索、双链、AI 改写 | 扩展能力可插拔、不出域 | 假设愿意自行配置模型或部署本地模型，已在 F-29 提供双路径 |
| 插件作者（V1.1 起） | 想扩展编辑器 | 稳定 API、明确权限、可调试 | 假设生态规模小，V1.0 只交付自研插件 |

### 13.2 用户故事卡（INVEST，GWT 验收）

```
US-01　所属：F-06 / F-08　优先级：Must
作为【Typora 迁移用户】，我想要【输入 Markdown 标记后立即看到渲染结果且磁盘内容不丢失】，以便【零成本迁移】
- Given 打开一份含 GFM 全语法的 md，When 逐语法输入标记并离开该块，Then 标记隐藏、渲染正确、序列化 RT 无损
- Given 输入过程中强制结束进程，When 重启打开，Then 内容为完整版本，无半截文件

US-02　所属：F-17 / F-26 P-01　优先级：Must
作为【写作者】，我想要【粘贴图片自动落盘并可选用图床上传】，以便【文档可迁移且能发布到博客】
- Given 未启用图床，When 粘贴截图，Then ./assets 生成图片且插入相对引用
- Given 已启用图床但网络不可用，When 粘贴截图，Then 回退本地引用并提示，不产生空链接

US-03　所属：F-25 / F-26　优先级：Must
作为【效率型用户】，我想要【按需启用全文检索、Git、双链等插件】，以便【不牺牲编辑器轻量与稳定】
- Given 插件未授权文件写权限，When 它尝试写文档，Then 被拒绝且给出明确提示，编辑器仍可输入
- Given 某插件死循环，When 触发配额/超时，Then 该插件被终止，编辑区无 >100 ms 长任务

US-04　所属：F-28 / F-29 / 4.12　优先级：Must
作为【写作者】，我想要【选中一段文字让 AI 改写并先审阅再应用】，以便【提升效率且不失控】
- Given 未授权出域，When 点击 AI 改写，Then 不发送任何文档内容，提示需授权或切换本地模型
- Given 已授权且生成建议，When 点击「应用」，Then 以可撤销事务写入、走原子写入通道、RT 无损
- Given 模型超时，When 请求失败，Then 原文不变、显示失败原因、编辑器不阻塞

US-05　所属：F-19 / F-24　优先级：Should
作为【迁移用户】，我想要【1.14 新增的只读模式、浮动工具栏、缩放与完整快捷键都可用】，以便【功能不缺口】
- Given 开启只读模式，When 尝试编辑，Then 编辑被拒绝且单击链接仍可打开
```

---

## 14. 业务流程与状态流转

### 14.1 文档生命周期状态机

```
未打开 → 已打开(编辑中) → 有未保存改动 → 保存中(原子写入) → 已保存
                              │                    └→ 失败(保留 .bak / 提示重试)
                              ├→ 外部变更且无本地改动 → 自动重载(提示)
                              └→ 外部变更且有本地改动 → 冲突弹窗(保留我的 / 采用磁盘 / 另存对比)
已打开(任意状态) → 关闭 → 释放模型/DOM/缓存/插件上下文/AI 上下文
```

### 14.2 AI 建议状态机

```
空闲 → 生成中(流式) → 建议待审阅 → 已应用(进入撤销栈) / 已放弃 / 重新生成
                    ├→ 超时/限流/拒答/低置信 → 降级态(草稿或明示失败) → 人工接管
                    └→ 任何失败 → 原文不变，编辑不阻塞
```

### 14.3 插件生命周期状态机

```
未安装 → 已安装(待授权) → 已启用 → 激活中 → 已激活 → 空闲(Worker 回收)
                              │            └→ 崩溃/超时 → 已停用(隔离，编辑器不受影响)
                              └→ 权限被撤销 → 已停用
任意状态 → 卸载 → 清理配置/索引/权限/缓存
```

### 14.4 主流程 / 分支 / 异常三层

- **主流程**：打开文件夹 → 打开 md → 即时渲染编辑 → 自动保存 → 导出 / 平台预设预览
- **分支**：启用插件扩展工作流；选中文本触发 AI 建议并审阅应用；切换源码/分屏/只读模式
- **异常**：见第 17 章；所有异常路径的共同底线是「已保存文件不损坏、编辑器可继续输入」

---

## 15. 数据与埋点（本地优先，指标口径四要素）

### 15.1 原则

**默认不采集、不上传**。所有指标本地存储于用户目录应用专属文件夹，用户可在设置中关闭、导出 CSV、一键清空；不采集文档正文、文件名明文（路径哈希化）、密钥、模型返回内容；不引入账号或设备指纹。示例数据与评测样本全部虚构。

### 15.2 指标口径表

| 指标 | 定义 | 口径与公式 | 排除项 / 歧义 |
|---|---|---|---|
| 功能清单关闭率 | L1 对标进度 | 已附验收证据的 T-xxx 条目数 ÷（清单总条目数 − 「不复制」条目数） | 「待实测」不计入分子；补录项计入分母 |
| Round-Trip 通过率 | 质量红线 | 通过样本数 ÷ 样本总数（100+） | 白名单差异需逐条评审并留记录，不计为失败也不静默放行 |
| 空闲内存基线 | 性能红线 | 见 6.1 采集口径（含 WebView2 子进程工作集之和） | 排除系统缓存波动；取静置 1 分钟后 10 次采集中位数 |
| 插件异常率 | 扩展层稳定性 | 崩溃/超时被隔离次数 ÷ 插件激活会话数 | 用户主动停用不计入分子 |
| AI 建议采纳率 | 智能层价值 | 点击「应用」次数 ÷ 成功生成建议次数 | 超时/拒答/用户取消不计入分母；「重新生成」按新建议计 |
| AI 首字延迟 | 智能层体验 | 请求发起到首字符渲染的墙钟时间，30 次中位数 | 仅固定测试机 + 本地小模型口径；云端模型单独分组，不混算 |
| 评测集通过率 | AI 质量闸门 | 4.12 各维度通过样本数 ÷ 200 | 按模型/提示版本分组，劣化 >5% 阻断发布 |

> 口径歧义已在表内逐项写明；后续若新增指标，须同时给出定义、公式、排除项，禁止只写指标名。

### 15.3 最小数据能力（每个版本至少 1 个核心指标看板）

**「范围关闭与健康度看板」**（本地开发者面板，M-9 扩展）：展示功能清单关闭率、RT 通过率、空闲内存基线、插件异常率、AI 建议采纳率与首字延迟；支持按版本导出快照到 `docs/benchmarks/dashboard/`，供每个阶段退出评审复盘。V1.0 验收第 11 条要求该看板可用。

---

## 16. 权限与安全

### 16.1 插件权限矩阵（默认零权限，逐项授权、可撤销）

| 权限 | 默认 | 范围 | 授予方式 | 撤销后行为 |
|---|---|---|---|---|
| 读取当前文档 | 拒绝 | 当前文档 | 安装/首次使用时勾选 | 立即停止读取，插件降级 |
| 写入当前文档 | 拒绝 | 当前文档（必须走原子通道） | 单独授权 + 二次确认 | 停止写入，已写入内容可通过撤销栈回退 |
| 读取工作区文件 | 拒绝 | 当前工作区，可限定子目录 | 单独授权 | 停止访问 |
| 网络访问 | 拒绝 | 声明的域名白名单 | 单独授权并展示域名 | 阻断出域 |
| 剪贴板 | 拒绝 | 仅用户主动触发时 | 单独授权 | 停止访问 |
| 执行外部命令 | 拒绝 | 白名单命令 | 单独授权 + 每次确认 | 禁止执行 |
| 注册 UI 贡献点 | 允许（只读型） | 菜单/状态栏/侧栏 | 无需授权 | 撤销后移除 UI |

### 16.2 AI 数据出域与密钥

- **出域授权**：首次启用模型、切换模型、扩大上下文范围时均需确认；授权按「逐次 / 当前会话 / 指定工作区」三档，可随时撤销；未授权时**零出域请求**（第 10 章验收核验）
- **上下文最小化**：只发送用户显式选择的范围；发送前展示将发送的字符数与范围；提供脱敏提示
- **密钥**：存 OS 凭据库；不明文落盘、不进日志、不进导出配置、不进错误上报
- **文档信任**：未信任文档禁用脚本/外部内容与 iframe 执行（F-21）；AI 与插件不得改变文档信任级别

### 16.3 应用与供应链安全

- Tauri `csp` 显式配置（当前代码 `csp: null` 为已知缺口，阶段 1 前补齐）、`capabilities` 最小权限集
- 第三方插件签名校验（V1.1）；依赖引入前过体积与必要性评估；不加载未签名远程代码
- 本地日志文件不含文档正文与个人信息，可一键清空

---

## 17. 异常处理清单

| 编号 | 异常场景 | 期望行为 | 关联需求 |
|---|---|---|---|
| E-01 | 保存过程中断电 / 强杀进程 | 重启后为保存前或保存后的完整版本，无半截文件；`.bak` 可用 | F-03 |
| E-02 | 外部修改与本地未保存改动冲突 | 三选一弹窗，绝不静默覆盖 | F-04 |
| E-03 | 目录无权限 / 扫描中文件被删 | 明确提示、标记失效、不崩溃 | F-01 |
| E-04 | 单块公式 / Mermaid 语法错误 | 只影响该块，降级显示源码 | F-10 |
| E-05 | 未信任文档含脚本 / 恶意 iframe | 脚本不执行，显式信任后才放行 | F-21、R11 |
| E-06 | 插件崩溃 / 死循环 / 越权 / 内存超配额 | 终止并隔离该插件，编辑器输入不受影响，本地留痕 | F-25、M-10 |
| E-07 | 插件写入失败 / 权限被撤销 | 不产生半截文件，写入可撤销 | F-03、F-25 |
| E-08 | 图床上传失败 / 断网 / 上传器缺失 | 自动回退本地引用并提示，不产生空链接 | F-17、P-01 |
| E-09 | AI 超时 / 限流 / 密钥失效 / 模型不可用 | 明示原因、原文不变、可降级本地模型或离线入口，不伪造输出 | F-29、4.12 |
| E-10 | AI 拒答 / 内容策略拦截 / 低置信 | 原样展示原因或标注「仅供参考」，人工接管 | 4.12 |
| E-11 | 用户未授权出域却触发 AI | 零请求、给出授权或本地模型指引 | F-29、16.2 |
| E-12 | 全文索引损坏 / 重建中 | 基础搜索仍可用，明示索引状态，不阻塞编辑 | P-02 |
| E-13 | 编码探测失败 / 混杂行尾 | 提示手动选择编码，不静默改写文件 | F-21 |
| E-14 | 导出目标格式缺少 Pandoc / 打印失败 | 选项禁用并给安装指引，或明确失败原因 | F-18 |
| E-15 | 自动更新失败 / 回滚 | 保留当前可用版本，提示重试 | 阶段 3 |

---

## 18. 上线计划、依赖就绪度与上线后验证

### 18.1 依赖就绪度三档分级（阻塞 = 未就绪不上线；并行 = 联调前就绪；可绕过 = 有替代方案）

| 依赖项 | 所属系统 | 当前就绪状态 | 分级 | 最晚就绪时限 | 影响与替代方案 |
|---|---|---|---|---|---|
| Typora 基线安装与实测（0.9.98） | 外部环境 | 0.9.98 已安装（`D:\Program Files\Typora`，ProductVersion=0.9.98），逐项实测待完成 | 并行 | 阶段 0 退出评审前 | CR-10 已将基线由 1.14.15 改为 0.9.98（1.14.15 付费不可装）；阻塞解除，功能清单核对与性能基线校准待完成 |
| 虚拟滚动 + 中文 IME 结论 | 技术预研 | **已结论：方案 A（CR-65，V1.0 不含虚拟滚动，R3 在 V1.0 不成立；M-1 延至阶段 2，S-07 记 N/A）** | 已消解（V1.0） | 阶段 0 退出评审前 | 阶段 0 R3 阻塞项由书面结论消解；stage0.exit 仍须人类审批；M-1 阶段 2 实现时须重评 IME 风险 |
| 公式引擎对照结论（D-5） | 技术预研 | 未开始 | **阻塞** | 阶段 0 退出评审前 | 决定 F-10 用 KaTeX 还是 MathJax v4 |
| 插件 Worker 沙箱可行性 | 技术预研 | 未开始 | 并行 | 阶段 2 联调前 | 不达标则改方案 C（独立进程），单独评审 |
| OS 凭据库密钥存储 | Tauri / OS | 未验证 | 并行 | 阶段 3 开发前 | 不达标则降级为「仅本地模型 + 不保存密钥」 |
| 200 条 AI 评测集 | 测试资产 | 未开始 | 并行 | 阶段 3 验收前 | 无评测集则 L3 不验收 |
| 模型供应商 API / 本地 Ollama | 外部服务 | 用户自备 | 可绕过 | — | 无网络时用本地模型或纯离线编辑，产品功能不缺失 |
| Pandoc | 外部工具 | 用户自备 | 可绕过 | — | 未安装时禁用相关导出/导入项，内置 HTML/PDF 兜底 |
| 插件签名与仓库清单 | 生态 | V1.1 需求 | 可绕过 | V1.1 前 | V1.0 仅自研官方插件，不需要市场 |
| CI 与基准脚本 | 工程设施 | 未建立 | 并行 | 阶段 1 退出前 | 人工执行临时替代，但不得作为长期方案 |

### 18.2 上线后验证（V1.0 发布后 7 日内）

1. 用本人真实日常写作 ≥3 篇文档跑一遍主流程（非合成样本），记录异常
2. 采集一次完整指标快照并归档到 `docs/benchmarks/dashboard/`，与阶段 3 基线对比
3. 按第 10 章 11 条逐条复核验收证据；缺陷按 P0/P1/P2 分级，P0 立即修复
4. 复核功能清单是否有 Typora 版本差异，形成 v1.0 复盘记录（含指标看板结论）

---

## 19. 附录

### 19.1 需求追踪矩阵（RTM）

> 「验收证据」列为关闭该需求必须产出的证据；「状态」为 2026-11-11 静态盘点结论（阶段 0 未退出，代码仍为验证骨架）。每次阶段退出评审须逐卡更新状态。

| 编号 | 需求 | PRD 章节 | 目标阶段 | 验收证据 | 状态 |
|---|---|---|---|---|---|
| F-01～F-05 | 文件与工作区 | 4.1 | 阶段 1/2 | 文件树与原子写入验收、冲突弹窗录屏 | 未开始 |
| F-06～F-11 | 编辑器内核 | 4.2 | 阶段 1/2 | 逐语法交互记录、100+ RT 样本、公式对照集 | 部分（技术结论，非交付） |
| F-12～F-14 | 视图与导航 | 4.3 | 阶段 1/2 | 大纲/模式/搜索验收 | 未开始 |
| F-15 | 主题系统 | 4.4 | 阶段 1 | 用户自备主题导入截图 | 部分（临时依赖） |
| F-16～F-17 | 图片 | 4.5 | 阶段 1/2 | 落盘与图床回退验收 | 未开始 |
| F-18 | 导入导出 | 4.6 | 阶段 2 | 各格式导出/导入对照样本 | 未开始 |
| F-19 | 快捷键与菜单 | 4.7 | 阶段 1 | 清单第 4 章逐键打勾 | 未开始 |
| F-20～F-22 | 其余功能全覆盖 | 4.8 | 阶段 1/2 | 逐语法闭环与设置面板核对 | 未开始 |
| F-23 | 平台渲染预设 | 4.9 | 阶段 0 预研 / 阶段 2 | 平台对照测试集 | 未开始（预研未启动） |
| F-24 | 1.10～1.14 补齐 | 4.10 | 阶段 0 判定 / 阶段 1/2 | 10 组逐项核对记录 | 未开始（文档已定义） |
| F-25 | 插件运行时与 SDK | 4.10 | 阶段 2 联调 / 阶段 3 | 3 个样例插件验收 | 未开始 |
| F-26 | 官方插件集 | 4.10 | 阶段 3（首批 6）/ V1.1（其余 6） | 逐插件测试用例 | 未开始 |
| F-27 | 插件市场 | 4.10 | V1.1 | 签名/未签名安装验收 | 计划内（后续版本） |
| F-28 | AI 基础能力 | 4.11 | 阶段 3 | 200 条评测集报告 | 未开始 |
| F-29 | 模型接入与隐私 | 4.11 | 阶段 3 | 零出域核验、密钥扫描 | 未开始 |
| F-30 | RAG 问答 | 4.11 | V1.1 | 引用溯源评测 | 计划内（后续版本） |
| F-31 | AI Agent | 4.11 | V1.2 探索 | 单独立项评审 | 计划内（探索） |
| M-1 | 虚拟滚动 | 6.2 | **阶段 2（CR-65 方案 A 延后）** | `S-07.json`、DOM 节点数采集 | **N/A（V1.0 不实现，阶段 2 落地时补验）** |
| M-2～M-9 | 内存机制 | 6.2 | 阶段 1/2 | 基准快照、泄漏冒烟 | 未开始 |
| M-10 | 插件与 AI 资源隔离 | 6.2 | 阶段 3 | 扩展开销指标、死循环隔离验收 | 未开始 |
| UI 规范（61 条 + 12 条硬约束） | 界面逐项对照 | 7.4 / `docs/UI设计规范.md` | 阶段 0 校准 / 阶段 1～3 实现 | 截图对照、`computed-styles.json`、`dom-metrics.json`、六态矩阵 | 未开始（待用已装 0.9.98 校准） |
| **执行契约（C-01～C-22 / G-01～G-15）** | 大模型开发过程门禁 | **第 20 章** / `docs/大模型开发契约.md` / `scripts/check-gates.mjs` | 全程（自 v1.2 生效） | `docs/benchmarks/gates/last-run.json`、`docs/evidence/`、CI workflow 日志、退出码 | **已生效**（doc 层门禁可运行；实现层待对应阶段产出） |
| **稳定性与内存执行层（FD-01～FD-08 / S-01～S-08 / M-1～M-10 实现规格）** | 把 6.2 与第 17 章要求翻译成机制与判定 | **6.4** / `docs/稳定性与内存优化方案.md` / `docs/benchmarks/memory/budget.json` / `scripts/collect-memory.mjs` | 阶段 0 校准 / 阶段 1～3 实现 | `pnpm gates --stage=stability` 的 G-13～G-15、演练 `S-*.json`、`run-*.json` 采集报告 | 未开始（v1.4 定义；当前 3 门禁判 FAIL） |

### 19.2 RICE 优先级评分卡（估算口径，不跨项目横比）

> **口径说明**：本项目无真实用户与埋点数据，Reach 为「每 100 次写作会话中预期触达该能力的会话数」（**产品判断估算值，量纲 0–100，非实测**）；Impact 取 3/2/1/0.5/0.25；Confidence 取 100%/80%/50%；Effort 单位＝**人日（估算，单人兼职）**，与通用模板的「人月」量纲不同但公式一致；RICE 分 = R×I×C÷E。RICE 不覆盖硬依赖，须与 2.3 裁决序合并使用。

| 需求 | Reach（估算） | Impact | Confidence | Effort（人日，估算） | RICE 分 | 序位 | 决策理由 |
|---|---|---|---|---|---|---|---|
| F-21 安全基线（CSP/最小权限） | 100 | 2 | 100% | 1.0 | 200 | 1 | 零依赖、高杠杆、合规底线，最先做 |
| M-6 / M-7 配置补齐（chunk 报告 + Release 优化） | 100 | 1 | 100% | 0.5 | 200 | 1（并列） | 零成本配置缺口，与上一项同批清掉 |
| F-08 Round-Trip + CI | 100 | 3 | 100% | 2.5 | 120 | 3 | 质量红线，样本集可立即建，任一失败阻断合并 |
| F-29 模型接入与隐私 | 45 | 3 | 80% | 8 | 13.5 | 4 | L3 的前置与最高风险项（R12），先于 AI 功能落地 |
| F-24 1.14 补齐 | 60 | 2 | 80% | 8 | 12 | 5 | L1 覆盖硬要求，随阶段 1/2 并行消化 |
| F-28 AI 基础能力 | 45 | 2 | 80% | 12 | 6 | 6 | 用户明确要求，但依赖 F-29，排在隐私之后 |
| L1 编辑器核心闭环 | 100 | 3 | 100% | 60 | 5 | 7 | 分数低是因人日大，但属**硬依赖 Must**，不按 RICE 降序执行 |
| F-25 插件运行时 | 35 | 2 | 80% | 12 | 4.7 | 8 | L2 前置，阶段 2 联调 |
| F-26 官方插件集（首批 6） | 35 | 2 | 80% | 18 | 3.1 | 9 | 依赖 F-25，阶段 3 交付 |
| F-30 RAG 问答 | 20 | 1 | 50% | 15 | 0.67 | 10 | 分数低且依赖本地索引，记 V1.1 |
| F-31 AI Agent | 10 | 1 | 50% | 20 | 0.25 | 11 | 分数最低、风险最高，记 V1.2 探索并设触发条件 |

> 全部 RICE 分按 `Reach × Impact × Confidence ÷ Effort` 核算：200 / 200 / 120 / 13.5 / 12 / 6 / 5 / 4.7 / 3.1 / 0.67 / 0.25，与表内数值一致。

**取舍说明**：选 F-21/F-08/M-6/M-7 先做，因其为零依赖高杠杆且守住安全与质量红线；**不选** F-30/F-31 进入 V1.0，依据是分数低 + 依赖未就绪 + R16 范围失控风险，但**保留在后续版本池而非砍掉**；L1 核心虽然 RICE 分低，依裁决序仍为 Must，不以 RICE 覆盖关键路径。

### 19.3 MoSCoW 收口

| 桶 | 内容 |
|---|---|
| **Must** | 阶段 0 退出条件；F-03 原子写入；F-08 RT+CI；F-21 安全基线；L1 全部对标点；F-25/F-26 首批 6 插件；F-28/F-29 与 4.12 六模块；M-1～M-10；第 10 章 11 条验收 |
| **Should** | F-24 全部补齐项；F-23 平台预设；F-27 插件市场（V1.1）；F-30 RAG（V1.1）；P-07～P-12（V1.1）；导出与主题细节深化 |
| **Could** | F-31 Agent（V1.2）；macOS/Linux 体验完善；更多平台预设；插件生态评级 |
| **Won't** | 2.2 的 8 项 + 5.2 的版权/平台差异项 |

### 19.4 PRD 完整度自查与评审自查

| 检查项 | 结果 | 落点 |
|---|---|---|
| 15 段结构齐全 | 通过 | 0.5 索引表 |
| 逐卡验收可测、无模糊词 | **通过（口径已按产物实况校正）** | 第 4 章 31 张 F 卡采用**描述式验收 + 量化阈值**（非 GWT 格式），13.2 关键用户故事卡采用 GWT；两者均可被测试用例直接引用。原自查写「GWT 逐卡」与产物不符，已改；性能与 AI 阈值均量化 |
| 指标口径四要素（定义/公式/排除项/歧义） | 通过 | 15.2 |
| 方案对比 ≥2 个 + 推荐结论 + 演进路径与触发条件 | 通过 | 第 12 章 3 组 |
| 依赖三档分级 + 最晚就绪时限 | 通过 | 18.1 |
| RTM（需求 ↔ 章节 ↔ 阶段 ↔ 验收证据 ↔ 状态） | 通过 | 19.1 |
| 需求变更评估表 | 通过 | 0.2 |
| 评审反馈决策表（采纳 / 部分采纳 / 拒绝 + 理由 + 修订落点） | 通过 | 0.2.1（10 条逐条收敛）、0.3 裁决 7 项、12.1/12.3 方案拒绝项、4.10 F-24 汇总卡 |
| AI 六模块专项 + 量化阈值 + 降级接管 | 通过 | 4.12 |
| 最小数据能力（≥1 核心指标看板） | 通过 | 15.3 |
| 风险登记册（7 类 + 概率×影响） | 通过 | 第 11 章 R1～R20 |
| 优先级 RICE + 决策理由、MoSCoW 收口 | 通过 | 19.2、19.3 |
| 评审自查 8 项（目标/范围/验收/依赖/风险/资源/优先级/干系人） | **7 项通过 / 1 项待确认** | 1.3、2.1、第 10 章、18.1、第 11 章、9 章、19.2、0.2。待确认项＝**干系人一致**：功能清单与 D-1～D-7 尚需本人书面确认后锁定（见 `docs/需求审查报告.md` RC-01） |
| 数字口径核对（估算值均标注、无合计错误） | 通过 | 全文「估算」标注；RICE 分按公式核算 |
| 原创与合规、PII 脱敏、无绝对化承诺 | 通过 | 7.3、16 章、4.12 合规提示、文末声明 |
| **执行层可判定（需求面向大模型）** | **v1.2 补齐** | 第 20 章 + `docs/大模型开发契约.md`：22 条约束逐条含判定方式、12 道门禁含触发点/命令/失败动作/证据、证据 JSON 必填字段、开工 5 步与收工 6 步、61 条 UI 断言分类；判定主体为脚本，大模型不得自证通过 |

### 19.5 遗留问题（不阻塞主流程，跟踪即可）

1. 本机未安装 Typora 1.14.15（付费不可装，CR-10 已改以已装 0.9.98 为基线），功能清单逐项「已核对」与性能基线校准仍待完成（阶段 0 待办，非文档遗留）
2. R7/R8/R9 的公式引擎、Mermaid 图类型、flowchart/sequence 纳入结论待阶段 0 书面产出
3. AI 评测阈值与 F-31 触发条件中的用户占比阈值，须在拿到真实反馈后按实测设定，当前不编造数值
4. 差距分析文档 `docs/需求差距分析.md` 为基于 PRD v0.2 的历史快照，范围口径以**本文当前生效版本**为准
5. **UQ-07**：重新打开已关闭标签后的撤销栈恢复策略待按 0.9.98 实测定稿（F-02）；实测前按「不恢复 + 一次性提示」实现，结论后同步改写 F-02 与交互 Checklist。**作用域已澄清（CR-60 / D-34）**：本条**只约束正常关闭后的撤销栈**，不含崩溃恢复——S-06 / FD-02 的未保存内容恢复走 Rust 侧草稿区（默认开启、保留 7 天、确认前不写盘），恢复后撤销栈重置为初始态，与本条结论一致；CR-23/CR-58 曾记为「S-06 与 UQ-07 冲突」，属误引申，自此不再作为 S-06 的阻塞项
6. UI 校准证据目录 `docs/benchmarks/ui-contrast/`、固定样张 `sample.md` 与采集脚本尚未建立，61 条 UI 要求目前无一可打勾（属 S0-1 待办，非文档缺陷）
7. **UQ-08**：控件内部 padding（`2px / 6px / 10px`）与 UI-S01「间距只取刻度」口径冲突，已登记于 `docs/UI设计规范.md` 5.3；S0-1 校准前 G-06 按严格口径判定，命中即 FAIL，不得自行加白名单或改数值（契约 7.2）
8. **RC-01 / RC-02 收口**：功能清单默认视为已锁定（实测核对降级为 S0-1 证据补齐，不阻塞范围），但 G-12 发布门禁前仍须书面确认记录；UI 例外上限默认 6 条、限版权合规 / 系统原生感 / 可访问性三类。两项均可经 CR 推翻，详见 `docs/大模型开发契约.md` 7.2

### 19.6 资料来源

- Typora 官方 stable channel（1.14.15～1.8.6 更新日志）：`https://typora.io/releases/stable.html`
- Typora 官方快捷键表 / Quick Start / Markdown Reference / Export / Pandoc 文档：`https://support.typora.io/`
- 项目内部（**按 D-13，均引用当前生效版本，版本号以各文档文首为准，本文不硬编码**）：`docs/Typora功能清单.md`（T-001～T-073、键表、交互 Checklist、补录与矛盾）、`docs/UI设计规范.md`（61 条逐项要求、design token、反模式、校准流程、大模型实现契约）、`docs/大模型开发契约.md`（约束、门禁、证据、执行协议）、`scripts/check-gates.mjs`（唯一判定主体）、`docs/需求差距分析.md`（基于 PRD v0.2 的历史快照，仅 RTM 现状列可参考）、`docs/需求审查报告.md`（第一轮结论，历史留痕）、`docs/需求审查报告-第二轮.md`（**第二轮结论，冲突时以此为准**）、`docs/阶段0-骨架验证报告.md`（技术结论）、`docs/环境搭建.md`（工具链实测）、`docs/UI骨架验证.md`（UI 骨架阶段实测记录；文中 0.9.48 仅作骨架参考、**非对标基线**，headless 度量不替代真实窗口证据）、`docs/稳定性与内存优化方案.md`（故障域、原子写入状态机、恢复序列、隔离降级矩阵、注入演练、内存预算、方案对比、M-1～M-10 实现规格）、`docs/benchmarks/memory/budget.json`（机读预算）、`scripts/collect-memory.mjs`（原始测量采集，不判通过）
- 需求变更来源：用户 2026-11-11 指令「100% 覆盖 Typora 已有全部功能，还要加上其他插件功能，AI 相关的功能」；用户 2026-11-12 指令「需求文档是给大模型开发项目用的」（CR-05 / D-8～D-12）；用户 2026-11-12 指令「更新，然后再次帮我审查一遍」（CR-07 / D-13～D-14）；用户 2026-11-12 指令「稳定性怎么解决，内存优化怎么做的」（CR-09 / D-16～D-18）

---

## 20. 大模型开发执行契约（v1.2 新增，过程门禁）

> **唯一依据**：`docs/大模型开发契约.md` 当前生效版本（版本号以该文档文首为准）。本节只做需求基线侧的挂接与边界声明；约束、门禁、证据格式与执行协议的**完整定义以该契约为准**。本节与其冲突时，**范围与优先级以本文为准，执行与判定以契约为准**。按 D-14，审查结论以最后一轮报告为准，两轮报告均已进入契约 1.1 加载协议。

### 20.1 效力与读者

| 项 | 口径 |
|---|---|
| 首要执行者 | **大模型（AI 编码 Agent）**；人类仅保留范围变更批准、口径确认、例外批准、阶段/发布放行 4 类权限（D-8） |
| 加载入口 | `CLAUDE.md` → 契约 → PRD → UI 规范 → 功能清单，顺序不可颠倒 |
| 基线只读 | 以 `docs/.gate-baseline.json` 清单为准（5 份基线文档 + `稳定性与内存优化方案.md` + 门禁脚本），未经 CR 不得编辑（C-01、D-10、G-02） |
| 判定主体 | `scripts/check-gates.mjs` + 证据文件；大模型不得自证通过（C-18）、不得绕过门禁（C-19） |
| 生效范围 | 本仓库任何由大模型发起的读取、编码、改配置、提交、打勾、发版动作 |

### 20.2 与产品验收的边界（防止两套体系混淆）

| 体系 | 对象 | 条目 | 判定 |
|---|---|---|---|
| **过程门禁**（本章 / 契约） | 开发动作能不能进行 | G-01～G-15 | 脚本退出码 0/1/2/3 |
| **产品验收**（第 10 章） | 产品本身达不达标 | **11 条，v1.2 不变** | 证据 + 人工放行 |

过程门禁未通过，不得开始对应的产品验收；产品验收 11 条的编号、数值与门槛本版一律未改。

### 20.3 约束与门禁摘要

| 组 | 编号 | 内容 | 判定 |
|---|---|---|---|
| 范围与基线 | C-01～C-05 | 基线只读、禁止静默删减、禁止提前插入后置能力、优先级不可挤占、版权红线 | G-02 / G-03 / G-11 |
| 事实与表述 | C-06～C-09 | 五态标注、禁止推断当结论、禁用词、估算标注 | G-04 |
| 实现与数据 | C-10～C-14 | 唯一写盘出口、磁盘纯 `.md`、不静默覆盖外部变更、默认最小权限、失败隔离 | 第 8 章硬约束 + F-03/F-11/F-21 验收 |
| 界面 | C-15～C-17 | token 单一事实源、UI 不改数据、CSS 作用域隔离 | G-06 / G-07、UI-K04/K05/K11 |
| 执行与门禁 | C-18～C-22 | 禁止自证通过 / 绕过、歧义停问、证据先于状态、原子化改动 | 全部 G |

**门禁四级**：开工（G-01～G-04）→ 提交（G-06 / G-09 / G-10）→ 阶段准出（G-05 / G-11）→ 发布（G-08 / G-12）。另有**专项门禁** G-13～G-15（`stage=stability`，稳定性机制与演练 / 内存预算与生命周期 / 采集与回归），在 `stability` 与 `release` stage 生效，`doc` stage 输出 SKIP。每条含触发点、判定命令、通过条件、失败动作、证据路径与需求映射，见契约 3.1。**阶段 0 退出由 G-05 判定**（第 9 章已挂接）。

### 20.4 UI 的机读形态（承接 7.4，D-11）

| 层 | 文件 | 角色 |
|---|---|---|
| 规范层（人读） | `docs/UI设计规范.md` 第 1 章 | 61 条要求、12 条硬约束、token 定义与阈值 |
| 机读层（单一事实源） | `src/styles/tokens.css` | CSS 变量实际值，组件唯一可引用对象 |
| 判定层 | `scripts/check-gates.mjs` + `docs/benchmarks/ui-contrast/` | 裸值扫描、token 名一致性、证据 JSON 字段校验 |

61 条按 A 静态扫描 / B DOM 度量 / C 计算样式 / D 截图比对 / E 性能采样 / F 人工确认 六类断言分类；D、F 类不得由大模型自行判通过。当前 61 条全部 `☐`（RC-04），证据目录归 S0-1 建立。例外仅限版权合规、系统原生感、可访问性三类，默认合计上限 6 条（RC-02 默认降级，可经 CR 推翻）。

### 20.5 变更与停问

- 命中 UQ-01～UQ-08、RC-01/RC-02、R3、D-5 或任何需求冲突时，大模型须**停止实现并提问**（C-20）；契约 7.2 给出默认降级规则，避免等待卡死，降级不构成擅自决定。
- 任何基线改动走 CR 六步：变更评估 → 裁决 → 升版本 → 同步入口与单一事实源 → 重新生成 `docs/.gate-baseline.json` → 跑 `pnpm gates --stage=doc` 确认 G-02 转 PASS。
- 修改门禁脚本的检查逻辑、白名单或适用阶段同样须走 CR；脚本自身纳入 G-02 的 hash 基线。

### 20.6 新增风险

R17（大模型自证通过 / 绕过门禁，20 分高）、R18（文档与代码漂移，12 分中）已并入第 11 章；v1.4 另并入 **R19**（稳定性不可判定，15 分高）与 **R20**（内存预算被当成实测值，16 分高），应对见 6.4 与 `docs/稳定性与内存优化方案.md`。

---

> 合规声明：本文原创撰写，不抄袭、不侵权、不踩红线；仅描述通用功能项与交互口径，不含任何第三方产品的专有文案、视觉或主题源码。涉及第三方产品对标、模型服务条款、数据出域与个人信息处理的实现细节，请在开发前结合公司法务与合规要求确认。
