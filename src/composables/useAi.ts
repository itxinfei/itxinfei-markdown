/*
 * F-29 模型接入：前端只保存端点/模型/开关，密钥一律交 Rust 写系统凭据库。
 * 默认关闭；只有调用 test/chat 才出网，前端不接触密钥明文。
 */
import { ref } from "vue";
import { Channel, invoke } from "@tauri-apps/api/core";

export interface AiChatResult {
  content: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
  first_token_ms?: number;
  token_estimated?: boolean;
  attempts?: number;
}

type AiStreamEvent =
  | { type: "delta"; content: string }
  | { type: "done"; result: AiChatResult };

export interface AiTestResult {
  ok: boolean;
  message: string;
  model_count: number;
  latency_ms: number;
}

export interface AiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AiRequestLog {
  at: string;
  model: string;
  status: "success" | "error";
  prompt_tokens: number;
  completion_tokens: number;
  cost: number | null;
  latency_ms: number;
  first_token_ms: number;
  attempts?: number;
  error?: string;
}

const KEY_ENABLED = "xinfeimd-ai-enabled";
const KEY_ENDPOINT = "xinfeimd-ai-endpoint";
const KEY_MODEL = "xinfeimd-ai-model";
const KEY_INPUT_PRICE = "xinfeimd-ai-input-price";
const KEY_OUTPUT_PRICE = "xinfeimd-ai-output-price";
const KEY_LOG_ENABLED = "xinfeimd-ai-log-enabled";
const KEY_LOG = "xinfeimd-ai-request-log";
const KEY_ENDPOINTS = "xinfeimd-ai-endpoints";
const KEY_RETRIES = "xinfeimd-ai-retries";
const MAX_LOG = 100;
const MAX_RETRIES = 3;

function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

const DEFAULT_ENDPOINT = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4o-mini";

function readRetries(): number {
  const value = Number(localStorage.getItem(KEY_RETRIES) ?? "1");
  return Number.isInteger(value) && value >= 0 && value <= MAX_RETRIES ? value : 1;
}

function attemptsFromError(error: unknown): number {
  const match = String(error).match(/已尝试\s*(\d+)\s*次/);
  return match ? Number(match[1]) || 1 : 1;
}

