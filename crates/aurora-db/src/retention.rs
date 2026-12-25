use std::collections::HashSet;

use aurora_core::AppError;
use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::agent_sessions::now_ms;
use crate::db::{db_error, HistoryDb};

/// Limits on stored history. Pinned and archived sessions are never touched.
#[derive(Debug, Clone, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct RetentionPolicy {
    /// Oldest sessions are dropped while the database is larger than this.
    pub max_total_bytes: i64,
    /// Transcripts larger than this lose their oldest message bodies.
    pub max_session_bytes: i64,
    /// Sessions used more recently than this are never dropped.
    pub min_age_ms: i64,
    /// How many of the newest messages keep their body when trimming.
    pub keep_message_bodies: i64,
    /// Sessions to leave alone, such as the one on screen.
    pub protect: HashSet<String>,
}

impl Default for RetentionPolicy {
    fn default() -> Self {
        Self {
            max_total_bytes: 250 * 1024 * 1024,
            max_session_bytes: 24 * 1024 * 1024,
            min_age_ms: 7 * 24 * 60 * 60 * 1000,
            keep_message_bodies: 400,
            protect: HashSet::new(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PruneReport {
    pub dropped_sessions: Vec<String>,
    pub trimmed_sessions: Vec<String>,
    pub bytes_before: i64,
    pub bytes_after: i64,
}

struct Candidate {
    id: String,
    updated_at: i64,
    transcript_bytes: i64,
}

impl HistoryDb {
    /// Trim oversized transcripts, then drop the oldest sessions until the
    /// database fits the budget.
    pub fn prune_sessions(&self, policy: &RetentionPolicy) -> Result<PruneReport, AppError> {
        let mut report = PruneReport {
            bytes_before: self.used_bytes()?,
            ..Default::default()
        };
        let (oversized, others): (Vec<_>, Vec<_>) = self
            .prunable_sessions()?
            .into_iter()
            .filter(|candidate| !policy.protect.contains(&candidate.id))
            .partition(|candidate| candidate.transcript_bytes > policy.max_session_bytes);

        for candidate in oversized {
            self.trim_messages(&candidate.id, policy.keep_message_bodies)?;
            report.trimmed_sessions.push(candidate.id);
        }

        let newest_droppable = now_ms().saturating_sub(policy.min_age_ms);
        for candidate in others {
            if candidate.updated_at > newest_droppable
                || self.used_bytes()? <= policy.max_total_bytes
            {
                break;
            }
            self.delete_session(&candidate.id)?;
            report.dropped_sessions.push(candidate.id);
        }

        // Returns the freed pages to the file system.
        self.connection
            .execute_batch("PRAGMA incremental_vacuum; PRAGMA optimize;")
            .map_err(db_error)?;
        report.bytes_after = self.used_bytes()?;
        Ok(report)
    }

    /// Bytes in pages that hold data. Free pages are excluded, so the value
    /// drops as soon as rows are deleted.
    fn used_bytes(&self) -> Result<i64, AppError> {
        self.connection
            .query_row(
                "SELECT (page_count - freelist_count) * page_size
                 FROM pragma_page_count, pragma_freelist_count, pragma_page_size",
                [],
                |row| row.get(0),
            )
            .map_err(db_error)
    }

    /// Sessions that may be pruned, oldest first.
    fn prunable_sessions(&self) -> Result<Vec<Candidate>, AppError> {
        let mut statement = self
            .connection
            .prepare(
                "SELECT id, updated_at,
                        (SELECT COALESCE(SUM(LENGTH(CAST(content AS BLOB))), 0)
                         FROM agent_messages WHERE session_id = agent_sessions.id)
                 FROM agent_sessions
                 WHERE pinned = 0 AND archived = 0
                 ORDER BY updated_at",
            )
            .map_err(db_error)?;
        let candidates = statement
            .query_map([], |row| {
                Ok(Candidate {
                    id: row.get(0)?,
                    updated_at: row.get(1)?,
                    transcript_bytes: row.get(2)?,
                })
            })
            .and_then(Iterator::collect)
            .map_err(db_error)?;
        Ok(candidates)
    }

    /// Replace all but the newest `keep` message bodies with a stub. Role, order
    /// and time survive, so the session still renders as a conversation.
    fn trim_messages(&self, session_id: &str, keep: i64) -> Result<(), AppError> {
        self.connection
            .execute(
                "UPDATE agent_messages SET content = json_object('trimmed', 1)
                 WHERE id IN (
                     SELECT id FROM agent_messages
                     WHERE session_id = ?1
                     ORDER BY seq DESC
                     LIMIT -1 OFFSET ?2
                 )",
                params![session_id, keep.max(0)],
            )
            .map(drop)
            .map_err(db_error)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_sessions::tests::{message, patch, restored};

    const DAY_MS: i64 = 24 * 60 * 60 * 1000;

    fn add_session(db: &HistoryDb, id: &str, age_days: i64, bytes: usize) {
        db.upsert_session(&patch(id)).unwrap();
        db.replace_messages(id, &[message(id, 0, &"x".repeat(bytes))])
            .unwrap();
        db.connection
            .execute(
                "UPDATE agent_sessions SET updated_at = ?2 WHERE id = ?1",
                params![id, now_ms() - age_days * DAY_MS],
            )
            .unwrap();
    }

    #[test]
    fn oldest_sessions_go_first_and_only_until_the_budget_fits() {
        let db = HistoryDb::open_in_memory().unwrap();
        for (id, age_days) in [("oldest", 40), ("older", 30), ("old", 20), ("new", 1)] {
            add_session(&db, id, age_days, 200_000);
        }
        let policy = RetentionPolicy {
            max_total_bytes: 700_000,
            ..Default::default()
        };
        assert_eq!(
            db.prune_sessions(&policy).unwrap().dropped_sessions,
            ["oldest"]
        );
    }

    #[test]
    fn protected_pinned_and_recent_sessions_survive_any_budget() {
        let db = HistoryDb::open_in_memory().unwrap();
        for (id, age_days) in [
            ("protected", 40),
            ("pinned", 40),
            ("dropped", 40),
            ("recent", 1),
        ] {
            add_session(&db, id, age_days, 10);
        }
        db.connection
            .execute(
                "UPDATE agent_sessions SET pinned = 1 WHERE id = 'pinned'",
                [],
            )
            .unwrap();
        let policy = RetentionPolicy {
            max_total_bytes: 1,
            protect: HashSet::from(["protected".to_string()]),
            ..Default::default()
        };

        let report = db.prune_sessions(&policy).unwrap();
        assert_eq!(report.dropped_sessions, ["dropped"]);
        assert_eq!(restored(&db).len(), 3);
    }

    #[test]
    fn oversized_sessions_lose_only_their_oldest_bodies() {
        let db = HistoryDb::open_in_memory().unwrap();
        db.upsert_session(&patch("big")).unwrap();
        let history: Vec<_> = (0..40)
            .map(|seq| message("big", seq, &"x".repeat(500)))
            .collect();
        db.replace_messages("big", &history).unwrap();
        let policy = RetentionPolicy {
            max_session_bytes: 1024,
            keep_message_bodies: 5,
            ..Default::default()
        };

        let report = db.prune_sessions(&policy).unwrap();
        assert_eq!(report.trimmed_sessions, ["big"]);
        let messages = &restored(&db)[0].messages;
        assert_eq!(messages.len(), 40);
        assert!(messages[34].content.contains("trimmed"));
        assert_eq!(messages[35].content.len(), 500);
    }

    #[test]
    fn prune_wire_format_matches_the_frontend() {
        let policy: RetentionPolicy =
            serde_json::from_value(serde_json::json!({ "minAgeMs": 5, "protect": ["s1"] }))
                .unwrap();
        assert_eq!(policy.min_age_ms, 5);
        assert!(policy.protect.contains("s1"));
        assert_eq!(policy.keep_message_bodies, 400);
        assert_eq!(
            serde_json::to_value(PruneReport::default()).unwrap(),
            serde_json::json!({
                "droppedSessions": [],
                "trimmedSessions": [],
                "bytesBefore": 0,
                "bytesAfter": 0,
            })
        );
    }
}
