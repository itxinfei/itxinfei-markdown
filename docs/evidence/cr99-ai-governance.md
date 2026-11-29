# CR-99：F-29 请求治理（费用估算 + 请求日志 + 旧凭据清理）

日期：2026-11-29
载体：真实 Tauri 2 桌面窗口（Windows WebView2，CDP `:9333`），本地假 OpenAI 兼容服务 `127.0.0.1:18765`
结果：`node scripts/verify-ai.mjs` **11/11**；`cargo check`、`pnpm build`、`pnpm gates:ui` 通过

## 已验证

| 编号 | 判据 | 实测 |
|---|---|---|
| DEFAULT-OFF | 默认关闭、无配置输入、零请求 | `enabled=null`、配置输入 0、假服务请求 0 |
| KEY-SAVE | 密钥进系统凭据库、localStorage 无明文、保存不出网 | 面板「密钥已保存」；localStorage 无 `sk-test`；请求 0 |
| CONNECT | 连接测试走 `/models`、带 Bearer、仅 1 次 | `GET /v1/models`，`auth=true` |
| NO-PREAUTH | 未确认前零 chat 请求 | 确认卡显示 25 字与端点；chat 请求 0 |
| CHAT | 确认后仅 1 次 chat，`stream:true`，原文/建议并排 | 请求体 `stream=true`；2 个 diff 块 |
| STREAM | SSE 增量至少 2 次可见增长，中途截图，完成态报首字 | 长度轨迹 `0 → 2 → 7 → 10 → 17`；状态「完成：mock-model，317 ms，首字 71 ms」 |
| COST | 按用户单价估算 41+12 token | 输入 100 / 输出 200 元每百万 token → `¥0.006500`；面板与日志一致 |
| REQ-LOG | 默认关闭；开启后重生成再次确认，只记元数据 | 首轮日志 `null`；开启后 1 条，含 token/耗时/费用，无密钥、无建议正文；重生成仍弹确认卡「25 字」 |
| APPLY | 应用为可撤销事务，本地记录增加 | 编辑区出现建议文本；按钮变「已应用」 |
| NET-FAIL | 断网明示错误、正文不变 | 关闭假服务后显示 `请求失败`；编辑区保持已应用文本 |
| KEY-CLEAN | 按本地端点记录批量删系统凭据 | 点「清理全部（1）」后状态「已清理 1 个端点的系统凭据」，`endpoints=null`、`ai_key_status=false` |

截图：`ui-cr99-ai-pricing.png`（输入/输出单价与清理入口）、`ui-cr99-ai-log.png`（请求日志开启、1/100 条、token 41+12 · ¥0.006500）、`ui-cr97-ai-stream.png`（流式接收中）、`ui-cr97-ai-panel.png`、`ui-cr97-ai-confirm.png`、`ui-cr97-ai-offline.png`。

## 实现口径

- 费用：用户在 AI 配置里填「输入价 / 输出价（元/百万 token）」；两者都有正数才估算，公式 `(prompt × 输入价 + completion × 输出价) / 1,000,000`，状态栏与请求日志都保留 6 位小数。留空时显示「未配单价」，不编造厂商价格。
- 请求日志：独立开关，默认关闭；开启后只写 `at / model / status / prompt_tokens / completion_tokens / cost / latency_ms / first_token_ms / error(≤200字)`，不写提示词、建议正文或密钥；上限 100 条，可一键清空；本地存储键 `xinfeimd-ai-request-log`。
- 旧凭据清理：保存密钥时把端点写入 `xinfeimd-ai-endpoints`（只存地址，不存密钥）；「清理全部」逐个调用 `ai_clear_key` 删除系统凭据，单点失败不阻断其余端点，清完移除端点记录并刷新 `has_key`。
- 重生成改为重新走确认卡，不再绕过逐次授权直接发送。
- 流式、并发上限 2、90 s 超时、单次不重试、整篇不覆盖、可撤销应用等约束保持不变。

## 未覆盖（不伪造）

1. **自动重试/退避未做**：当前重试上限为 0，失败即报错；没有 429/5xx 的延迟重试与队列等待提示。
2. **费用单价需手工填写**：不内置任何厂商价目，也不联网拉价；用户不填则不估算。
3. **日志无导出/过滤**：只展示最近 3 条，可清空；没有按模型/状态筛选或导出文件。
4. **旧凭据清理依赖本机记录**：只能删本应用在这台机器上记录过的端点；手工写入或旧版本未记录的凭据无法枚举。
5. **F-28 全量评测未做**：200 条中英评测集、语义保真/事实性/可应用率阈值仍未跑。
6. **应用仍为纯文本替换**：带行内标记的选区会丢格式；整篇作用域不直接覆盖。
7. **RAG/Agent 未做**：F-30、F-31 未开始。

## 复跑

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
pnpm tauri dev
# 另一个终端
node scripts/verify-ai.mjs
```
