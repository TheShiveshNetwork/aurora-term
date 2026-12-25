//! Durable per-project agent chat history in `history.db`.

mod agent_sessions;
mod db;
mod records;
mod retention;

pub use agent_sessions::project_id_for;
pub use db::HistoryDb;
pub use records::{
    AgentMessageRecord, AgentProjectRecord, AgentSessionPatch, AgentSessionRecord,
    AgentSessionRestored, ProjectHistory, TitleSource,
};
pub use retention::{PruneReport, RetentionPolicy};
