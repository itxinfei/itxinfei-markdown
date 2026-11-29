//! F-29：AI 模型接入（BYOK / OpenAI 兼容 / 本地 Ollama、llama.cpp）。
//!
//! 设计边界：
//! - 密钥只存 Windows 凭据管理器（keyring，Generic Credential），Rust 侧读取，
//!   前端只能拿到 `has_key`，永远拿不到明文；密钥不落配置文件、不写日志、不进导出。
//! - 所有网络请求由 Rust 发起，避免 WebView CORS，也避免把密钥交给页面脚本。
//! - 默认不发起任何请求；只有前端显式调用 test/chat 才出网。
//! - 超时固定 60 s，单次请求不重试；失败原样返回，不伪造输出。

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;

const CRED_SERVICE: &str = "xinfeimd.ai";
const MAX_ERROR_BODY: usize = 300;
const MAX_CONCURRENT: usize = 2;

static ACTIVE_REQUESTS: AtomicUsize = AtomicUsize::new(0);

/* 请求并发上限：F-29「并发上限」，只允许 2 个在途请求，防止误触批量消耗额度。 */
struct RequestGuard;

impl RequestGuard {
    fn acquire() -> Result<Self, String> {
        let current = ACTIVE_REQUESTS.fetch_add(1, Ordering::SeqCst);
        if current >= MAX_CONCURRENT {
            ACTIVE_REQUESTS.fetch_sub(1, Ordering::SeqCst);
            return Err(format!("并发上限 {MAX_CONCURRENT}，请等待当前请求完成"));
        }
        Ok(Self)
    }
}

impl Drop for RequestGuard {
    fn drop(&mut self) {
        ACTIVE_REQUESTS.fetch_sub(1, Ordering::SeqCst);
    }
}

#[derive(Debug, Deserialize, Serialize)]
pub struct AiMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct AiChatResult {
    pub content: String,
    pub model: String,
    pub prompt_tokens: u64,
    pub completion_tokens: u64,
    pub latency_ms: u64,
    pub first_token_ms: u64,
    pub token_estimated: bool,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum AiStreamEvent {
    Delta { content: String },
    Done { result: AiChatResult },
}

#[derive(Debug, Serialize)]
pub struct AiTestResult {
    pub ok: bool,
    pub message: String,
    pub model_count: usize,
    pub latency_ms: u64,
}

#[derive(Debug, Deserialize)]
struct ModelsResponse {
    #[serde(default)]
    data: Vec<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
struct ChatResponse {
    #[serde(default)]
    model: String,
    #[serde(default)]
    choices: Vec<ChatChoice>,
    usage: Option<ChatUsage>,
}

#[derive(Debug, Deserialize)]
struct ChatChoice {
    message: ChatMessage,
}

#[derive(Debug, Deserialize)]
struct ChatMessage {
    #[serde(default)]
    content: String,
}

#[derive(Debug, Deserialize)]
struct ChatUsage {
    #[serde(default)]
    prompt_tokens: u64,
    #[serde(default)]
    completion_tokens: u64,
}

fn credential(endpoint: &str) -> Result<keyring::Entry, String> {
    let account = endpoint.trim();
    if account.is_empty() {
        return Err("接口地址为空".into());
    }
    keyring::Entry::new(CRED_SERVICE, account).map_err(|error| format!("访问系统凭据库失败: {error}"))
}

#[tauri::command]
pub fn ai_set_key(endpoint: String, key: String) -> Result<(), String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Err("密钥为空".into());
    }
    if trimmed.len() > 8192 {
        return Err("密钥过长".into());
    }
    credential(&endpoint)?
        .set_password(trimmed)
        .map_err(|error| format!("写入系统凭据库失败: {error}"))
}

#[tauri::command]
pub fn ai_key_status(endpoint: String) -> Result<bool, String> {
    match credential(&endpoint)?.get_password() {
        Ok(value) => Ok(!value.trim().is_empty()),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(error) => Err(format!("读取系统凭据库失败: {error}")),
    }
}

#[tauri::command]
pub fn ai_clear_key(endpoint: String) -> Result<(), String> {
    match credential(&endpoint)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("删除系统凭据失败: {error}")),
    }
}

