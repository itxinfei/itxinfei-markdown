# 心飞md（itxinfei-markdown）设计语言基线

> 本文件是 itxinfei-markdown 的**设计口径索引**，不是第二份规范。itxinfei-markdown 的界面规则已高度细化并有逐条判据，真源不是本文件。

## 1. 真源链（按优先级）

| 层级 | 文件 | 作用 |
|---|---|---|
| 1 | `docs/UI设计规范.md`（当前 v1.21） | 逐项要求与验收判据，73 条打勾清单，含 `UI-xxx` 编号体系 |
| 2 | `docs/PRD.md` | 功能与版本口径，UI 规范以它为准 |
| 3 | `src/styles/tokens.css` | 唯一取值文件，禁止组件内出现裸值 |
| 4 | 本文件 | 仅做索引与冲突裁决顺序，不新增设计要求 |

冲突时按上表从上到下裁决。**本文件与 `docs/UI设计规范.md` 冲突，以规范为准，并回头修本文件。**

## 2. 对标与校准

- 对标版本：Typora 0.9.98（唯一基线，本机实测）。
- `tokens.css` 中每个值都带标注：`[已校准 0.9.98]` 为实测来源，`[目标]` 为无实测来源的初始参数。**两者不可混为一谈**，引用时保留标注。
- 新增或改动界面元素，必须先过 `docs/UI设计规范.md` 的对应判据再合并；改动需标注 `UI-xxx` 编号。

## 3. 令牌纪律

- 组件内禁止裸数值与裸色值，一律 `var(--xxx)`。
- 字面量只允许出现在 `src/styles/tokens.css`。
- 浅色 / 深色两套主题同源，新增 token 必须两套都给值。
- 尺寸类 token 命名以 `--ui-*` 开头（如 `--ui-sidebar-w`），颜色 / 字号走语义命名。

## 4. 结构红线

- 窗口结构固定：侧栏 270px（宽屏）/ 240px（窄屏），正文最大宽 860px，窗口 < 1200px 时侧栏自动折叠。
- 模态按内容分级取宽：`--ui-modal-w-compact` 480px / `--ui-modal-w-default` 560px / 偏好设置 760px。
- 按钮层级四级（primary / standard / quiet / danger），同一面板只允许一个实心主按钮。

## 5. 门禁

- 门禁总入口：`scripts/check-gates.mjs`（UI 阶段 `pnpm gates --stage=ui`），基线在 `docs/.gate-baseline.json`，历史在 `docs/benchmarks/gates/baseline-history.jsonl`。
- 证据落盘：截图与度量 JSON 存 `docs/benchmarks/ui-contrast/`，2 倍图对照，不靠目测。
- 真实窗口验证优先于浏览器模拟：窗口级尺寸与阴影须在 Tauri 窗口内量 `getBoundingClientRect()`。

## 6. 禁止清单

渐变文字、毛玻璃滥用、emoji 当图标、彩色竖条强调、所有元素同一圆角、编造数据冒充真实、把 `[目标]` 值写成「Typora 实测」、未过判据先合并、在组件里静默改度量。