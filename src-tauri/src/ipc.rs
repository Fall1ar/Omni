// ipc.rs — Протокол общения Ядро (Rust) ↔ Плагин (Python)
//
// Формат: JSON-lines через stdin/stdout дочернего процесса.
// Каждое сообщение — одна строка JSON, разделённая '\n'.

use serde::{Deserialize, Serialize};

// ── Исходящие сообщения (Ядро → Плагин) ──────────────────────────────────────

/// Запрос от Ядра к плагину.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IpcRequest {
    pub id: String,
    #[serde(rename = "type")]
    pub msg_type: String, // всегда "request"
    pub method: String,
    #[serde(default)]
    pub params: serde_json::Value,
}

impl IpcRequest {
    pub fn new(method: &str, params: serde_json::Value) -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            msg_type: "request".to_string(),
            method: method.to_string(),
            params,
        }
    }
}

// ── Входящие сообщения (Плагин → Ядро) ───────────────────────────────────────

/// Универсальная обёртка для парсинга входящих сообщений от плагина.
/// Поле `type` определяет, какой это тип: "ready", "response", "error", "log".
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IpcIncoming {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(rename = "type")]
    pub msg_type: String,
    // Для "response":
    #[serde(default)]
    pub result: Option<serde_json::Value>,
    // Для "error":
    #[serde(default)]
    pub code: Option<i32>,
    #[serde(default)]
    pub message: Option<String>,
    // Для "log":
    #[serde(default)]
    pub level: Option<String>,
    #[serde(default)]
    pub text: Option<String>,
}

// ── Перечисление распарсенных сообщений ───────────────────────────────────────

/// Типизированное сообщение после парсинга.
#[derive(Debug, Clone)]
pub enum ParsedMessage {
    Ready,
    Response {
        id: String,
        result: serde_json::Value,
    },
    Error {
        id: Option<String>,
        code: i32,
        message: String,
    },
    Log {
        level: String,
        text: String,
    },
    Unknown(String),
}

impl IpcIncoming {
    /// Преобразует сырое IPC-сообщение в типизированный enum.
    pub fn parse(self) -> Result<ParsedMessage, String> {
        match self.msg_type.as_str() {
            "ready" => Ok(ParsedMessage::Ready),
            "response" => {
                let id = self
                    .id
                    .filter(|id| !id.trim().is_empty())
                    .ok_or_else(|| "Response message requires a non-empty id".to_string())?;
                Ok(ParsedMessage::Response {
                    id,
                    result: self.result.unwrap_or(serde_json::Value::Null),
                })
            }
            "error" => Ok(ParsedMessage::Error {
                id: self.id,
                code: self.code.unwrap_or(-1),
                message: self.message.unwrap_or_else(|| "Unknown error".to_string()),
            }),
            "log" => Ok(ParsedMessage::Log {
                level: self.level.unwrap_or_else(|| "info".to_string()),
                text: self.text.unwrap_or_default(),
            }),
            other => Ok(ParsedMessage::Unknown(other.to_string())),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse_line(line: &str) -> Result<ParsedMessage, String> {
        serde_json::from_str::<IpcIncoming>(line)
            .map_err(|error| error.to_string())
            .and_then(IpcIncoming::parse)
    }

    #[test]
    fn accepts_supported_messages_and_preserves_defaults() {
        assert!(matches!(
            parse_line(r#"{"type":"ready"}"#).unwrap(),
            ParsedMessage::Ready
        ));
        assert!(matches!(
            parse_line(r#"{"type":"response","id":"r1"}"#).unwrap(),
            ParsedMessage::Response { id, result: serde_json::Value::Null } if id == "r1"
        ));
        assert!(matches!(
            parse_line(r#"{"type":"error","message":"failed"}"#).unwrap(),
            ParsedMessage::Error { code: -1, message, .. } if message == "failed"
        ));
        assert!(matches!(
            parse_line(r#"{"type":"log","text":"hello"}"#).unwrap(),
            ParsedMessage::Log { level, text } if level == "info" && text == "hello"
        ));
        assert!(matches!(
            parse_line(r#"{"type":"future"}"#).unwrap(),
            ParsedMessage::Unknown(message_type) if message_type == "future"
        ));
    }

    #[test]
    fn rejects_non_object_messages_and_missing_type() {
        for line in [r#"null"#, r#"7"#, r#""text""#, r#"[]"#, r#"{}"#] {
            assert!(parse_line(line).is_err(), "accepted {line}");
        }
    }

    #[test]
    fn rejects_responses_without_a_non_empty_id() {
        for line in [
            r#"{"type":"response"}"#,
            r#"{"type":"response","id":null}"#,
            r#"{"type":"response","id":""}"#,
            r#"{"type":"response","id":"  "}"#,
        ] {
            assert!(parse_line(line).is_err(), "accepted {line}");
        }
    }
}
