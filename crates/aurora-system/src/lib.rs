//! Facts about the user's machine: memory, installed commands and shell history.

mod commands;
mod history;
mod memory;

pub use commands::available_commands;
pub use history::shell_history;
pub use memory::{memory_usage, MemoryUsage};
