# F-28 AI 建议评测集

对应 PRD 4.12「质量标准与验收样本」。本目录只放**虚构样本**与评测脚本，不含任何真实个人信息、密钥或生产文档。

## 文件

| 文件 | 用途 |
|---|---|
| `generate.mjs` | 确定性生成 `samples.jsonl`；固定 24 个虚构主题、5 种叙述句式、6 类任务 |
| `samples.jsonl` | 200 条样本，`fictional: true`；中 100 / 英 100，版本 1.0.1 |
| `eval-ai.mjs` | 数据集校验、度量函数自测、真实模型流式评测、已有输出离线重算 |
| `validation.json` | 当前数据集的机器校验结果，`acceptance: not-run`（只证明数据集可用） |
| `report.json` | 200 条真实模型输出与逐条检查；不含密钥 |

## 数据集口径

- 任务：改写 34、摘要 34、大纲 34、续写 34、解释 32、翻译 32。
- 语言：中文 100、英文 100；翻译覆盖中→英与英→中各 16。
- 改写/摘要/大纲/翻译带 `anchors`；续写指令要求「不重复原文」，因此不设锚点，只做长度、目标语言与结构预检。
- 解释题使用小型 JavaScript 片段，要求点名输入、输出与一个风险点；不执行代码。
- 大纲：中文接受「一、/（一）/1.」、大写数字序号或 Markdown H2/H3 的三级结构；英文明确要求 H2/H3。

## 运行方式

```powershell
# 1. 只校验数据集 + 自测度量函数（不联网）
node tests/ai/eval/eval-ai.mjs --validate --self-test

# 2. 真实模型冒烟（默认 20 条，报告标记 partial，不判达标）
node tests/ai/eval/eval-ai.mjs --endpoint http://127.0.0.1:11434/v1 --model qwen2.5:0.5b

# 3. 真实模型全量（200 条，才可能判 pass/fail）
$env:XINFEIMD_EVAL_CONCURRENCY=6
node tests/ai/eval/eval-ai.mjs --endpoint https://api.hcnsec.cn/v1 --model auto --all --report tests/ai/eval/report.json

# 4. 已有完整输出离线重算（不发请求，用于口径校准）
node tests/ai/eval/eval-ai.mjs --rescore --report tests/ai/eval/report.json
```

密钥只从 `--key` 或 `XINFEIMD_EVAL_KEY` 读取，仅用于当次请求头；不写报告、不落盘。报告只记录 endpoint host、模型 ID 与指标。并发数由 `XINFEIMD_EVAL_CONCURRENCY` 控制，默认 2；单条最多 3 次退避重试，仅对超时、429、5xx 与连接类错误重试。

## 指标与阈值

| 指标 | 实现 | 阈值 |
|---|---|---|
| 语义保真（代理） | 有锚点任务的 `anchors` 全部出现；数字按 token 边界、英文按词边界匹配；`must_mention`（解释题的输入/输出/风险）同时计入 | ≥ 90% |
| 事实性错误率（代理） | 输出出现源文与锚点之外的新数字；先剥离 Markdown/中文大纲/多级编号，千分位数字归一 | ≤ 1% |
| 建议可应用率（代理） | 非空、长度界内、代码围栏配平、无脚本/密钥泄漏、目标语言字符占比、列表/标题结构断言 | ≥ 95% |
| 首字延迟 | SSE 首个非空 `delta` 到达时间；P95 | ≤ 2000 ms |

**边界**：语义与事实两项是锚点代理，不等同人工语义评审；可应用率只做 Markdown 结构预检，PRD 要求的「应用后 RT 无损」仍需在 Tauri 真机补测。续写无锚点，因此语义指标分母是 166 条（`semantic_evaluable`），不是 200。报告中的 `metric_note` 会重复该限制，不会把代理指标写成最终验收。

## 当前状态（2026-11-30，CR-102）

- 数据集校验 14/14、度量自测 6/6。
- 200 条全量实跑 `https://api.hcnsec.cn/v1` / `auto`：200/200 有输出，0 请求失败，5 条重试 2 次、1 条重试 3 次，总耗时约 905.5 s。
- 结果：语义 **95.2%**（158/166）、事实 **0.5%**（1/200）、可应用 **93.5%**（187/200）、首字中位 **17,862 ms** / P95 **54,970 ms**。
- 可应用率差 3 条到 95%：11 条大纲只出两级、1 条英文续写超词数、1 条英文解释仍是中文；事实错误 1 条为 2023 写成 2003。
- **F-28 判 fail，不签字**；首字结论仅适用于公网 `auto`，PRD 的 ≤2 s 仍需固定测试机 + 本地小模型复测。详见 `docs/evidence/cr102-ai-eval-full-run.md`。

## 大纲提示 A/B（outline-strict）

- 产品提示改为「至少 2 个 `##` 分组、组内 `###`、总计至少 3 个、禁用 `####`、保留每个数字/人名/地名」。
- 只重跑 34 条大纲：可应用 **34/34**、全过 **31/34**、语义代理 **91.2%**、事实 **0**；同一批基线为可应用 23/34、全过 21/34。
- 复跑命令：
  `node tests/ai/eval/eval-ai.mjs --endpoint https://api.hcnsec.cn/v1 --model auto --all --task outline --prompt-variant outline-strict --report tests/ai/eval/outline-strict-report.json`
- 随后一次 200 条全量复跑因网关 `auto` 路由到无可用通道，28 条在 3 次重试后仍返回 HTTP 500 空输出，该次结果作废；上表 93.5% 仍来自原来的干净全量，未被 strict 提示改写。
