//! Queries over projects, sessions and messages.
//!
//! These rows are the single source of truth for the session list. The
//! sidecar's threads are a derived cache of LLM context (see
//! `packages/aurora-agent/src/agents/durable-storage.ts`): losing them
//! costs recall continuity but never history.

use aurora_core::AppError;
use rusqlite::{params, Connection, OptionalExtension, Row};

use crate::db::{db_error, HistoryDb};
use crate::records::{
    AgentMessageRecord, AgentProjectRecord, AgentSessionPatch, AgentSessionRecord,
    AgentSessionRestored, ProjectHistory, TitleSource,
};

pub(crate) const SCHEMA: &str = r#"
CREATE TABLE IF NOT EXISTS agent_projects (
    id           TEXT PRIMARY KEY,
    path         TEXT NOT NULL,
    label        TEXT,
    last_opened  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_sessions (
    id            TEXT PRIMARY KEY,
    project_id    TEXT NOT NULL REFERENCES agent_projects(id) ON DELETE CASCADE,
    title         TEXT,
    title_source  TEXT NOT NULL DEFAULT 'auto',
    summary       TEXT,
    goal          TEXT,
    first_prompt  TEXT,
    agent_type    TEXT NOT NULL DEFAULT 'developer',
    agent_mode    TEXT NOT NULL DEFAULT 'build',
    model         TEXT,
    status        TEXT NOT NULL DEFAULT 'idle',
    message_count INTEGER NOT NULL DEFAULT 0,
    pinned        INTEGER NOT NULL DEFAULT 0,
    archived      INTEGER NOT NULL DEFAULT 0,
    state         TEXT NOT NULL DEFAULT '{}',
    created_at    INTEGER NOT NULL,
    updated_at    INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agent_sessions_list
    ON agent_sessions(project_id, archived, pinned DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS agent_messages (
    id          TEXT PRIMARY KEY,
    session_id  TEXT NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
    seq         INTEGER NOT NULL,
    role        TEXT NOT NULL,
    content     TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_messages_seq
    ON agent_messages(session_id, seq);
"#;

const SESSION_COLUMNS: &str = "id, project_id, title, title_source, summary, goal, first_prompt, \
     agent_type, agent_mode, model, status, message_count, pinned, archived, state, created_at, \
     updated_at";

/// The most sessions returned when a project is opened.
const MAX_RESTORED_SESSIONS: i64 = 200;

pub(crate) fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

/// Stable id for a project path. Lowercased and separator-normalized, so the
/// same folder reached through different spellings maps to one history.
pub fn project_id_for(path: &str) -> String {
    let normalized = path.trim().replace('\\', "/").to_lowercase();
    let without_trailing = normalized.trim_end_matches('/');
    let canonical = if without_trailing.is_empty() && !normalized.is_empty() {
        "/"
    } else {
        without_trailing
    };

    // FNV-1a. Stored ids depend on it, so it must never change.
    let hash = canonical
        .bytes()
        .fold(0xcbf2_9ce4_8422_2325_u64, |hash, byte| {
            (hash ^ u64::from(byte)).wrapping_mul(0x0000_0100_0000_01b3)
        });
    format!("p{hash:016x}")
}

impl HistoryDb {
    /// Record that a project was opened and return its unarchived sessions,
    /// pinned and most recent first, with their transcripts.
    pub fn open_project(
        &self,
        path: &str,
        label: Option<&str>,
    ) -> Result<ProjectHistory, AppError> {
        let project = self
            .connection
            .query_row(
                "INSERT INTO agent_projects (id, path, label, last_opened)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(id) DO UPDATE SET
                    path = excluded.path,
                    label = COALESCE(excluded.label, label),
                    last_opened = excluded.last_opened
                 RETURNING id, path, label, last_opened",
                params![project_id_for(path), path, label, now_ms()],
                |row| {
                    Ok(AgentProjectRecord {
                        id: row.get(0)?,
                        path: row.get(1)?,
                        label: row.get(2)?,
                        last_opened: row.get(3)?,
                    })
                },
            )
            .map_err(db_error)?;

        let sessions = self
            .list_sessions(&project.id)?
            .into_iter()
            .map(|session| {
                let messages = self.list_messages(&session.id)?;
                Ok(AgentSessionRestored { session, messages })
            })
            .collect::<Result<_, AppError>>()?;
        Ok(ProjectHistory { project, sessions })
    }

    /// Insert a session or merge `patch` into it. A title is only replaced by a
    /// source at least as authoritative as the stored one, so a late model
    /// response cannot undo a rename.
    pub fn upsert_session(
        &self,
        patch: &AgentSessionPatch,
    ) -> Result<AgentSessionRecord, AppError> {
        let now = now_ms();
        let transaction = self.connection.unchecked_transaction().map_err(db_error)?;
        transaction
            .execute(
                "INSERT OR IGNORE INTO agent_projects (id, path, last_opened) VALUES (?1, '', ?2)",
                params![patch.project_id, now],
            )
            .map_err(db_error)?;
        transaction
            .execute(
                "INSERT OR IGNORE INTO agent_sessions (id, project_id, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?3)",
                params![patch.id, patch.project_id, now],
            )
            .map_err(db_error)?;

        let stored_source: String = transaction
            .query_row(
                "SELECT title_source FROM agent_sessions WHERE id = ?1",
                [&patch.id],
                |row| row.get(0),
            )
            .map_err(db_error)?;
        let stored_source = TitleSource::parse(&stored_source);
        let new_source = patch.title_source.unwrap_or(TitleSource::Placeholder);
        let (title, title_source) = match &patch.title {
            Some(title) if new_source >= stored_source => (Some(title), new_source),
            _ => (None, stored_source),
        };

        transaction
            .execute(
                "UPDATE agent_sessions SET
                    project_id   = ?2,
                    title        = COALESCE(?3, title),
                    title_source = ?4,
                    summary      = COALESCE(?5, summary),
                    goal         = COALESCE(?6, goal),
                    first_prompt = COALESCE(?7, first_prompt),
                    agent_type   = COALESCE(?8, agent_type),
                    agent_mode   = COALESCE(?9, agent_mode),
                    model        = COALESCE(?10, model),
                    status       = COALESCE(?11, status),
                    state        = COALESCE(?12, state),
                    updated_at   = ?13
                 WHERE id = ?1",
                params![
                    patch.id,
                    patch.project_id,
                    title,
                    title_source.as_str(),
                    patch.summary,
                    patch.goal,
                    patch.first_prompt,
                    patch.agent_type,
                    patch.agent_mode,
                    patch.model,
                    patch.status,
                    patch.state,
                    now,
                ],
            )
            .map_err(db_error)?;

        let record = find_session(&transaction, &patch.id)?
            .ok_or_else(|| AppError::Db("the session vanished during its update".into()))?;
        transaction.commit().map_err(db_error)?;
        Ok(record)
    }

    pub fn rename_session(&self, id: &str, title: &str) -> Result<(), AppError> {
        self.connection
            .execute(
                "UPDATE agent_sessions SET title = ?2, title_source = 'manual', updated_at = ?3
                 WHERE id = ?1",
                params![id, title, now_ms()],
            )
            .map(drop)
            .map_err(db_error)
    }

    /// Replace the whole transcript. The frontend owns message identity and
    /// order, so replaying the same history changes nothing.
    pub fn replace_messages(
        &self,
        session_id: &str,
        messages: &[AgentMessageRecord],
    ) -> Result<(), AppError> {
        let transaction = self.connection.unchecked_transaction().map_err(db_error)?;
        transaction
            .execute(
                "DELETE FROM agent_messages WHERE session_id = ?1",
                [session_id],
            )
            .map_err(db_error)?;
        {
            let mut insert = transaction
                .prepare_cached(
                    "INSERT OR REPLACE INTO agent_messages
                        (id, session_id, seq, role, content, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                )
                .map_err(db_error)?;
            for message in messages {
                insert
                    .execute(params![
                        message.id,
                        session_id,
                        message.seq,
                        message.role,
                        message.content,
                        message.created_at
                    ])
                    .map_err(db_error)?;
            }
        }
        transaction
            .execute(
                "UPDATE agent_sessions SET message_count = ?2, updated_at = ?3 WHERE id = ?1",
                params![session_id, messages.len() as i64, now_ms()],
            )
            .map_err(db_error)?;
        transaction.commit().map_err(db_error)
    }

    /// Delete a session. Its messages go with it through the foreign key.
    pub fn delete_session(&self, id: &str) -> Result<(), AppError> {
        self.connection
            .execute("DELETE FROM agent_sessions WHERE id = ?1", [id])
            .map(drop)
            .map_err(db_error)
    }

    fn list_sessions(&self, project_id: &str) -> Result<Vec<AgentSessionRecord>, AppError> {
        let mut statement = self
            .connection
            .prepare_cached(&format!(
                "SELECT {SESSION_COLUMNS} FROM agent_sessions
                 WHERE project_id = ?1 AND archived = 0
                 ORDER BY pinned DESC, updated_at DESC
                 LIMIT ?2"
            ))
            .map_err(db_error)?;
        let sessions = statement
            .query_map(params![project_id, MAX_RESTORED_SESSIONS], read_session)
            .and_then(Iterator::collect)
            .map_err(db_error)?;
        Ok(sessions)
    }

    fn list_messages(&self, session_id: &str) -> Result<Vec<AgentMessageRecord>, AppError> {
        let mut statement = self
            .connection
            .prepare_cached(
                "SELECT id, session_id, seq, role, content, created_at
                 FROM agent_messages WHERE session_id = ?1 ORDER BY seq",
            )
            .map_err(db_error)?;
        let messages = statement
            .query_map([session_id], |row| {
                Ok(AgentMessageRecord {
                    id: row.get(0)?,
                    session_id: row.get(1)?,
                    seq: row.get(2)?,
                    role: row.get(3)?,
                    content: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })
            .and_then(Iterator::collect)
            .map_err(db_error)?;
        Ok(messages)
    }
}

fn find_session(connection: &Connection, id: &str) -> Result<Option<AgentSessionRecord>, AppError> {
    connection
        .query_row(
            &format!("SELECT {SESSION_COLUMNS} FROM agent_sessions WHERE id = ?1"),
            [id],
            read_session,
        )
        .optional()
        .map_err(db_error)
}

fn read_session(row: &Row<'_>) -> rusqlite::Result<AgentSessionRecord> {
    Ok(AgentSessionRecord {
        id: row.get(0)?,
        project_id: row.get(1)?,
        title: row.get(2)?,
        title_source: row.get(3)?,
        summary: row.get(4)?,
        goal: row.get(5)?,
        first_prompt: row.get(6)?,
        agent_type: row.get(7)?,
        agent_mode: row.get(8)?,
        model: row.get(9)?,
        status: row.get(10)?,
        message_count: row.get(11)?,
        pinned: row.get(12)?,
        archived: row.get(13)?,
        state: row.get(14)?,
        created_at: row.get(15)?,
        updated_at: row.get(16)?,
    })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    const PROJECT: &str = "/repo";

    pub(crate) fn patch(id: &str) -> AgentSessionPatch {
        AgentSessionPatch {
            id: id.to_string(),
            project_id: project_id_for(PROJECT),
            ..Default::default()
        }
    }

    fn titled(id: &str, title: &str, source: TitleSource) -> AgentSessionPatch {
        AgentSessionPatch {
            title: Some(title.to_string()),
            title_source: Some(source),
            ..patch(id)
        }
    }

    pub(crate) fn message(session_id: &str, seq: i64, content: &str) -> AgentMessageRecord {
        AgentMessageRecord {
            id: format!("{session_id}-m{seq}"),
            session_id: session_id.to_string(),
            seq,
            role: "user".to_string(),
            content: content.to_string(),
            created_at: seq,
        }
    }

    pub(crate) fn restored(db: &HistoryDb) -> Vec<AgentSessionRestored> {
        db.open_project(PROJECT, None).unwrap().sessions
    }

    #[test]
    fn project_ids_are_stable_across_spellings_and_versions() {
        let id = project_id_for("D:/Code/App");
        assert_eq!(id, project_id_for("d:\\code\\app\\"));
        assert_ne!(id, project_id_for("D:/Code/Other"));
        assert_eq!(project_id_for("a"), "paf63dc4c8601ec8c");
        assert_eq!(project_id_for("/"), project_id_for("//"));
    }

    #[test]
    fn sparse_updates_keep_the_stored_fields() {
        let db = HistoryDb::open_in_memory().unwrap();
        db.upsert_session(&titled("s1", "Fix login", TitleSource::Manual))
            .unwrap();
        let updated = db
            .upsert_session(&AgentSessionPatch {
                status: Some("executing".to_string()),
                summary: Some("short".to_string()),
                ..patch("s1")
            })
            .unwrap();

        assert_eq!(updated.title.as_deref(), Some("Fix login"));
        assert_eq!(updated.title_source, "manual");
        assert_eq!(updated.status, "executing");
        assert_eq!(updated.summary.as_deref(), Some("short"));
        assert_eq!(updated.agent_type, "developer");
    }

    #[test]
    fn titles_only_yield_to_more_authoritative_sources() {
        let db = HistoryDb::open_in_memory().unwrap();
        let steps = [
            ("session_1", TitleSource::Placeholder, "session_1"),
            ("Model guess", TitleSource::Model, "Model guess"),
            ("session_2", TitleSource::Placeholder, "Model guess"),
            ("Renamed", TitleSource::Manual, "Renamed"),
            ("Late guess", TitleSource::Model, "Renamed"),
            ("Renamed again", TitleSource::Manual, "Renamed again"),
        ];
        for (title, source, expected) in steps {
            let record = db.upsert_session(&titled("s1", title, source)).unwrap();
            assert_eq!(record.title.as_deref(), Some(expected));
        }
    }

    #[test]
    fn replacing_messages_is_idempotent() {
        let db = HistoryDb::open_in_memory().unwrap();
        db.upsert_session(&patch("s1")).unwrap();
        let history = [message("s1", 0, "hi"), message("s1", 1, "hello")];
        db.replace_messages("s1", &history).unwrap();
        db.replace_messages("s1", &history).unwrap();

        let sessions = restored(&db);
        assert_eq!(sessions[0].session.message_count, 2);
        let contents: Vec<_> = sessions[0]
            .messages
            .iter()
            .map(|message| message.content.as_str())
            .collect();
        assert_eq!(contents, ["hi", "hello"]);
    }

    #[test]
    fn projects_open_with_their_own_sessions_pinned_first() {
        let db = HistoryDb::open_in_memory().unwrap();
        for id in ["pinned", "recent", "archived"] {
            db.upsert_session(&patch(id)).unwrap();
        }
        db.upsert_session(&AgentSessionPatch {
            project_id: project_id_for("/other"),
            ..patch("elsewhere")
        })
        .unwrap();
        db.connection
            .execute_batch(
                "UPDATE agent_sessions SET pinned = 1 WHERE id = 'pinned';
                 UPDATE agent_sessions SET archived = 1 WHERE id = 'archived';",
            )
            .unwrap();

        let ids: Vec<_> = restored(&db)
            .into_iter()
            .map(|restored| restored.session.id)
            .collect();
        assert_eq!(ids, ["pinned", "recent"]);
    }

    #[test]
    fn deleting_a_session_deletes_its_messages() {
        let db = HistoryDb::open_in_memory().unwrap();
        db.upsert_session(&patch("s1")).unwrap();
        db.replace_messages("s1", &[message("s1", 0, "hi")])
            .unwrap();

        db.delete_session("s1").unwrap();
        assert!(restored(&db).is_empty());
        assert!(db.list_messages("s1").unwrap().is_empty());
    }
}
