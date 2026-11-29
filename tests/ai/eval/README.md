# F-28 AI 建议评测集

对应 PRD 4.12「质量标准与验收样本」。本目录只放**虚构样本**与评测脚本，不含任何真实个人信息、密钥或生产文档。

## 文件

| 文件 | 用途 |
|---|---|
| `generate.mjs` | 确定性生成 `samples.jsonl`；固定 24 个虚构主题、5 种叙述句式、6 类任务 |
| `samples.jsonl` | 200 条样本，`fictional: true`；中 100 / 英 100 |
| `eval-ai.mjs` | 数据集校验、度量函数自测、真实模型流式评测 |
| `validation.json` | 当前数据集的机器校验结果，`acceptance: not-run` |

## 数据集口径

- 任务：改写 34、摘要 34、大纲 34、续写 34、解释 32、翻译 32。
- 语言：中文 100、英文 100；翻译覆盖中→英与英→中各 16。
- 每条带 `anchors`（应保留的数字/人名/地名/主题词）、`target_script`、长度上下界、结构断言。
- 解释题使用小型 JavaScript 片段，要求点名输入、输出与一个风险点；不执行代码。

## 三种运行方式

```powershell
# 1. 只校验数据集 + 自测度量函数（不联网）
node tests/ai/eval/eval-ai.mjs --validate --self-test

# 2. 真实模型冒烟（20 条，报告标记 partial，不判达标）
node tests/ai/eval/eval-ai.mjs --endpoint http://127.0.0.1:11434/v1 --model qwen2.5:0.5b

# 3. 真实模型全量（200 条，才可能判 pass/fail）
node tests/ai/eval/eval-ai.mjs --endpoint http://127.0.0.1:11434/v1 --model qwen2.5:0.5b --all
```

密钥只从 `--key` 或 `XINFEIMD_EVAL_KEY` 读取，仅用于当次请求头；不写报告、不落盘。报告只记录 endpoint host、模型 ID 与指标。

## 指标与阈值

| 指标 | 实现 | 阈值 |
|---|---|---|
| 语义保真（代理） | 每条 `anchors` 全部出现在输出；数字按 token 边界、英文按词边界匹配 | ≥ 90% |
| 事实性错误率（代理） | 输出出现源文与锚点之外的新数字；忽略 Markdown 列表/标题编号 | ≤ 1% |
| 建议可应用率（代理） | 非空、长度界内、代码围栏配平、无脚本/密钥泄漏、目标语言字符占比、列表/标题结构断言 | ≥ 95% |
| 首字延迟 | SSE 首个非空 `delta` 到达时间；P95 | ≤ 2000 ms |

**边界**：语义与事实两项是锚点代理，不等同人工语义评审；可应用率只做 Markdown 结构预检，PRD 要求的「应用后 RT 无损」仍需在 Tauri 真机补测。报告中的 `metric_note` 会重复该限制，不会把代理指标写成最终验收。

## 当前状态（2026-11-29）

- `--validate` 13/13、`--self-test` 6/6。
- 本机未安装 Ollama / llama.cpp / LM Studio，也无 `XINFEIMD_EVAL_KEY`；192.168.20.130 的 11434/1234/8000/8080 探测未通。
- 因此 `report.json` 尚未生成，F-28 的模型阈值仍是 **not-run**，不能签字。