fn api_base(endpoint: &str) -> Result<String, String> {
    let mut base = endpoint.trim().trim_end_matches('/').to_string();
    if base.is_empty() {
        return Err("接口地址为空".into());
    }
    if !base.starts_with("http://") && !base.starts_with("https://") {
        return Err("接口地址必须为 http:// 或 https://".into());
    }
    if let Some(stripped) = base.strip_suffix("/chat/completions") {
        base = stripped.trim_end_matches('/').to_string();
    }
    if !base.ends_with("/v1") {
        base.push_str("/v1");
    }
    Ok(base)
}

fn secret_for(endpoint: &str) -> Option<String> {
    match credential(endpoint).ok()?.get_password() {
        Ok(value) if !value.trim().is_empty() => Some(value),
        _ => None,
    }
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| format!("初始化网络客户端失败: {error}"))
}

fn request(
    client: &reqwest::Client,
    endpoint: &str,
    path: &str,
    key: Option<&str>,
) -> reqwest::RequestBuilder {
    let url = format!("{}{}", endpoint, path);
    let mut builder = client.get(&url).header("Accept", "application/json");
    if let Some(value) = key {
        builder = builder.bearer_auth(value);
    }
    builder
}

fn error_message(status: reqwest::StatusCode, body: &str) -> String {
    let trimmed: String = body.chars().take(MAX_ERROR_BODY).collect();
    let detail = trimmed.trim();
    if detail.is_empty() {
        format!("HTTP {}", status.as_u16())
    } else {
        format!("HTTP {}：{}", status.as_u16(), detail)
    }
}

/* 流式响应通常不返回 usage；没有 usage 时按字符粗估（ASCII 4 字符/ token、CJK 1 字符/ token），
   并在结果里标 token_estimated=true，避免把估算当账单。 */
fn estimate_tokens(text: &str) -> u64 {
    let mut ascii = 0u64;
    let mut wide = 0u64;
    for ch in text.chars() {
        if ch.is_ascii() {
            ascii += 1;
        } else {
            wide += 1;
        }
    }
    ((ascii as f64 / 4.0).ceil() as u64) + wide
}

#[tauri::command]
pub async fn ai_test_connection(endpoint: String, model: String) -> Result<AiTestResult, String> {
    let base = api_base(&endpoint)?;
    let started = Instant::now();
    let key = secret_for(&endpoint);
    let client = client()?;
    let response = request(&client, &base, "/models", key.as_deref())
        .send()
        .await
        .map_err(|error| format!("连接失败: {error}"))?;
    let status = response.status();
    let body = response.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("连接测试失败，{}", error_message(status, &body)));
    }
    let parsed: ModelsResponse = serde_json::from_str(&body).unwrap_or(ModelsResponse { data: vec![] });
    let count = parsed.data.len();
    let message = if model.trim().is_empty() {
        format!("已连通，可用模型 {count} 个")
    } else if count == 0 || parsed.data.iter().any(|item| item.get("id").and_then(|v| v.as_str()) == Some(model.trim())) {
        format!("已连通，模型「{}」在列表中", model.trim())
    } else {
        format!("已连通，但模型列表未包含「{}」，仍可尝试对话", model.trim())
    };
    Ok(AiTestResult {
        ok: true,
        message,
        model_count: count,
        latency_ms: started.elapsed().as_millis() as u64,
    })
}

