//! Bodies of the agent's HTTP API that the frontend sends and receives. Field
//! names are the wire contract with `packages/aurora-agent/src/routes` on
//! one side and `app/src/lib/ipc.ts` on the other.

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize, Deserialize)]
pub struct StepRequest {
    pub session_id: String,
    pub goal: Option<String>,
    pub last_output: Option<String>,
    pub exit_code: Option<i32>,
    pub agent_type: Option<String>,
    pub mode: Option<String>,
    /// The folder that relative paths belong to.
    pub workspace: Option<String>,
    pub model: Option<String>,
    pub file_context: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ApproveToolRequest {
    pub agent_type: Option<String>,
    pub mode: Option<String>,
    /// The folder that relative paths belong to.
    pub workspace: Option<String>,
    pub session_id: String,
    pub model: Option<String>,
    #[serde(rename = "runId")]
    pub run_id: String,
    #[serde(rename = "toolCallId")]
    pub tool_call_id: Option<String>,
    #[serde(rename = "resumeData")]
    pub resume_data: Option<Value>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DeclineToolRequest {
    pub agent_type: Option<String>,
    pub mode: Option<String>,
    /// The folder that relative paths belong to.
    pub workspace: Option<String>,
    pub session_id: String,
    pub model: Option<String>,
    #[serde(rename = "runId")]
    pub run_id: String,
    #[serde(rename = "toolCallId")]
    pub tool_call_id: Option<String>,
    /// Why the call was declined, passed on to the model.
    pub feedback: Option<String>,
}

/// Outcome of a step, an approval or a decline.
#[derive(Debug, Serialize, Deserialize)]
pub struct StepResponse {
    pub status: String,
    pub command: Option<String>,
    pub explanation: Option<String>,
    pub message: Option<String>,
    #[serde(alias = "runId")]
    pub run_id: Option<String>,
    #[serde(alias = "toolCallId")]
    pub tool_call_id: Option<String>,
    #[serde(alias = "toolName")]
    pub tool_name: Option<String>,
    pub args: Option<Value>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BtwRequest {
    pub message: String,
    pub model: Option<String>,
    pub workspace: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BtwResponse {
    pub status: String,
    pub message: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct InlineCompletion {
    pub status: String,
    pub completion: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SkillInfo {
    pub name: String,
    pub path: String,
    pub source: String,
    pub description: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct McpInfo {
    pub name: String,
    #[serde(rename = "type")]
    pub server_type: String,
    pub command: Option<String>,
    pub args: Option<Vec<String>>,
    pub url: Option<String>,
    pub description: Option<String>,
    pub source: String,
}

/// Skills or MCP servers found for a project and for the user.
#[derive(Debug, Serialize, Deserialize)]
pub struct ResourceList<T> {
    pub status: String,
    pub project: Vec<T>,
    pub global: Vec<T>,
    pub total: u64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct FileSelection {
    pub path: String,
    #[serde(rename = "startLine")]
    pub start_line: i64,
    #[serde(rename = "endLine")]
    pub end_line: i64,
    pub text: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct FileContextRequest {
    pub paths: Vec<String>,
    pub cwd: Option<String>,
    pub preview_chars: Option<u64>,
    pub selection: Option<FileSelection>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct FileContextResponse {
    pub status: String,
    pub context: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SessionTitleRequest {
    pub goal: String,
    pub model: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SessionTitleResponse {
    pub status: String,
    pub title: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TranscribeRequest {
    pub audio_base64: String,
    pub mime_type: Option<String>,
    pub language: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TranscribeResponse {
    pub status: String,
    pub text: Option<String>,
    pub message: Option<String>,
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;

    fn field_names(value: impl Serialize) -> BTreeSet<String> {
        let value = serde_json::to_value(value).unwrap();
        value.as_object().unwrap().keys().cloned().collect()
    }

    /// The agent ignores fields it does not know, so a misspelled one is lost
    /// without any error. Each list is what the route reads.
    #[test]
    fn request_fields_match_what_the_routes_read() {
        let decline = DeclineToolRequest {
            agent_type: None,
            mode: None,
            workspace: None,
            session_id: String::new(),
            model: None,
            run_id: String::new(),
            tool_call_id: None,
            feedback: None,
        };
        let expected = [
            "agent_type",
            "feedback",
            "mode",
            "model",
            "runId",
            "session_id",
            "toolCallId",
            "workspace",
        ];
        assert_eq!(field_names(decline), expected.map(String::from).into());

        let approve = ApproveToolRequest {
            agent_type: None,
            mode: None,
            workspace: None,
            session_id: String::new(),
            model: None,
            run_id: String::new(),
            tool_call_id: None,
            resume_data: None,
        };
        let expected = [
            "agent_type",
            "mode",
            "model",
            "resumeData",
            "runId",
            "session_id",
            "toolCallId",
            "workspace",
        ];
        assert_eq!(field_names(approve), expected.map(String::from).into());
    }

    #[test]
    fn step_responses_reach_the_frontend_in_snake_case() {
        let response: StepResponse = serde_json::from_value(serde_json::json!({
            "status": "requires_approval",
            "runId": "r1",
            "toolCallId": "t1",
            "toolName": "shell",
        }))
        .unwrap();
        let value = serde_json::to_value(response).unwrap();
        assert_eq!(value["run_id"], "r1");
        assert_eq!(value["tool_call_id"], "t1");
        assert_eq!(value["tool_name"], "shell");
    }
}
