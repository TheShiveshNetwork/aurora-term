use aurora_core::AppError;
use aurora_db::{
    AgentMessageRecord, AgentSessionPatch, AgentSessionRecord, ProjectHistory, PruneReport,
    RetentionPolicy,
};
use tauri::{command, State};

use crate::state::AppState;

/// A project with all of its sessions and their messages, so opening the agent
/// view takes one round trip.
#[command]
pub async fn agent_session_hydrate(
    state: State<'_, AppState>,
    path: String,
    label: Option<String>,
) -> Result<ProjectHistory, AppError> {
    state
        .with_history(move |history| history.open_project(&path, label.as_deref()))
        .await
}

#[command]
pub async fn agent_session_upsert(
    state: State<'_, AppState>,
    patch: AgentSessionPatch,
) -> Result<AgentSessionRecord, AppError> {
    state
        .with_history(move |history| history.upsert_session(&patch))
        .await
}

#[command]
pub async fn agent_session_rename(
    state: State<'_, AppState>,
    id: String,
    title: String,
) -> Result<(), AppError> {
    state
        .with_history(move |history| history.rename_session(&id, &title))
        .await
}

#[command]
pub async fn agent_session_replace_messages(
    state: State<'_, AppState>,
    session_id: String,
    messages: Vec<AgentMessageRecord>,
) -> Result<(), AppError> {
    state
        .with_history(move |history| history.replace_messages(&session_id, &messages))
        .await
}

#[command]
pub async fn agent_session_delete(state: State<'_, AppState>, id: String) -> Result<(), AppError> {
    state
        .with_history(move |history| history.delete_session(&id))
        .await
}

#[command]
pub async fn agent_session_prune(
    state: State<'_, AppState>,
    policy: RetentionPolicy,
) -> Result<PruneReport, AppError> {
    state
        .with_history(move |history| history.prune_sessions(&policy))
        .await
}