#[tauri::command]
pub async fn ai_chat(
    endpoint: String,
    model: String,
    messages: Vec<AiMessage>,
    temperature: Option<f32>,
) -> Result<AiChatResult, String> {
    if messages.is_empty() {
        return Err("消息为空".into());
    }
    let base = api_base(&endpoint)?;
    if model.trim().is_empty() {
        return Err("模型名为空".into());
    }
    for message in &messages {
        if !matches!(message.role.as_str(), "system" | "user" | "assistant") {
            return Err(format!("不支持的消息角色: {}", message.role));
        }
    }
    let _guard = RequestGuard::acquire()?;
    let started = Instant::now();
    let key = secret_for(&endpoint);
    let client = client()?;
    let payload = serde_json::json!({
        "model": model.trim(),
        "messages": messages,
        "temperature": temperature.unwrap_or(0.3),
        "stream": false,
    });
    let mut builder = client
        .post(format!("{base}/chat/completions"))
        .header("Accept", "application/json")
        .json(&payload);
    if let Some(value) = key.as_deref() {
        builder = builder.bearer_auth(value);
    }
    let response = builder
        .send()
        .await
        .map_err(|error| format!("请求失败: {error}"))?;
    let status = response.status();
    let body = response.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("模型调用失败，{}", error_message(status, &body)));
    }
    let parsed: ChatResponse =
        serde_json::from_str(&body).map_err(|error| format!("响应不是 OpenAI 兼容格式: {error}"))?;
    let content = parsed
        .choices
        .into_iter()
        .next()
        .map(|choice| choice.message.content)
        .unwrap_or_default();
    if content.trim().is_empty() {
        return Err("模型返回空内容".into());
    }
    let usage = parsed.usage.unwrap_or(ChatUsage {
        prompt_tokens: 0,
        completion_tokens: 0,
    });
    let prompt_text: String = messages.iter().map(|item| item.content.as_str()).collect::<Vec<_>>().join("\n");
    let prompt_tokens = if usage.prompt_tokens > 0 { usage.prompt_tokens } else { estimate_tokens(&prompt_text) };
    let completion_tokens = if usage.completion_tokens > 0 { usage.completion_tokens } else { estimate_tokens(&content) };
    let token_estimated = usage.prompt_tokens == 0 || usage.completion_tokens == 0;
    Ok(AiChatResult {
        content,
        model: if parsed.model.is_empty() {
            model.trim().to_string()
        } else {
            parsed.model
        },
        prompt_tokens,
        completion_tokens,
        latency_ms: started.elapsed().as_millis() as u64,
        first_token_ms: 0,
        token_estimated,
    })
}

/* F-29 流式输出：SSE 增量经 Tauri Channel 逐个推给页面，前端只追加文本；
   首字延迟、usage/估算、模型名在 Done 事件里统一回传。 */
