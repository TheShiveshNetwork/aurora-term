use std::fs;
use std::path::Path;

use aurora_core::AppError;
use rusqlite::Connection;

pub struct HistoryDb {
    pub(crate) connection: Connection,
}

impl HistoryDb {
    /// Open `history.db` in `directory`, creating both if needed.
    pub fn open(directory: &Path) -> Result<Self, AppError> {
        fs::create_dir_all(directory)?;
        let connection = Connection::open(directory.join("history.db")).map_err(db_error)?;
        // Only takes effect before the first table is created.
        connection
            .pragma_update(None, "auto_vacuum", "INCREMENTAL")
            .map_err(db_error)?;
        connection
            .pragma_update(None, "journal_mode", "WAL")
            .map_err(db_error)?;
        Self::with_schema(connection)
    }

    pub fn open_in_memory() -> Result<Self, AppError> {
        Self::with_schema(Connection::open_in_memory().map_err(db_error)?)
    }

    fn with_schema(connection: Connection) -> Result<Self, AppError> {
        connection
            .pragma_update(None, "foreign_keys", true)
            .map_err(db_error)?;
        connection
            .execute_batch(crate::agent_sessions::SCHEMA)
            .map_err(db_error)?;
        Ok(Self { connection })
    }
}

pub(crate) fn db_error(e: rusqlite::Error) -> AppError {
    AppError::Db(e.to_string())
}
