//! Wire and storage types. `packages/types/src/agentSession.ts` mirrors them by
//! hand, so field names must change on both sides together.

use serde::{Deserialize, Serialize};

/// A session row as stored. `state` carries the frontend's non-message UI state
/// (chain nodes, file changes, queue), so reopening a chat restores the run
/// timeline and not just the transcript.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSessionRecord {
    pub id: String,
    pub project_id: String,
    pub title: Option<String>,
    pub title_source: String,
    pub summary: Option<String>,
    pub goal: Option<String>,
    pub first_prompt: Option<String>,
    pub agent_type: String,
    pub agent_mode: String,
    pub model: Option<String>,
    pub status: String,
    pub message_count: i64,
    pub pinned: bool,
    pub archived: bool,
    pub state: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentMessageRecord {
    pub id: String,
    pub session_id: String,
    pub seq: i64,
    pub role: String,
    pub content: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentProjectRecord {
    pub id: String,
    pub path: String,
    pub label: Option<String>,
    pub last_opened: i64,
}

/// A session together with its transcript.
#[derive(Debug, Clone, Serialize)]
pub struct AgentSessionRestored {
    #[serde(flatten)]
    pub session: AgentSessionRecord,
    pub messages: Vec<AgentMessageRecord>,
}

/// Everything the Agent view needs to open a project.
#[derive(Debug, Clone, Serialize)]
pub struct ProjectHistory {
    pub project: AgentProjectRecord,
    pub sessions: Vec<AgentSessionRestored>,
}

/// Who chose a title, in ascending order of authority. A less authoritative
/// source never replaces the title of a more authoritative one. A placeholder is
/// the random `session_1234` shown until the agent names the session.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TitleSource {
    None,
    Placeholder,
    Model,
    Manual,
}

impl TitleSource {
    pub(crate) fn parse(raw: &str) -> Self {
        match raw {
            "manual" => Self::Manual,
            "model" => Self::Model,
            "placeholder" => Self::Placeholder,
            _ => Self::None,
        }
    }

    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::None => "none",
            Self::Placeholder => "placeholder",
            Self::Model => "model",
            Self::Manual => "manual",
        }
    }
}

/// A partial session update. Fields left out keep their stored value.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSessionPatch {
    pub id: String,
    pub project_id: String,
    pub title: Option<String>,
    /// Ignored without a `title`. Defaults to a placeholder.
    pub title_source: Option<TitleSource>,
    pub summary: Option<String>,
    pub goal: Option<String>,
    pub first_prompt: Option<String>,
    pub agent_type: Option<String>,
    pub agent_mode: Option<String>,
    pub model: Option<String>,
    pub status: Option<String>,
    pub state: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_serialize_with_the_frontend_field_names() {
        let record = AgentSessionRestored {
            session: AgentSessionRecord {
                id: "s1".into(),
                project_id: "p1".into(),
                title: None,
                title_source: "model".into(),
                summary: None,
                goal: None,
                first_prompt: None,
                agent_type: "developer".into(),
                agent_mode: "build".into(),
                model: None,
                status: "completed".into(),
                message_count: 1,
                pinned: true,
                archived: false,
                state: "{}".into(),
                created_at: 1,
                updated_at: 2,
            },
            messages: vec![AgentMessageRecord {
                id: "m1".into(),
                session_id: "s1".into(),
                seq: 0,
                role: "user".into(),
                content: "hi".into(),
                created_at: 1,
            }],
        };

        let expected = serde_json::json!({
            "id": "s1",
            "projectId": "p1",
            "title": null,
            "titleSource": "model",
            "summary": null,
            "goal": null,
            "firstPrompt": null,
            "agentType": "developer",
            "agentMode": "build",
            "model": null,
            "status": "completed",
            "messageCount": 1,
            "pinned": true,
            "archived": false,
            "state": "{}",
            "createdAt": 1,
            "updatedAt": 2,
            "messages": [{
                "id": "m1",
                "sessionId": "s1",
                "seq": 0,
                "role": "user",
                "content": "hi",
                "createdAt": 1,
            }],
        });
        assert_eq!(serde_json::to_value(record).unwrap(), expected);
    }

    #[test]
    fn sparse_patches_deserialize() {
        let patch: AgentSessionPatch = serde_json::from_value(serde_json::json!({
            "id": "s1",
            "projectId": "p1",
            "title": "Fix login",
            "titleSource": "model",
        }))
        .unwrap();
        assert_eq!(patch.title_source, Some(TitleSource::Model));
        assert!(patch.status.is_none());
    }
}