export function useAi() {
  const enabled = ref(localStorage.getItem(KEY_ENABLED) === "1");
  const endpoint = ref(localStorage.getItem(KEY_ENDPOINT) || DEFAULT_ENDPOINT);
  const model = ref(localStorage.getItem(KEY_MODEL) || DEFAULT_MODEL);
  const inputPrice = ref(localStorage.getItem(KEY_INPUT_PRICE) || "");
  const outputPrice = ref(localStorage.getItem(KEY_OUTPUT_PRICE) || "");
  const logEnabled = ref(localStorage.getItem(KEY_LOG_ENABLED) === "1");
  const requestLog = ref<AiRequestLog[]>(readLog());
  const knownEndpoints = ref<string[]>(readEndpoints());
  const retries = ref(readRetries());
  const hasKey = ref(false);

  function readEndpoints(): string[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(KEY_ENDPOINTS) || "[]");
      return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string" && item.trim()) : [];
    } catch {
      return [];
    }
  }

  function readLog(): AiRequestLog[] {
    try {
      const parsed = JSON.parse(localStorage.getItem(KEY_LOG) || "[]");
      return Array.isArray(parsed) ? (parsed as AiRequestLog[]).slice(0, MAX_LOG) : [];
    } catch {
      return [];
    }
  }

  function unitPrice(raw: string): number | null {
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  function estimateCost(promptTokens: number, completionTokens: number): number | null {
    const input = unitPrice(inputPrice.value);
    const output = unitPrice(outputPrice.value);
    if (input === null || output === null) return null;
    return (promptTokens * input + completionTokens * output) / 1_000_000;
  }

  function logRequest(entry: AiRequestLog): void {
    if (!logEnabled.value) return;
    requestLog.value = [entry, ...requestLog.value].slice(0, MAX_LOG);
    localStorage.setItem(KEY_LOG, JSON.stringify(requestLog.value));
  }

  function setLogEnabled(value: boolean): void {
    logEnabled.value = value;
    localStorage.setItem(KEY_LOG_ENABLED, value ? "1" : "0");
  }

  function clearLog(): void {
    requestLog.value = [];
    localStorage.removeItem(KEY_LOG);
  }

  function setRetries(value: number): void {
    const next = Number.isInteger(value) ? Math.min(MAX_RETRIES, Math.max(0, value)) : 1;
    retries.value = next;
    localStorage.setItem(KEY_RETRIES, String(next));
  }

  /* 导出当前筛选后的日志；Rust 落盘到下载目录，前端只拿到路径，不回读文件。 */
  async function exportLog(entries: AiRequestLog[], filter: string): Promise<string> {
    if (!isTauri()) throw new Error("仅桌面端可导出日志");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const payload = {
      schema: "xinfeimd.ai.request-log.v1",
      exported_at: new Date().toISOString(),
      filter,
      count: entries.length,
      entries,
    };
    return invoke<string>("ai_export_log", {
      content: `${JSON.stringify(payload, null, 2)}\n`,
      fileName: `xinfeimd-ai-log-${stamp}.json`,
    });
  }
  const busy = ref(false);
  const streaming = ref(false);
  const status = ref("");

  function persist(): void {
    localStorage.setItem(KEY_ENABLED, enabled.value ? "1" : "0");
    localStorage.setItem(KEY_ENDPOINT, endpoint.value.trim());
    localStorage.setItem(KEY_MODEL, model.value.trim());
    localStorage.setItem(KEY_INPUT_PRICE, inputPrice.value.trim());
    localStorage.setItem(KEY_OUTPUT_PRICE, outputPrice.value.trim());
  }

  function setEnabled(value: boolean): void {
    enabled.value = value;
    persist();
    if (!value) status.value = "已关闭：不会发起任何模型请求";
  }

  async function refreshKey(): Promise<void> {
    if (!isTauri() || !endpoint.value.trim()) {
      hasKey.value = false;
      return;
    }
    try {
      hasKey.value = await invoke<boolean>("ai_key_status", {
        endpoint: endpoint.value.trim(),
      });
    } catch {
      hasKey.value = false;
    }
  }

  async function saveKey(key: string): Promise<void> {
    if (!isTauri()) throw new Error("仅桌面端可保存密钥");
    const target = endpoint.value.trim();
    await invoke("ai_set_key", {
      endpoint: target,
      key,
    });
    hasKey.value = true;
    if (!knownEndpoints.value.includes(target)) {
      knownEndpoints.value = [...knownEndpoints.value, target];
      localStorage.setItem(KEY_ENDPOINTS, JSON.stringify(knownEndpoints.value));
    }
    status.value = "密钥已写入系统凭据库（页面不再持有明文）";
  }

  async function clearKey(): Promise<void> {
    if (!isTauri()) return;
    const target = endpoint.value.trim();
    await invoke("ai_clear_key", { endpoint: target });
    hasKey.value = false;
    knownEndpoints.value = knownEndpoints.value.filter((item) => item !== target);
    localStorage.setItem(KEY_ENDPOINTS, JSON.stringify(knownEndpoints.value));
    status.value = "已删除系统凭据";
  }

  /* 凭据枚举只依赖本地记录过的端点，不读密钥本身；解决换端点后旧凭据残留。 */
  async function clearAllKeys(): Promise<number> {
    if (!isTauri()) return 0;
    let cleared = 0;
    for (const item of knownEndpoints.value) {
      try {
        await invoke("ai_clear_key", { endpoint: item });
        cleared += 1;
      } catch {
        /* 单点失败不阻断其余清理 */
      }
    }
    knownEndpoints.value = [];
    localStorage.removeItem(KEY_ENDPOINTS);
    await refreshKey();
    status.value = `已清理 ${cleared} 个端点的系统凭据`;
    return cleared;
  }

  async function testConnection(): Promise<AiTestResult> {
    if (!isTauri()) throw new Error("仅桌面端可测试连接");
    if (!endpoint.value.trim()) throw new Error("请先填写接口地址");
    if (!model.value.trim()) throw new Error("请先填写模型名");
    persist();
    busy.value = true;
    status.value = "正在测试连接…";
    try {
      const result = await invoke<AiTestResult>("ai_test_connection", {
        endpoint: endpoint.value.trim(),
        model: model.value.trim(),
      });
      status.value = `${result.message}（${result.latency_ms} ms）`;
      return result;
    } catch (error) {
      status.value = String(error);
      throw error;
    } finally {
      busy.value = false;
    }
  }

  async function chat(
    messages: AiMessage[],
    temperature = 0.3
  ): Promise<AiChatResult> {
    if (!isTauri()) throw new Error("仅桌面端可调用模型");
    if (!enabled.value) throw new Error("AI 未启用");
    if (!endpoint.value.trim()) throw new Error("接口地址为空");
    if (!model.value.trim()) throw new Error("模型名为空");
    busy.value = true;
    status.value = "正在生成建议…";
    try {
      const result = await invoke<AiChatResult>("ai_chat", {
        endpoint: endpoint.value.trim(),
        model: model.value.trim(),
        messages,
        temperature,
        retries: retries.value,
      });
      const cost = estimateCost(result.prompt_tokens, result.completion_tokens);
      const retryNote = (result.attempts ?? 1) > 1 ? `，重试 ${(result.attempts ?? 1) - 1} 次` : "";
      status.value = `完成：${result.model}，${result.latency_ms} ms${retryNote}，token ${result.prompt_tokens}+${result.completion_tokens}${result.token_estimated ? "（估算）" : ""}${cost !== null ? `，估算 ¥${cost.toFixed(6)}` : ""}`;
      logRequest({
        at: new Date().toISOString(),
        model: result.model,
        status: "success",
        prompt_tokens: result.prompt_tokens,
        completion_tokens: result.completion_tokens,
        cost,
        latency_ms: result.latency_ms,
        first_token_ms: result.first_token_ms ?? 0,
        attempts: result.attempts ?? 1,
      });
      return result;
    } catch (error) {
      status.value = String(error);
      logRequest({
        at: new Date().toISOString(),
        model: model.value.trim(),
        status: "error",
        prompt_tokens: 0,
        completion_tokens: 0,
        cost: null,
        latency_ms: 0,
        first_token_ms: 0,
        attempts: attemptsFromError(error),
        error: String(error).slice(0, 200),
      });
      throw error;
    } finally {
      busy.value = false;
    }
  }

  /* F-29 流式：Rust SSE → Channel 增量，页面边收边渲染；Done 携带完整结果。 */
  async function chatStream(
    messages: AiMessage[],
    temperature = 0.3,
    onDelta?: (content: string, accumulated: string) => void
  ): Promise<AiChatResult> {
    if (!isTauri()) throw new Error("仅桌面端可调用模型");
    if (!enabled.value) throw new Error("AI 未启用");
    if (!endpoint.value.trim()) throw new Error("接口地址为空");
    if (!model.value.trim()) throw new Error("模型名为空");
    busy.value = true;
    streaming.value = true;
    status.value = "正在生成建议（流式）…";
    let accumulated = "";
    const done: { result: AiChatResult | null } = { result: null };
    const channel = new Channel<AiStreamEvent>();
    channel.onmessage = (message) => {
      if (message.type === "delta") {
        accumulated += message.content;
        status.value = `生成中… ${accumulated.length} 字`;
        onDelta?.(message.content, accumulated);
      } else if (message.type === "done") {
        done.result = message.result;
      }
    };
    try {
      await invoke("ai_chat_stream", {
        endpoint: endpoint.value.trim(),
        model: model.value.trim(),
        messages,
        temperature,
        retries: retries.value,
        onEvent: channel,
      });
      if (!done.result) throw new Error("流式响应未收到完成事件");
      const final = done.result;
      const cost = estimateCost(final.prompt_tokens, final.completion_tokens);
      const retryNote = (final.attempts ?? 1) > 1 ? `，重试 ${(final.attempts ?? 1) - 1} 次` : "";
      status.value = `完成${retryNote}：${final.model}，${final.latency_ms} ms，首字 ${final.first_token_ms ?? 0} ms，token ${final.prompt_tokens}+${final.completion_tokens}${final.token_estimated ? "（估算）" : ""}${cost !== null ? `，估算 ¥${cost.toFixed(6)}` : ""}`;
      logRequest({
        at: new Date().toISOString(),
        model: final.model,
        status: "success",
        prompt_tokens: final.prompt_tokens,
        completion_tokens: final.completion_tokens,
        cost,
        latency_ms: final.latency_ms,
        first_token_ms: final.first_token_ms ?? 0,
        attempts: final.attempts ?? 1,
      });
      return final;
    } catch (error) {
      status.value = String(error);
      logRequest({
        at: new Date().toISOString(),
        model: model.value.trim(),
        status: "error",
        prompt_tokens: 0,
        completion_tokens: 0,
        cost: null,
        latency_ms: 0,
        first_token_ms: 0,
        attempts: attemptsFromError(error),
        error: String(error).slice(0, 200),
      });
      throw error;
    } finally {
      busy.value = false;
      streaming.value = false;
    }
  }

  return {
    enabled,
    endpoint,
    model,
    inputPrice,
    outputPrice,
    logEnabled,
    requestLog,
    knownEndpoints,
    retries,
    hasKey,
    busy,
    streaming,
    status,
    persist,
    setEnabled,
    setLogEnabled,
    clearLog,
    setRetries,
    exportLog,
    refreshKey,
    saveKey,
    clearKey,
    clearAllKeys,
    testConnection,
    chat,
    chatStream,
  };
}