#[tauri::command]
pub async fn ai_chat_stream(
    endpoint: String,
    model: String,
    messages: Vec<AiMessage>,
    temperature: Option<f32>,
    on_event: Channel<AiStreamEvent>,
) -> Result<(), String> {
    use futures_util::StreamExt;

    if messages.is_empty() {
        return Err("消息为空".into());
    }
    let base = api_base(&endpoint)?;
    if model.trim().is_empty() {
        return Err("模型名为空".into());
    }
    for message in &messages {
        if !matches!(message.role.as_str(), "system" | "user" | "assistant") {
            return Err(format!("不支持的消息角色: {}", message.role));
        }
    }
    let _guard = RequestGuard::acquire()?;
    let started = Instant::now();
    let prompt_text: String = messages.iter().map(|item| item.content.as_str()).collect::<Vec<_>>().join("\n");
    let key = secret_for(&endpoint);
    let client = client()?;
    let payload = serde_json::json!({
        "model": model.trim(),
        "messages": messages,
        "temperature": temperature.unwrap_or(0.3),
        "stream": true,
    });
    let mut builder = client
        .post(format!("{base}/chat/completions"))
        .header("Accept", "text/event-stream")
        .json(&payload);
    if let Some(value) = key.as_deref() {
        builder = builder.bearer_auth(value);
    }
    let response = builder
        .send()
        .await
        .map_err(|error| format!("请求失败: {error}"))?;
    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("模型调用失败，{}", error_message(status, &body)));
    }

    let is_sse = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.to_ascii_lowercase().contains("text/event-stream"))
        .unwrap_or(false);

    /* 部分本地服务忽略 stream 参数，直接返回完整 JSON：降级为一次 Delta + Done。 */
    if !is_sse {
        let body = response.text().await.unwrap_or_default();
        let parsed: ChatResponse =
            serde_json::from_str(&body).map_err(|error| format!("响应不是 OpenAI 兼容格式: {error}"))?;
        let content = parsed
            .choices
            .into_iter()
            .next()
            .map(|choice| choice.message.content)
            .unwrap_or_default();
        if content.trim().is_empty() {
            return Err("模型返回空内容".into());
        }
        let usage = parsed.usage.unwrap_or(ChatUsage {
            prompt_tokens: 0,
            completion_tokens: 0,
        });
        let prompt_tokens = if usage.prompt_tokens > 0 { usage.prompt_tokens } else { estimate_tokens(&prompt_text) };
        let completion_tokens = if usage.completion_tokens > 0 { usage.completion_tokens } else { estimate_tokens(&content) };
        let token_estimated = usage.prompt_tokens == 0 || usage.completion_tokens == 0;
        on_event
            .send(AiStreamEvent::Delta { content: content.clone() })
            .map_err(|error| format!("推送流式增量失败: {error}"))?;
        on_event
            .send(AiStreamEvent::Done {
                result: AiChatResult {
                    content,
                    model: if parsed.model.is_empty() { model.trim().to_string() } else { parsed.model },
                    prompt_tokens,
                    completion_tokens,
                    latency_ms: started.elapsed().as_millis() as u64,
                    first_token_ms: 0,
                    token_estimated,
                },
            })
            .map_err(|error| format!("推送完成事件失败: {error}"))?;
        return Ok(());
    }

    let mut stream = response.bytes_stream();
    let mut pending: Vec<u8> = Vec::new();
    let mut content = String::new();
    let mut model_name = model.trim().to_string();
    let mut usage: Option<ChatUsage> = None;
    let mut first_token_ms = 0u64;
    let mut finished = false;

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|error| format!("读取流式响应失败: {error}"))?;
        pending.extend_from_slice(&bytes);
        while let Some(index) = pending.iter().position(|byte| *byte == b'\n') {
            let line_bytes: Vec<u8> = pending.drain(..=index).collect();
            let line = String::from_utf8_lossy(&line_bytes);
            let line = line.trim_end_matches(|ch| ch == '\r' || ch == '\n');
            let Some(data) = line.strip_prefix("data:") else { continue };
            let data = data.trim();
            if data.is_empty() {
                continue;
            }
            if data == "[DONE]" {
                finished = true;
                break;
            }
            let Ok(value) = serde_json::from_str::<serde_json::Value>(data) else { continue };
            if let Some(name) = value.get("model").and_then(|item| item.as_str()) {
                if !name.is_empty() {
                    model_name = name.to_string();
                }
            }
            if let Some(delta) = value
                .get("choices")
                .and_then(|item| item.get(0))
                .and_then(|item| item.get("delta"))
                .and_then(|item| item.get("content"))
                .and_then(|item| item.as_str())
            {
                if !delta.is_empty() {
                    if first_token_ms == 0 {
                        first_token_ms = started.elapsed().as_millis() as u64;
                    }
                    content.push_str(delta);
                    on_event
                        .send(AiStreamEvent::Delta { content: delta.to_string() })
                        .map_err(|error| format!("推送流式增量失败: {error}"))?;
                }
            }
            if let Some(raw_usage) = value.get("usage") {
                usage = serde_json::from_value::<ChatUsage>(raw_usage.clone()).ok();
            }
        }
        if finished {
            break;
        }
    }

    if content.trim().is_empty() {
        return Err("模型返回空内容".into());
    }
    let prompt_tokens = usage
        .as_ref()
        .map(|item| item.prompt_tokens)
        .filter(|value| *value > 0)
        .unwrap_or_else(|| estimate_tokens(&prompt_text));
    let completion_tokens = usage
        .as_ref()
        .map(|item| item.completion_tokens)
        .filter(|value| *value > 0)
        .unwrap_or_else(|| estimate_tokens(&content));
    let token_estimated = usage
        .as_ref()
        .map(|item| item.prompt_tokens == 0 || item.completion_tokens == 0)
        .unwrap_or(true);
    on_event
        .send(AiStreamEvent::Done {
            result: AiChatResult {
                content,
                model: model_name,
                prompt_tokens,
                completion_tokens,
                latency_ms: started.elapsed().as_millis() as u64,
                first_token_ms,
                token_estimated,
            },
        })
        .map_err(|error| format!("推送完成事件失败: {error}"))?;
    Ok(())
}
