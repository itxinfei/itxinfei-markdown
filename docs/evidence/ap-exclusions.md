# AP-01～AP-16 反模式排除记录（G-08 / PRD 第 10 章验收第 3 条）

> 生成：CR-71/72/73 批（2026-11-25）。判定方式与证据逐条列明，供门禁与复核核对。
> 口径：AP 清单唯一来源为 `docs/UI设计规范.md` 第 4 章；本文件只做「排除记录」，不改判据、不打 UI 条目勾（61 条打勾属 S0-1 校准，另行推进）。
> 范围说明：AP-04 / AP-05 涉及 CR-67 后的模态决策按钮与「推荐」徽标，按 D-40「唯一视觉重点」受控口径记录（瞬态决策表面、每窗恰一处 accent，非常驻 chrome），非白名单豁免。

| 编号 | 反模式摘要 | 排除判定方式（命令 / 检查） | 证据 | 状态 |
|---|---|---|---|---|
| AP-01 | 顶部双行 Ribbon、彩色标题栏、网页伪菜单 | `grep -rn "\.toolbar" src/` 计 0（DOM 工具栏已删，CR-26 菜单回归 Tauri 原生单行）；菜单由 Rust `build_menu` 构建；`audit-ui-walk.mjs` 16 区域截图窗口顶部仅单行原生菜单 | `docs/evidence/cr26 登记（PRD 0.2）`、`docs/benchmarks/audit/`（cr68 走查 16 图） | 已确认 |
| AP-02 | 侧栏卡片堆叠、圆角 ≥8px、重阴影、彩色分组图标 | 侧栏行圆角走 `--radius-control`(6px)、分隔走 1px/阴影 token（G-06 token 扫描 PASS：裸值 0）；cr31/cr32 侧栏减法与柔和化实测 | `docs/evidence/cr57-g06-cleanup.md`、PRD 0.2 CR-31/CR-32、`docs/benchmarks/ui-contrast/ui-cr57-sidebar-rows.png` | 已确认 |
| AP-03 | 编辑区外属性面板 / 面包屑 / 大纲浮窗 / 常驻 AI 提示条 | `audit-ui-walk.mjs` 16 区域走查：编辑区周边无常驻辅助面板；AI 状态仅侧栏页脚入口（默认离线）；大纲为可隐藏侧栏视图 | `docs/benchmarks/audit/audit-findings.json`、cr68 走查截图（四视图 / 空态 / 编辑区） | 已确认 |
| AP-04 | 常驻 chrome 大圆角按钮、实心彩色主按钮、渐变、玻璃拟态、霓虹描边 | `grep -rEn "linear-gradient|radial-gradient" src/` 计 0；常驻 chrome 按钮默认态无边框无底色（cr57 实测 hover 底色走 token）；accent 实底仅出现在瞬态决策弹窗的唯一 primary（D-40 唯一视觉重点，每窗恰 1 处） | `pnpm gates --stage=release` G-06 PASS、`scripts/verify-cr57.mjs` 动态断言、`scripts/verify-cr69.mjs`（主按钮唯一） | 已确认 |
| AP-05 | 大量彩色标签 / 状态徽章 / emoji 图标 | `grep -rPn` emoji 扫描 src/components 与 composables 计 0；彩色仅：冲突弹窗唯一「推荐」徽标（D-40 安全项标识）与两个弹窗功能图标头（信息蓝 / 警示红）；正文与列表无彩色标签堆 | `scripts/verify-cr69.mjs` 推荐徽标断言、cr67 图标头证据（`ui-cr67-verification.json`） | 已确认 |
| AP-06 | 默认显示 Markdown 标记或默认分屏预览 | 默认即时渲染（Milkdown WYSIWYG，CR-23 实测）；源码模式由 `Ctrl+/` 显式切换（UI-F03）；`audit-ui-walk` 打开文档默认无分屏、无裸标记 | PRD 0.2 CR-23（`verify-cr23-realtime.mjs`）、cr68 走查「文档打开」区截图 | 已确认 |
| AP-07 | 浮动工具栏常驻、尺寸 >40px、带阴影或入场动画 | `grep -rln "slash"` 计 0、无浮动工具栏组件；选区无 slash-menu / tooltip 常驻；模态入场动画被 3.1「居中」行明令禁止 | `src/components/` 目录清单（无 toolbar / tooltip 组件）、`docs/UI设计规范.md` 3.1 居中行 | 已确认 |
| AP-08 | 正文行高 <1.5、段距趋近 0、内容宽 >1000px 或 <600px | `dom-metrics.json` 实测：UI-S03 内容宽 860px（1920/1440/1200 三视口 gutter 对称 imbalance=0）、UI-S02 上下 20/100 pass；行高 1.6（CR-56 按 0.9.98 校准） | `docs/benchmarks/ui-contrast/dom-metrics.json`（UI-S02/S03 verdict=pass）、PRD 0.2 CR-56 | 已确认 |
| AP-09 | 间距出现 5px / 7px / 13px / 18px 等散值 | `pnpm gates --stage=release` G-06 判「非刻度间距 0」（CR-57 欠账清零后未回涨）；新改动只许用 token（MEMORY 约束） | 门禁输出 G-06 PASS、`docs/evidence/cr57-g06-cleanup.md` | 已确认 |
| AP-10 | 深色模式用 `filter: invert()` 反色 | `grep -rn "invert(" src/` 计 0；深色为独立 token 集（浅深两套，`tokens.css`），语义色分开定义 | `src/styles/tokens.css`、cr67/70 双主题截图（深色弹窗用同 token 深色值） | 已确认 |
| AP-11 | 用户主题 CSS 全局生效把菜单 / 状态栏一起改色 | 主题机制作用域：`editor.css` / token 挂载限于编辑区与主题容器，chrome（菜单 / 状态栏）由 Rust 原生与独立 token 渲染，无全局用户 CSS 注入路径；插件无 DOM 直访（Worker 沙箱）杜绝脚本注入改色 | `src/styles/editor.css` 作用域注释、`docs/evidence/cr66-plugin-runtime.md`（越权请求被拒） | 已确认 |
| AP-12 | 每次保存 / 切换 / 搜索都弹 toast 或大量模态确认 | 无 toast 组件（`grep -rn toast src/` 仅注释与未用 z-index token）；非阻塞提示一律状态栏文字（UI-W10/UI-F05，`StatusBar.vue` 注释与实现）；模态仅保留决策必需（恢复 / 冲突 / 偏好）；E-03 保存失败走状态栏明确提示 | `src/components/StatusBar.vue`、`docs/evidence/cr58-data-integrity.md`（E-03）、cr68 走查（保存 / 搜索全程无打断弹窗） | 已确认 |
| AP-13 | 动效 >200ms、弹性回弹、入场 / 交错动画 | `grep -rEn "(transition|animation).*[0-9]{3,}ms"` 无 >200ms 命中；3.1「居中」行禁止入场 / 回弹动画；面板显隐为条件渲染无过渡 | `src/` 扫描（本记录判定命令）、`docs/UI设计规范.md` 3.1 | 已确认 |
| AP-14 | AI 结果直接写正文；插件按钮铺满工具栏 | 插件贡献点仅「状态栏文字 + 命令」两类（CR-66 网关白名单），无 DOM / 工具栏注入面，越权请求被拒且零写入副作用；L3 AI 未实现（无被测对象，如实登记） | `docs/evidence/cr66-plugin-runtime.md`、`scripts/drill-f25.mjs` | 已确认 |
| AP-15 | 分发 / 内置 Typora 官方主题或宣传「官方同款」 | `src/` 无主题资产分发（themes 目录不存在）；`grep -rli typora src/` 命中均为对齐口径注释，非资产复制；仓库协议 Apache-2.0；主题能力仅「用户自备 CSS 加载」（T-060） | `src/` 资产扫描（本记录判定命令）、`docs/Typora功能清单.md` T-060 行、根目录 LICENSE | 已确认 |
| AP-16 | 用「禁用词」作为评审结论或验收签字依据 | `pnpm gates --stage=release` G-04 判禁用词命中 0（CR-73 清理后）；本文件每条结论均指向 UI 编号 / 门禁命令 / 证据文件，无不可测措辞 | 门禁输出 G-04 PASS、`docs/benchmarks/gates/last-run.json` | 已确认 |

## 局限与后续（如实登记）

1. AP-04 / AP-05 的「模态 accent 受控使用」为 D-40 口径下的解释性排除，不是白名单：若未来常驻 chrome 出现实底彩色按钮，应判 AP-04 命中并走 CR。
2. AP-11 的注入测试（UI-C06/C07「chrome 红色像素 = 0」）属 61 条打勾范围，S0-1 校准时以真实窗口注入实测复核；当前排除依据为机制作用域与沙箱证据。
3. AP-14 的 L3 AI 部分无被测对象，AI 落地后须重跑本条排除（同 S-05 分路口径，D-35）。
