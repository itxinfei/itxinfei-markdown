//! F-29：AI 模型接入（BYOK / OpenAI 兼容 / 本地 Ollama、llama.cpp）。
//!
//! 设计边界：
//! - 密钥只存 Windows 凭据管理器（keyring，Generic Credential），Rust 侧读取，
//!   前端只能拿到 `has_key`，永远拿不到明文；密钥不落配置文件、不写日志、不进导出。
//! - 所有网络请求由 Rust 发起，避免 WebView CORS，也避免把密钥交给页面脚本。
//! - 默认不发起任何请求；只有前端显式调用 test/chat 才出网。
//! - 超时 90 s；仅对连接失败与 408/425/429/5xx 做有上限退避重试，
//!   401/403/400 等确定性错误不重试；已开始输出正文的流不重试，避免重复内容。

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};
use tauri::ipc::Channel;

const CRED_SERVICE: &str = "xinfeimd.ai";
const MAX_ERROR_BODY: usize = 300;
const MAX_CONCURRENT: usize = 2;
const MAX_RETRIES: u32 = 3;
const RETRY_BASE_MS: u64 = 300;
const RETRY_CAP_MS: u64 = 1500;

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

fn retry_limit(raw: Option<u32>) -> u32 {
    raw.unwrap_or(0).min(MAX_RETRIES)
}

/* 对外只报“尝试次数”，不暴露端点或密钥；1 次即未重试。 */
fn attempts_note(attempts: u32) -> String {
    if attempts > 1 {
        format!("（已尝试 {attempts} 次）")
    } else {
        String::new()
    }
}

/* 只重试可能自愈的状态：超时/限流/服务端错误。鉴权、参数、模型不存在立即失败。 */
fn retryable_status(status: reqwest::StatusCode) -> bool {
    matches!(status.as_u16(), 408 | 425 | 429 | 500 | 502 | 503 | 504)
}

fn retryable_error(error: &reqwest::Error) -> bool {
    error.is_timeout() || error.is_connect() || error.is_request()
}

/* 指数退避 300/600/1200 ms，封顶 1500 ms；不加随机抖动，便于真机证据复算。 */
async fn retry_backoff(retry_index: u32) {
    let factor = 1u64 << retry_index.min(4);
    let delay = RETRY_BASE_MS.saturating_mul(factor).min(RETRY_CAP_MS);
    tokio::time::sleep(Duration::from_millis(delay)).await;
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
    pub attempts: u32,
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

/* 请求日志导出：内容由前端按当前筛选序列化，Rust 只负责安全落盘到下载目录。
   文件名只允许字母/数字/点/横线/下划线，禁止路径分隔符与 ..，不覆盖已有文件。 */
#[tauri::command]
pub fn ai_export_log(app: tauri::AppHandle, content: String, file_name: String) -> Result<String, String> {
    use tauri::Manager;

    let safe_name = file_name.trim();
    if !safe_name.ends_with(".json")
        || safe_name.len() > 120
        || !safe_name
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '.' | '-' | '_'))
        || safe_name.contains("..")
    {
        return Err("日志文件名不合法".into());
    }
    if content.len() > 8 * 1024 * 1024 {
        return Err("日志内容过大".into());
    }
    let base = app
        .path()
        .download_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|error| format!("取导出目录失败: {error}"))?;
    let dir = base.join("xinfeimd-ai-logs");
    std::fs::create_dir_all(&dir).map_err(|error| format!("创建日志目录失败: {error}"))?;
    for index in 0..1000u32 {
        let name = if index == 0 {
            safe_name.to_string()
        } else {
            format!("{}-{index}.json", safe_name.trim_end_matches(".json"))
        };
        let path = dir.join(name);
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                use std::io::Write;
                file.write_all(content.as_bytes())
                    .map_err(|error| format!("写入日志失败: {error}"))?;
                return Ok(path.to_string_lossy().to_string());
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("创建日志文件失败: {error}")),
        }
    }
    Err("同名日志过多，请稍后重试".into())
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
    retries: Option<u32>,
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
    let retries = retry_limit(retries);
    let mut retry = 0u32;
    let (parsed, attempts) = loop {
        let mut builder = client
            .post(format!("{base}/chat/completions"))
            .header("Accept", "application/json")
            .json(&payload);
        if let Some(value) = key.as_deref() {
            builder = builder.bearer_auth(value);
        }
        match builder.send().await {
            Ok(response) => {
                let status = response.status();
                let body = response.text().await.unwrap_or_default();
                if !status.is_success() {
                    if retryable_status(status) && retry < retries {
                        retry += 1;
                        retry_backoff(retry).await;
                        continue;
                    }
                    return Err(format!(
                        "模型调用失败，{}{}",
                        error_message(status, &body),
                        attempts_note(retry + 1)
                    ));
                }
                let parsed: ChatResponse = serde_json::from_str(&body)
                    .map_err(|error| format!("响应不是 OpenAI 兼容格式: {error}"))?;
                break (parsed, retry + 1);
            }
            Err(error) => {
                if retryable_error(&error) && retry < retries {
                    retry += 1;
                    retry_backoff(retry).await;
                    continue;
                }
                return Err(format!("请求失败{}: {error}", attempts_note(retry + 1)));
            }
        }
    };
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
        attempts,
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
    retries: Option<u32>,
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
    let retries = retry_limit(retries);
    let mut retry = 0u32;
    /* 只在收到响应头之前重试；一旦进入 SSE，已输出内容不能重放，失败即报错。 */
    let (response, attempts) = loop {
        let mut builder = client
            .post(format!("{base}/chat/completions"))
            .header("Accept", "text/event-stream")
            .json(&payload);
        if let Some(value) = key.as_deref() {
            builder = builder.bearer_auth(value);
        }
        match builder.send().await {
            Ok(response) => {
                let status = response.status();
                if !status.is_success() {
                    let body = response.text().await.unwrap_or_default();
                    if retryable_status(status) && retry < retries {
                        retry += 1;
                        retry_backoff(retry).await;
                        continue;
                    }
                    return Err(format!(
                        "模型调用失败，{}{}",
                        error_message(status, &body),
                        attempts_note(retry + 1)
                    ));
                }
                break (response, retry + 1);
            }
            Err(error) => {
                if retryable_error(&error) && retry < retries {
                    retry += 1;
                    retry_backoff(retry).await;
                    continue;
                }
                return Err(format!("请求失败{}: {error}", attempts_note(retry + 1)));
            }
        }
    };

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
                    attempts,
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
        let bytes = chunk.map_err(|error| {
            format!("读取流式响应失败{}: {error}", attempts_note(attempts))
        })?;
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
                attempts,
            },
        })
        .map_err(|error| format!("推送完成事件失败: {error}"))?;
    Ok(())
}
