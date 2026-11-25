# xinfeimd 项目规则（AI 协作必读）

| 项 | 内容 |
|---|---|
| 文档版本 | **v1.15**（2026-11-25 CR-64 同步；规则本体未改；模态统一布局规范见 UI 规范 3.1，G-08 打勾数与 G-12 BLOCK 不变） |
| 版本口径 | 各基线文档版本号以 `docs/PRD.md` 文首为唯一事实源（D-13）；本表不硬编码其他文档版本号 |

> **本文件是入口，不是规则本体。** 完整的约束、门禁、证据格式与执行协议在 **`docs/大模型开发契约.md`**（与 PRD 同级强制）。开始任务前先按下方顺序加载，再动手。

## 0. 执行者定位（先读这一条）

本项目由**大模型（AI 编码 Agent）作为首要执行者**开发。人类只保留 4 类权限：范围变更批准（CR）、需求口径确认（UQ / RC）、例外批准、阶段退出与发布放行。其余实现、自检、证据采集、状态回写由大模型完成。

**大模型不得自证门禁通过**（契约 C-18）。唯一判定主体是 `pnpm gates` 与证据文件；回复中写「已通过 / 已完成 / 已对齐」必须附门禁命令的完整输出与 `docs/benchmarks/gates/last-run.json` 路径。

## 1. 加载顺序（不可颠倒）

| 序 | 文件 | 权限 |
|---|---|---|
| 1 | `CLAUDE.md`（本文件） | 入口 |
| 2 | `docs/大模型开发契约.md` | **只读基线** |
| 3 | `docs/PRD.md` 当前生效版本 | **只读基线** |
| 4 | `docs/UI设计规范.md` 当前生效版本（涉及界面时） | **只读基线** |
| 5 | `docs/Typora功能清单.md` 当前生效版本（涉及功能对齐时） | **只读基线** |
| 6 | `docs/需求审查报告.md`（第一轮）/ `docs/需求审查报告-第二轮.md`（第二轮，**结论冲突时以此为准**，D-14）/ `docs/需求差距分析.md`（仅为 PRD v0.2 历史快照，**不得作为范围依据**） | 只读留痕 |
| 7 | `docs/稳定性与内存优化方案.md`（涉及保存、崩溃、内存、性能、F-03/F-04、6.2、第 17 章时必须加载；故障域、原子写入状态机、恢复序列、内存预算、M-1～M-10 实现规格） | **只读基线**（纳入 G-02 hash） |

加载后执行 `pnpm gates --stage=doc`，按退出码语义行动：0 继续 / 1 修复后重跑 / 2 停止并申请人类放行 / 3 报告错误。**不得跳过、不得改判定逻辑、不得用 `--force` 绕过**（C-19）。

## 2. 项目定位与技术栈

- 本地优先的桌面 Markdown 编辑器，L1（Typora 0.9.98 已有功能 100% 覆盖）为发布硬门槛；L2 插件 / L3 AI 为正式范围但不得挤占 L1。
- Tauri 2 + Vue 3 + TypeScript + Milkdown 7（ProseMirror）；Apache-2.0；主平台 Windows。
- 磁盘永远是标准 `.md`：无私有库、无私有格式、无强制云同步、无账号体系。
- 对标基线唯一版本 **Typora 0.9.98**；范围唯一依据 `docs/Typora功能清单.md` 的 T-xxx 条目。

## 3. 目录约定

- 前端 `src/`，组件 `src/components/`，样式 `src/styles/`（**`src/styles/tokens.css` 是 design token 唯一事实源**）。
- 后端 `src-tauri/src/`；文档 `docs/`；门禁脚本 `scripts/check-gates.mjs`；证据 `docs/evidence/` 与 `docs/benchmarks/`。
- 只在本仓库目录内产出，临时文件放系统临时目录，不进仓库。

## 4. 硬约束摘要（完整 22 条见契约第 2 章 C-01～C-22）

| 编号 | 一句话 |
|---|---|
| C-01 | 基线文件（清单见 `docs/.gate-baseline.json`，现含 5 份基线文档 + 稳定性与内存方案 + 门禁脚本 + `.gate-state.json` + `budget.json` + `collect-memory.mjs`）只读，改动须走 CR 变更评估并带 `--cr=CR-xx` 重新生成基线 hash 与 append-only 审计 |
| C-02 | 禁止静默删减任何 F / T / UI 条目，做不到的标 `BLOCKED` 并停问 |
| C-03 | 禁止提前插入 V1.1 / V1.2 后置能力 |
| C-06/07 | `[目标]` 不是实测值；「已验证 / 已对齐」必须附证据路径 |
| C-08 | 禁用笼统词作要求或结论，替换为「编号 + 数值 + 阈值」 |
| C-10/12 | 唯一写盘出口（事务 → 原子写入 → 撤销栈）；绝不静默覆盖外部变更 |
| C-13/14 | 插件零权限、AI 默认离线；扩展崩溃不影响输入与已保存文件 |
| C-15/16/17 | UI 裸值 = 0；UI 操作不改磁盘 `.md`；主题 CSS 只作用编辑内容容器 |
| C-18/19 | 禁止自证通过、禁止绕过门禁（改脚本 / hash / 证据 / 白名单最严重） |
| C-20/21/22 | 歧义停问；证据先于状态；一次只改被点名范围 |

