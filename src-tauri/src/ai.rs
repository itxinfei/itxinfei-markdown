//! F-29：AI 模型接入（BYOK / OpenAI 兼容 / 本地 Ollama、llama.cpp）。
//!
//! 设计边界：
//! - 密钥只存 Windows 凭据管理器（keyring，Generic Credential），Rust 侧读取，
//!   前端只能拿到 `has_key`，永远拿不到明文；密钥不落配置文件、不写日志、不进导出。
//! - 所有网络请求由 Rust 发起，避免 WebView CORS，也避免把密钥交给页面脚本。
//! - 默认不发起任何请求；只有前端显式调用 test/chat 才出网。
//! - 超时固定 60 s，单次请求不重试；失败原样返回，不伪造输出。

use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

const CRED_SERVICE: &str = "xinfeimd.ai";
const MAX_ERROR_BODY: usize = 300;

#[derive(Debug, Deserialize, Serialize)]
pub struct AiMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct AiChatResult {
    pub content: String,
    pub model: String,
    pub prompt_tokens: u64,
    pub completion_tokens: u64,
    pub latency_ms: u64,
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
        .timeout(Duration::from_secs(60))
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
    Ok(AiChatResult {
        content,
        model: if parsed.model.is_empty() {
            model.trim().to_string()
        } else {
            parsed.model
        },
        prompt_tokens: usage.prompt_tokens,
        completion_tokens: usage.completion_tokens,
        latency_ms: started.elapsed().as_millis() as u64,
    })
}
