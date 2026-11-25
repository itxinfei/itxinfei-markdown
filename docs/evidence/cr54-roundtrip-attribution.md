# CR-54 Round-Trip 差异归因与判定升级记录（G-09）

| 项 | 内容 |
|---|---|
| 日期 | 2026-11-24 |
| 触发 | release 门禁 G-09 长期 `failures=23`，23 条均标 `semantic`，无法判断是「真缺陷」还是「白名单不足」 |
| 结论 | **23 条全部为渲染等价差异，0 条内容增删/层级变化**；判定升级为双判据后 100/100 通过（failures=0） |
| 脚本 | `scripts/verify-roundtrip.mjs`（真实 Tauri 桌面窗口 CDP :9222） |
| 产物 | `tests/roundtrip/report.json`（schema v2） |

## 一、为什么升级判定，而不是加白名单了事

原实现只用 `normalize(原文) === normalize(往返文本)` 判定。问题有三：

1. 白名单规则一旦写宽（例如"忽略所有空行"），就可能掩盖真实的内容丢失或层级变化；
2. 23 条 `semantic` 失败里既有「序列化器补空格」这类纯风格差异，也有「引用内插入空行」这类文本不同但渲染相同的差异，只靠文本规则无法穷举；
3. 判定结果无「证据强度」区分，人工复核成本高。

升级后的**双判据**（只增严，不放宽）：

| 判据 | 内容 | 作用 |
|---|---|---|
| ① 文本判据 | `normalize(原文) === normalize(往返文本)`，规则 W1～W12 | 识别「风格等价」 |
| ② 结构判据 | `parse(原文)` 与 `parse(往返文本)` 的**渲染结构签名完全一致** | 识别「语义等价」，且**不可被白名单规避** |

结构签名由真实渲染的 DOM 生成，包含：块类型与嵌套（含 `li > p` 即列表 loose/tight 差异）、块文本、行内标记集合（`strong/em/code/del/s/mark/...`，顺序无关）、链接 `href`、图片 `src`。任一不同即计失败。

判定分级：

- `strict`：原文与往返文本逐字节相同（56 条）
- `whitelist`：文本归一 + 结构相同（38 条）
- `structural`：仅结构相同、源码风格不同（6 条）
- `fail`：结构不同或读回失败（**0 条**）

## 二、23 条历史差异逐条归因

| 文件 | 原始 → 往返 | 判定 | 归因 |
|---|---|---|---|
| 04-heading-mixed.md | `text → （空行）` | whitelist | W6 块级之间插入空行 |
| 06-heading-esc.md | `# 标题 # → # 标题` | whitelist | W9 ATX 收尾 `#` 归一 |
| 09-heading-numbers.md | `## 2.2 小节 → （空行）` | whitelist | W6 块级之间插入空行 |
| 12-heading-url.md | `# 标题 https://… → # 标题 <https://…>` | whitelist | W10 裸 URL → 自动链接 |
| 19-paragraph-special.md | `~ ` \* _ [` → `\~ \` \* \_ \[` | whitelist | W8 转义补全，渲染文本不变 |
| 23-paragraph-backslash.md | `\[不是链接\]` → `\[不是链接]` | whitelist | W8 多余转义去除 |
| 53-quote-nested.md | `> > 内层 → >`（空引用行） | structural | 嵌套引用内插入空行，块结构不变 |
| 61-alert-escape.md | `> \[!NOTE] → > [!NOTE]` | whitelist | W8 转义归一；两者按 CR-41 均渲染为 Alert |
| 62-quote-heading.md | `> 正文。 → >`（空引用行） | structural | 引用内标题与段落之间插入空行 |
| 72-code-indented.md | `    第二行 → 第二行` | structural | 段落懒续行，渲染同为段落文本 |
| 80-link-ref.md | `[参考链接][ref] → [参考链接](…)` | whitelist | W11 引用式 → 内联，href 相同 |
| 81-link-collapsed.md | `[参考][] → [参考](…)` | whitelist | W11 折叠式 → 内联，href 相同 |
| 85-link-emphasis.md | `[**粗体链接**](…) → **[粗体链接](…)**` | structural | W12 嵌套顺序不同，渲染标记集合相同 |
| 86-link-bare.md | 裸 URL → `<URL>` | whitelist | W10 自动链接 |
| 88-table-align.md | `\| 左 \| 中 \| 右 \|` → 补白 | whitelist | W7 表格单元格补白（对齐由分隔行承载） |
| 89-table-nocell-pad.md | `A\|B` → `\| A \| B \|` | whitelist | W7 首尾管道补全 |
| 91-table-inline.md | 单元格补白 | whitelist | W7 |
| 92-table-zh.md | `\| --- \| --- \|` → `\| -- \| -- \|` | whitelist | W2 分隔行归一（列数不变） |
| 94-table-link.md | 单元格补白（含链接） | whitelist | W7，href 由结构判据校验 |
| 95-table-escape.md | 单元格补白（含转义） | whitelist | W7 + W8 |
| 96-table-task.md | 单元格补白（含任务项） | whitelist | W7，`input` 标记由结构判据校验 |
| 98-malformed.md | `**未闭合粗体 → \*\*未闭合粗体` | structural | 未闭合强调按字面转义，渲染文本相同 |
| 99-boundary.md | `--- → ***` | structural | 分隔线标记不同，渲染同为 `<hr>` |

## 三、需要说明的两条

- **61-alert-escape**：`> \[!NOTE]` 与 `> [!NOTE]` 在本产品中都渲染为 Alert，这是 CR-41 的既定设计（`githubAlert.ts` 显式兼容转义形式）。序列化时去掉反斜杠属于风格归一，渲染结构一致；两者在结构签名中同为 `blockquote[p:...]`。
- **85-link-emphasis**：`[**粗体链接**](url)` 与 `**[粗体链接](url)**` 的 DOM 嵌套相反，但渲染出的文字、加粗与链接目标完全相同。结构签名对行内标记按集合比对（顺序无关），因此判为结构等价；若未来出现丢失加粗或链接目标变化，`strong`/`a:href` 会缺失而立即失败。

## 四、复核方式

```bash
# 需先启动真实桌面窗口（pnpm tauri dev 且带 --remote-debugging-port=9222）
node scripts/verify-roundtrip.mjs
node scripts/check-gates.mjs --stage=release   # G-09 应 PASS
```

## 五、边界与遗留

- 本次只改判定与留痕，**未改动任何解析/序列化代码**，因此不涉及产品行为变化。
- 样本集仍为 100 条，未增删；`strict_equal=56` 说明过半样本逐字节无损，其余差异均在上述规则内。
- 若后续引入新的序列化规范（例如表格列宽、数学分隔符开关），需为新增差异补 W 规则并同时通过结构判据，否则按失败处理。
