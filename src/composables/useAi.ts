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

const KEY_ENABLED = "xinfeimd-ai-enabled";
const KEY_ENDPOINT = "xinfeimd-ai-endpoint";
const KEY_MODEL = "xinfeimd-ai-model";

function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

const DEFAULT_ENDPOINT = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4o-mini";

export function useAi() {
  const enabled = ref(localStorage.getItem(KEY_ENABLED) === "1");
  const endpoint = ref(localStorage.getItem(KEY_ENDPOINT) || DEFAULT_ENDPOINT);
  const model = ref(localStorage.getItem(KEY_MODEL) || DEFAULT_MODEL);
  const hasKey = ref(false);
  const busy = ref(false);
  const streaming = ref(false);
  const status = ref("");

  function persist(): void {
    localStorage.setItem(KEY_ENABLED, enabled.value ? "1" : "0");
    localStorage.setItem(KEY_ENDPOINT, endpoint.value.trim());
    localStorage.setItem(KEY_MODEL, model.value.trim());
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
    await invoke("ai_set_key", {
      endpoint: endpoint.value.trim(),
      key,
    });
    hasKey.value = true;
    status.value = "密钥已写入系统凭据库（页面不再持有明文）";
  }

  async function clearKey(): Promise<void> {
    if (!isTauri()) return;
    await invoke("ai_clear_key", { endpoint: endpoint.value.trim() });
    hasKey.value = false;
    status.value = "已删除系统凭据";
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
      });
      status.value = `完成：${result.model}，${result.latency_ms} ms，token ${result.prompt_tokens}+${result.completion_tokens}`;
      return result;
    } catch (error) {
      status.value = String(error);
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
        onEvent: channel,
      });
      if (!done.result) throw new Error("流式响应未收到完成事件");
      const final = done.result;
      status.value = `完成：${final.model}，${final.latency_ms} ms，首字 ${final.first_token_ms ?? 0} ms，token ${final.prompt_tokens}+${final.completion_tokens}${final.token_estimated ? "（估算）" : ""}`;
      return final;
    } catch (error) {
      status.value = String(error);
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
    hasKey,
    busy,
    streaming,
    status,
    persist,
    setEnabled,
    refreshKey,
    saveKey,
    clearKey,
    testConnection,
    chat,
    chatStream,
  };
}
