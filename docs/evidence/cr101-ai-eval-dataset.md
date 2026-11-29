# CR-101：F-28 评测集与评测器

日期：2026-11-29
范围：F-28 / PRD 4.12 第 3 项「质量标准与验收样本」
状态：**数据集与评测器已落地；模型四项阈值 not-run，不构成 F-28 验收。**

## 1. 交付内容

| 文件 | 说明 |
|---|---|
| `tests/ai/eval/generate.mjs` | 确定性生成器；24 个虚构主题、5 种叙述句式、6 类任务 |
| `tests/ai/eval/samples.jsonl` | 200 条样本，`dataset_version=1.0.0`，全部 `fictional:true` |
| `tests/ai/eval/eval-ai.mjs` | 数据集校验、度量自测、真实模型 SSE 评测 |
| `tests/ai/eval/validation.json` | 本次机器校验结果，`acceptance: not-run` |
| `tests/ai/eval/README.md` | 口径、命令、代理指标与边界 |

## 2. 数据集构成

- 总数 200，SHA-256 `1b0edf0dabddc255c0667dd98c9557b0ddc85bdd2bbacb6bedc817850cb17f8f`。
- 任务：改写 34、摘要 34、大纲 34、续写 34、解释 32、翻译 32。
- 语言：中文 100、英文 100；翻译中→英 16、英→中 16。
- 每条含：`instruction`、`source`、`anchors`、`target_script`、`min_chars/max_chars`、`markers`、`must_mention`。
- 解释题使用小型 JavaScript 片段，要求点名输入/输出/风险，不执行代码。
- 无真实姓名、电话、邮箱、身份证号；地点与人物均为虚构。

## 3. 本次实测

### 数据集校验

`node tests/ai/eval/eval-ai.mjs --validate --self-test`

- 数据集 **14/14**：数量 200、ID 唯一、版本一致、六类任务计数、中英 100/100、全部虚构、锚点非空且都能在源文命中、源文长度、指令契约、目标语言、长度界、无真实 PII 模式、SHA-256。
- 度量函数自测 **6/6**：
  - 原文回填 → 通过；
  - 删一个锚点 → 语义代理失败；
  - 编造 `2025/77` → 事实代理失败；
  - 破坏代码围栏 → 可应用失败；
  - 翻译题原样返回中文 → 目标语言失败；
  - 空输出 → 失败。

### 流式链路冒烟

用临时 echo SSE 服务（`127.0.0.1:18766`，跑完即删）执行 `--limit 2`：

- 2/2 条完成采集与记录，`acceptance=partial`、`passed=false`（子集不判达标）；
- 首字中位 47 ms、P95 76 ms；
- 证明 `fetch → SSE data → delta 拼接 → 度量 → report.json` 链路可用，不代表模型质量。

## 4. 为什么没有模型阈值

本机核查：

- `Get-Command ollama,llama-cli,llama-server` 无结果；
- `C:\Users\demo\AppData\Local\Programs` 仅有 Common/Trae CN/ZCode，无 LM Studio；
- 无 `OPENAI/DASHSCOPE/DEEPSEEK/MOONSHOT/SILICON/API_KEY/BASE_URL` 环境变量；
- `192.168.20.130` 的 11434/1234/8000/8080 探测超时，未发现本地模型端口；
- 因此没有可执行的固定测试机 + 本地小模型条件，也没有用户授权的外部端点密钥。

按 C-18「不伪造通过」，不生成 `report.json`、不填四项指标、不把锚点代理写成 PRD 达标。

## 5. 指标口径与边界

| PRD 指标 | 评测器实现 | 边界 |
|---|---|---|
| 语义保真 ≥90% | 每条 `anchors` 全部保留（数字按 token 边界、英文按词边界） | 锚点代理，不等同人工语义评审 |
| 事实性错误 ≤1% | 输出出现源文/锚点之外的新数字 | 只覆盖数字型事实，不覆盖实体/关系幻觉 |
| 可应用率 ≥95% | 非空、长度、围栏配平、无脚本/密钥、目标语言、列表/标题结构 | 只做 Markdown 结构预检；**应用后 RT 无损未在 Tauri 真机补测** |
| 首字 ≤2 s | SSE 首个非空 `delta` 的 P95 | 依赖测试机与模型；当前未采 |

另：F-30 的「引用溯源 ≥95%」不在本 CR 范围；当前无 RAG 实现。

## 6. 复现命令

```powershell
node tests/ai/eval/generate.mjs
node tests/ai/eval/eval-ai.mjs --validate --self-test

# 有本地模型后：
node tests/ai/eval/eval-ai.mjs --endpoint http://127.0.0.1:11434/v1 --model qwen2.5:0.5b --all
```

## 7. 结论

- 已完成：200 条虚构样本、可复算的数据集校验、度量自测、真实模型流式评测入口、失败即明示的判定逻辑。
- 未完成：真实模型 200 条评测、四项阈值、应用后 RT 真机补测、人工语义评审与签字。
- F-28 仍不能标记为验收通过；`human_signature` 保持 null，机器不自签。