## 5. UI 铁律（详见 `docs/UI设计规范.md` 61 条 + UI-K01～K12 + AP-01～AP-16）

1. **单一事实源**：尺寸 / 间距 / 颜色 / 圆角 / 阴影 / 动效一律 `var(--xxx)`，组件裸色值与裸间距 = 0；间距只取 4/8/12/16/24/32/48/64 或 0。
2. **改动可追溯**：新增或修改界面元素，提交说明与代码注释必须标注 `UI-xxx` 编号，并跑 `pnpm gates --stage=ui`。
3. **默认即时渲染**：不默认显示 Markdown 标记、不做左右分屏；源码模式由显式快捷键切换。
4. **原生感**：菜单 / 对话框 / 文件选择器用 Tauri 原生能力，不做网页 Ribbon、双行工具条、彩色标题栏。
5. **作用域隔离**：用户主题、平台预设、插件注入 CSS 只作用 `.editor-content`，禁止污染 chrome。
6. **UI 不改数据**：视图切换、主题、缩放、折叠、预设前后磁盘 `.md` 哈希一致。
7. **证据链**：任何 UI 条目打勾前先产出 `docs/benchmarks/ui-contrast/` 下的截图 / `computed-styles.json` / `dom-metrics.json`，再跑 `pnpm gates --stage=ui-evidence`。当前 61 条全部 `☐`（审查报告 RC-04）。

## 6. 禁止的反模式（AP-01～AP-16 摘要）

双行 Ribbon、卡片堆叠与重阴影、实心彩色主按钮、渐变 / 玻璃拟态、彩色徽章与 emoji 图标、`filter: invert()` 反色、常驻浮动工具栏、toast 打断保存、弹性回弹动画、动效 >200ms、扩展层侵占编辑区、分发 Typora 官方主题资产。

## 7. 表达约束

事实 / 推断 / `[目标]` / `[待校准]` / `[已校准]` 五态必须区分；未实测数值标 `[目标]`，禁止写成实测结论。估算值标「估算」。完整禁用词表以 UI 规范 0.3 为唯一依据。

## 8. 门禁命令（PowerShell，需先把 Node 加入 PATH）

```powershell
$env:Path = 'C:\nvm4w\nodejs;' + $env:Path
pnpm gates --stage=doc              # 开工 / 提交：加载、基线 hash、编号、表述
pnpm gates --stage=ui               # UI 改动：裸值 / token 一致性
pnpm gates --stage=ui-evidence      # UI 打勾：证据链
pnpm gates --stage=1                # 阶段 0 退出闸门（未批准时退出码 2 = BLOCK）
pnpm gates --stage=merge            # 合并：Round-Trip + 构建证据 + G-15 内存回归
pnpm gates --stage=security         # 安全基线
pnpm gates --stage=stability        # 稳定性与内存专项（G-13～G-15；当前 3 条如实判 FAIL）
pnpm gates --stage=release          # 发版总闸
node scripts/collect-memory.mjs --doc=idle       # 原始内存测量（只采集，不判定）
node scripts/check-gates.mjs --init-baseline --cr=CR-xx  # 仅走完 CR 六步后在本地重取；CI 拒绝
pnpm install
pnpm build                          # vue-tsc --noEmit + vite build
pnpm tauri dev                      # 真实窗口开发
```

## 9. 完成标准

- 任何改动必须通过对应 stage 的门禁；UI 改动另需类型检查、构建与**真实 Tauri 窗口**验证，不接受「理论上可以」。
- 证据来自真实运行环境，按契约第 4 章 JSON 字段与 UI 规范命名存档；先证据后打勾（C-21）。
- 收工按契约 5.2 的 6 步执行，并按 5.3 格式回写状态表；未通过项标 `BLOCKED` 并写明阻塞门禁。
- 不确定的产品决策先提问（C-20），不擅自扩大范围；不删除用户文件，不重置未要求改动的配置。
- 阶段 0 未获人类批准前，不得启动阶段 1 全量开发（D-4 / G-05）；仅 D-4 允许的零依赖批次可运行。
- 稳定性与内存：机制、预算、演练口径以 `docs/稳定性与内存优化方案.md` 为准；`budget.json` 的 `[目标]` 数值在 S0-1 校准前不得写成实测结论；G-13～G-15 判 FAIL 时按方案第 9 章补实现与证据，**不得改门禁脚本或删检查项使其变绿**（C-19）。
