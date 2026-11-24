# CR-55 UI 证据链与实测缺陷记录（G-07 / G-08）

| 项 | 内容 |
|---|---|
| 日期 | 2026-11-24 |
| 范围 | UI 证据链落地（G-07）、两处实测缺陷修复、规范阈值冲突归集 |
| 采集器 | `scripts/collect-ui-evidence.mjs`（真实 Tauri 桌面窗口 CDP :9222） |
| 产物 | `docs/benchmarks/ui-contrast/{sample.md, computed-styles.json, dom-metrics.json, ui-evidence-1920/1440/1200.png}` |
| 门禁 | G-07 由 **FAIL → PASS**；G-08 仍 BLOCK（打勾需逐条满足验收子项，本批不打勾） |

## 一、为什么先建证据链

G-07 之前长期 FAIL，原因是缺 `sample.md`、`computed-styles.json`、`dom-metrics.json` 三份材料；没有实测数据，G-08 的 73 条只能靠肉眼主观判断，无法打勾。采集器把「量什么、阈值多少、证据在哪」固化成机器可读记录。

每条记录字段：`gate_id / requirement_id / verdict / measured / threshold / environment / command / produced_at / producer / evidence_files`。判定逻辑集中在脚本内，阈值文本照抄 UI 设计规范对应条目——**实测超阈值就记 fail，不改阈值**。

## 二、两处实测缺陷（已修）

### 1. 内容盒左偏 10px（光学居中失效）

- 现象：`.editor-wrap` 为唯一滚动容器，自定义滚动条宽 10px；`.milkdown-host`（max-width 860px，`margin:0 auto`）按**减去滚动条后的宽度**居中，导致左侧留白比右侧多 10px。
- 实测（修复前，1920/1440/1200 三档）：左 435 / 右 445、左 195 / 右 205、左 75 / 右 85，偏差均为 10px。
- 修复：`.editor-wrap { scrollbar-gutter: stable both-edges; }`（两侧各预留等宽 gutter）。
- 实测（修复后）：三档均为 410/410、170/170、50/50，**偏差 0px**，内容宽 860px 不变。

### 2. 对比度不达 UI-C03（≥4.5:1）

修复前实测（浅色）：正文 12.63、侧栏 4.29、状态栏 2.73、链接 3.99；深色侧栏 4.39、状态栏 2.25。

| token | 原值 | 新值 | 浅色对比 | 深色对比 |
|---|---|---|---|---|
| `--fg-secondary` | #777 / #9DA2A6 | #5f5f5f / #b8bcc0 | 4.29 → **6.12** | 4.39 → **5.92** |
| `--fg-muted` | #999 / #6f6f6f | #6b6b6b / #a8a8a8 | 2.73 → **5.11** | 2.25 → **4.76** |
| `--accent` | #4183c4（浅） | #3a76b3 | 3.99 → **4.75** | 5.62（未改，达标） |

说明：只调明度不改色相，灰阶层级（primary > secondary > muted）保持不变；这与用户此前「侧栏文字要更深、不要过度设计颜色」的要求一致。

## 三、本批实测结论（13 条记录）

| 条目 | 结论 | 实测 | 规范阈值 |
|---|---|---|---|
| UI-H01 三级视觉权重 | pass | 字号 16/13/12，字重 400/400/400 | 正文>侧栏>状态栏，chrome ≤600 |
| UI-L03 限宽居中 | pass | 860px，三档窗宽偏差 0 | ≤860px、gutter ≥32、偏差 ≤1px |
| UI-S03 三档窗宽 | pass | 同上 | 同上 |
| UI-W01 无 DOM 顶部工具区 | pass | 0 | 0 |
| UI-W09 侧栏行高/缩进 | pass | 27.5px、缩进步长 12px | 28px ±1、12px ±1 |
| UI-T06 表格 | pass | 边框 1px、表头 600、无阴影 | 同 |
| UI-C03 对比度 | pass | 见上表 | ≥4.5:1 |
| UI-T02 正文行高 | **fail（冲突）** | 16px / 1.6 / 400 | 16px / 1.75 / 400 |
| UI-T05 代码字号 | **fail（冲突）** | 12.96px / 1.5 | 0.875em≈14px / 1.5 |
| UI-T07 引用边框 | **fail（冲突）** | 4px / 15px | 3px / 16px |
| UI-T08 粗体字重 | **fail（冲突）** | 700 | 600 |
| UI-S02 编辑区留白 | **fail（冲突）** | 20px / 100px | 48px / ≥120px |
| UI-L04 状态栏高度 | **fail（冲突）** | 30px | 26px |
| UI-S06 列表缩进 | **fail（冲突）** | 30px | 24px |

## 四、7 项冲突为什么不能自行改判

这 7 项的实测值**都有 0.9.98 依据**：`tokens.css` 中对应变量带 `[已校准 0.9.98]` 注释（如 `body{line-height:1.6}`、`#write{padding:20px 30px; padding-bottom:100px}`、`footer{height:30px}`、`blockquote{border-left:4px; padding:0 15px}`），而 UI 设计规范里的数字（1.75 / 48 / 120 / 26 / 3px / 16px / 600 / 24）是早期撰写时按「理想值」写的，未与实测对齐。

两条路都需要显式裁决，且都会改动基线：

- 路线 A「规范跟随实测」：把 7 条阈值改成 0.9.98 真值，并注明依据（保持与 Typora 复刻目标一致）；
- 路线 B「实测跟随规范」：改 CSS 到 1.75 行高、48/120 留白、26 状态栏等（与 0.9.98 对齐目标冲突，且会改变现有版式）。

因此本批**只归集、不改判、不打勾**，把决定权交回。

## 五、复现方式

```bash
# 需先启动真实桌面窗口（pnpm tauri dev 且带 --remote-debugging-port=9222）
node scripts/collect-ui-evidence.mjs
node scripts/check-gates.mjs --stage=release   # G-07 应 PASS
```
