use std::collections::HashMap;
use std::time::Duration;

use aurora_core::{AppConfig, AppError};
use aurora_sidecar::api::{
    ApproveToolRequest, BtwRequest, BtwResponse, DeclineToolRequest, FileContextRequest,
    FileContextResponse, InlineCompletion, McpInfo, ResourceList, SessionTitleRequest,
    SessionTitleResponse, SkillInfo, StepRequest, StepResponse, TranscribeRequest,
    TranscribeResponse, WorkspaceInfo,
};
use serde_json::{json, Value};
use tauri::{command, State};

use crate::agent_environment::agent_environment;
use crate::blocking::run_blocking;
use crate::state::AppState;

/// Calls in which a model generates an answer. The agent gives up after two
/// minutes, and its error is more useful than a timeout here.
const GENERATION_TIMEOUT: Duration = Duration::from_secs(130);
const TRANSCRIBE_TIMEOUT: Duration = Duration::from_secs(90);
const QUESTION_TIMEOUT: Duration = Duration::from_secs(60);
const LOOKUP_TIMEOUT: Duration = Duration::from_secs(30);
const TITLE_TIMEOUT: Duration = Duration::from_secs(20);
const UPDATE_TIMEOUT: Duration = Duration::from_secs(10);

#[command]
pub async fn agent_plan_step(
    state: State<'_, AppState>,
    request: StepRequest,
) -> Result<StepResponse, AppError> {
    let client = state.sidecar.client().await?;
    client
        .post(&["api", "step"], &request, GENERATION_TIMEOUT)
        .await
}

#[command]
pub async fn agent_approve_tool(
    state: State<'_, AppState>,
    request: ApproveToolRequest,
) -> Result<StepResponse, AppError> {
    let client = state.sidecar.client().await?;
    client
        .post(&["api", "tool", "approve"], &request, GENERATION_TIMEOUT)
        .await
}

#[command]
pub async fn agent_decline_tool(
    state: State<'_, AppState>,
    request: DeclineToolRequest,
) -> Result<StepResponse, AppError> {
    let client = state.sidecar.client().await?;
    client
        .post(&["api", "tool", "decline"], &request, GENERATION_TIMEOUT)
        .await
}

/// Abort what the agent is generating for a thread.
#[command]
pub async fn agent_stop_run(state: State<'_, AppState>, thread_id: String) -> Result<(), AppError> {
    let client = state.sidecar.client().await?;
    let body = json!({ "thread_id": thread_id });
    client
        .post::<Value>(&["api", "run", "stop"], &body, UPDATE_TIMEOUT)
        .await
        .map(drop)
}

/// Forget the conversation of a thread.
#[command]
pub async fn agent_clear_thread(
    state: State<'_, AppState>,
    thread_id: String,
) -> Result<(), AppError> {
    let client = state.sidecar.client().await?;
    client
        .delete(&["api", "memory", "thread", &thread_id], UPDATE_TIMEOUT)
        .await
}

#[command]
pub async fn agent_btw(
    state: State<'_, AppState>,
    request: BtwRequest,
) -> Result<BtwResponse, AppError> {
    let client = state.sidecar.client().await?;
    client
        .post(&["api", "btw"], &request, QUESTION_TIMEOUT)
        .await
}

#[command]
pub async fn ai_inline_complete(
    state: State<'_, AppState>,
    context_before: String,
    language: String,
) -> Result<InlineCompletion, AppError> {
    let client = state.sidecar.client().await?;
    let body = json!({ "context_before": context_before, "language": language });
    client
        .post(&["api", "inline-complete"], &body, GENERATION_TIMEOUT)
        .await
}

#[command]
pub async fn agent_transcribe(
    state: State<'_, AppState>,
    request: TranscribeRequest,
) -> Result<TranscribeResponse, AppError> {
    let client = state.sidecar.client().await?;
    client
        .post(&["api", "transcribe"], &request, TRANSCRIBE_TIMEOUT)
        .await
}

#[command]
pub async fn agent_file_context(
    state: State<'_, AppState>,
    request: FileContextRequest,
) -> Result<FileContextResponse, AppError> {
    let client = state.sidecar.client().await?;
    client
        .post(&["api", "file", "context"], &request, LOOKUP_TIMEOUT)
        .await
}

#[command]
pub async fn agent_skills(
    state: State<'_, AppState>,
    cwd: Option<String>,
) -> Result<ResourceList<SkillInfo>, AppError> {
    let client = state.sidecar.client().await?;
    client
        .get(&["api", "skills"], &project_query(&cwd), LOOKUP_TIMEOUT)
        .await
}

#[command]
pub async fn agent_mcp(
    state: State<'_, AppState>,
    cwd: Option<String>,
) -> Result<ResourceList<McpInfo>, AppError> {
    let client = state.sidecar.client().await?;
    client
        .get(&["api", "mcp"], &project_query(&cwd), LOOKUP_TIMEOUT)
        .await
}

fn project_query(cwd: &Option<String>) -> Vec<(&'static str, &str)> {
    let cwd = cwd.as_deref().map(str::trim).filter(|cwd| !cwd.is_empty());
    cwd.map(|cwd| ("cwd", cwd)).into_iter().collect()
}

/// The folder against which the agent resolves relative paths.
#[command]
pub async fn agent_get_workspace(state: State<'_, AppState>) -> Result<WorkspaceInfo, AppError> {
    let client = state.sidecar.client().await?;
    client.get(&["api", "workspace"], &[], UPDATE_TIMEOUT).await
}

#[command]
pub async fn agent_set_workspace(state: State<'_, AppState>, cwd: String) -> Result<(), AppError> {
    let client = state.sidecar.client().await?;
    let body = json!({ "cwd": cwd });
    client
        .post::<Value>(&["api", "workspace"], &body, UPDATE_TIMEOUT)
        .await
        .map(drop)
}

#[command]
pub async fn agent_session_title(
    state: State<'_, AppState>,
    request: SessionTitleRequest,
) -> Result<SessionTitleResponse, AppError> {
    let client = state.sidecar.client().await?;
    client
        .post(&["api", "session", "title"], &request, TITLE_TIMEOUT)
        .await
}

/// What the agent has written so far for a thread that is still running.
#[command]
pub async fn agent_get_thinking(
    state: State<'_, AppState>,
    thread: String,
) -> Result<Value, AppError> {
    let client = state.sidecar.client().await?;
    let query = [("thread", thread.as_str())];
    client
        .get(&["api", "thinking"], &query, LOOKUP_TIMEOUT)
        .await
}

/// Apply changed AI settings to the running agent, so it need not restart.
#[command]
pub async fn agent_update_settings(
    state: State<'_, AppState>,
    config: AppConfig,
) -> Result<(), AppError> {
    let client = state.sidecar.client().await?;
    let environment: HashMap<String, String> =
        run_blocking(move || Ok(agent_environment(&config).into_iter().collect())).await?;
    let body = json!({ "env": environment });
    client
        .post::<Value>(&["api", "settings"], &body, UPDATE_TIMEOUT)
        .await
        .map(drop)
}
