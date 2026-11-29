# CR-97：F-29 AI BYOK 接入（F-28 基础写法）

日期：2026-11-29
载体：真实 Tauri 2 桌面窗口（Windows WebView2，CDP `:9333`），本地假 OpenAI 兼容服务 `127.0.0.1:18765`
密钥：测试用 `sk-test-cr97-never-persist`（假值，仅用于证明凭据链路；未被任何真实服务使用）
结果：`node scripts/verify-ai.mjs` 7/7；`cargo check`、`pnpm build`、`pnpm gates:ui`（PASS 4 / FAIL 0）通过

## 已验证

| 编号 | 判据 | 实测 |
|---|---|---|
| DEFAULT-OFF | 默认关闭、无配置输入、零请求 | `enabled=null`、配置输入 0、假服务请求 0 |
| KEY-SAVE | 密钥进系统凭据库、localStorage 无明文、保存不出网 | 面板显示「密钥已保存」；遍历 localStorage 无 `sk-test`；请求 0；`cmdkey /list` 见 `LegacyGeneric:target=http://127.0.0.1:18765/v1.xinfeimd.ai` |
| CONNECT | 连接测试走 `/models`、带 Bearer、仅 1 次请求 | 请求 `GET /v1/models`，`auth=true`；状态「已连通，模型「mock-model」在列表中」 |
| NO-PREAUTH | 生成前显示确认卡，未确认前零 chat 请求 | 确认卡「将把 25 字（选中片段）发送到 http://127.0.0.1:18765/v1」；chat 请求仍为 0 |
| CHAT | 确认后仅 1 次 chat 请求，原文/建议并排 | `POST /v1/chat/completions`，`auth=true`、`stream=false`；2 个 diff 块，建议为假模型文本 |
| APPLY | 应用为可撤销事务、本地记录增加 | 编辑区出现建议文本；按钮变「已应用」；历史记录增加 |
| NET-FAIL | 断网明示错误、正文不变、不伪造 | 关闭假服务后请求失败，面板显示 `请求失败: error sending request for url (...)`；编辑区仍为已应用文本 |

截图：`docs/benchmarks/ui-contrast/ui-cr97-ai-panel.png`（建议并排 + 已应用）、`ui-cr97-ai-confirm.png`（发送确认）、`ui-cr97-ai-offline.png`（断网失败）。

## 实现口径

- 前端 `useAi` 只保存 endpoint/model/enabled（localStorage）；密钥输入后立即 `invoke('ai_set_key')`，随后清空输入框；页面无法读回明文。
- Rust `ai.rs` 用 `keyring` 的 Generic Credential（service `xinfeimd.ai`，account=endpoint）；`reqwest` 直连，绕开 WebView CORS，超时 60s、单次不重试。
- 端点规范化为 `.../v1`：允许用户填 `https://api.openai.com`、`.../v1` 或完整 `/chat/completions`；非 http(s) 直接拒绝。
- 生成上下文：选中片段 / 当前段落 / 当前文档；上限 20000 字；整篇结果只展示，不直接覆盖。
- 应用：`view.dispatch(tr.insertText(...))`，进入 ProseMirror 撤销栈；写盘仍由用户 Ctrl+S，满足「AI 绝不自动写盘」。
- 本地记录：`xinfeimd-ai-history` 最多 50 条，含模型、模板、耗时、token、是否应用；面板可清空。

## 未覆盖（不伪造）

1. **F-28 全量验收未做**：200 条中英评测集、语义保真/事实性/可应用率/首字延迟阈值均未跑；当前只验证单轮链路。
2. **流式输出未做**：`stream=false`，无增量渲染；token/费用估算仅记录服务端 usage，未估算费用。
3. **RAG/Agent 未做**：F-30 工作区检索增强、F-31 多步 Agent 均未开始。
4. **应用为纯文本替换**：选中片段带加粗/链接等标记时，替换后不保留行内格式；整篇作用域禁用应用。Round-Trip 全量无损未针对 AI 应用单独评测。
5. **无并发上限/重试策略**：单次请求串行由 UI busy 拦截，未做多请求队列与限流退避。
6. **密钥删除后端点凭据仍在**：`ai_clear_key` 只删当前端点账户；更换端点会保留旧端点凭据，需后续做凭据枚举清理。
7. 连接测试只证明 `/models` 可达，不证明目标模型可生成；实际生成以 `chat/completions` 返回为准。

> 后续 CR-98 已补流式输出与并发上限，`verify-ai.mjs` 扩为 8/8；本文保留 CR-97 当时范围，边界第 2、5 条由 CR-98 覆盖。

## 复跑

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
pnpm tauri dev
# 另一个终端
node scripts/verify-ai.mjs
```
