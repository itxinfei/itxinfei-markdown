# CR-98：F-29 流式输出（AI 增量渲染）

日期：2026-11-29
载体：真实 Tauri 2 桌面窗口（Windows WebView2，CDP `:9333`），本地假 OpenAI 兼容服务 `127.0.0.1:18765`
密钥：沿用假值 `sk-test-cr97-never-persist`，只验证本地凭据链路
结果：`node scripts/verify-ai.mjs` **8/8**；`cargo check`、`pnpm build`、`pnpm gates:ui` 通过

## 已验证

| 编号 | 判据 | 实测 |
|---|---|---|
| DEFAULT-OFF | 默认关闭、无配置输入、零请求 | `enabled=null`、配置输入 0、假服务请求 0 |
| KEY-SAVE | 密钥进系统凭据库、localStorage 无明文、保存不出网 | 面板「密钥已保存」；localStorage 无 `sk-test`；请求 0 |
| CONNECT | 连接测试走 `/models`、带 Bearer、仅 1 次 | `GET /v1/models`，`auth=true`，状态「已连通」 |
| NO-PREAUTH | 未确认前零 chat 请求 | 确认卡显示 25 字与端点；chat 请求 0 |
| CHAT | 确认后仅 1 次 chat，`stream:true`，原文/建议并排 | 请求体 `stream=true`；2 个 diff 块；建议为假模型流式文本 |
| STREAM | SSE 增量至少 2 次可见增长，中途截图，完成态报首字 | 文本长度轨迹 `0 → 2 → 7 → 10 → 17`；状态「完成：mock-model，318 ms，首字 73 ms，token 41+12」；中途截图见 `ui-cr97-ai-stream.png` |
| APPLY | 应用为可撤销事务，本地记录增加 | 编辑区出现建议文本；按钮变「已应用」；历史记录增加 |
| NET-FAIL | 断网明示错误、正文不变 | 关闭假服务后显示 `请求失败: error sending request for url (...)`；编辑区保持已应用文本 |

截图：`ui-cr97-ai-stream.png`（流式接收中，建议区已出现 2 字）、`ui-cr97-ai-panel.png`（完成后并排 + 已应用）、`ui-cr97-ai-confirm.png`、`ui-cr97-ai-offline.png`。

## 实现口径

- Rust `ai_chat_stream(endpoint, model, messages, temperature, on_event)`：`stream:true` 请求 `/chat/completions`，`bytes_stream` 按行切 `data:`，逐条 `Channel<AiStreamEvent>::Delta` 推送；`[DONE]` 结束。
- 非 SSE 响应（部分 Ollama/代理忽略 `stream`）降级：完整 JSON 解析后推一次 Delta + Done，不宣称流式。
- Done 携带 `content/model/prompt_tokens/completion_tokens/latency_ms/first_token_ms/token_estimated`；无 usage 时按 CJK 1 字/token、ASCII 4 字符/token 估算并标注「估算」。
- 并发：`ACTIVE_REQUESTS` 上限 2；客户端 90 s 总超时、15 s 连接超时、单次不重试。
- 前端 `useAi.chatStream` 只用 Channel 追加文本；流式期间禁用「应用 / 放弃」，完成后才可应用；失败保留已有建议与正文。
- 密钥、逐次发送确认、作用域、整篇不覆盖、可撤销应用等 F-29 约束不变。

## 未覆盖（不伪造）

1. **费用估算未做**：只有 token 数，没有按模型单价折算金额。
2. **请求日志未做**：仅本地建议元数据记录，没有独立请求日志与默认关闭开关。
3. **重试退避未做**：失败即报错，不自动重试；并发上限存在但没有队列等待提示。
4. **旧端点凭据批量清理未做**：`ai_clear_key` 只删当前端点账户。
5. **首字延迟只验本地假服务**：真实公网端点/国内兼容端点的首字与超时未测。
6. **F-28 全量评测未做**：200 条中英评测集、语义保真/事实性/可应用率阈值仍未跑。
7. **应用仍为纯文本替换**：带行内标记的选区会丢格式；整篇作用域不直接覆盖。
8. **RAG/Agent 未做**：F-30、F-31 未开始。

## 复跑

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
pnpm tauri dev
# 另一个终端
node scripts/verify-ai.mjs
```
