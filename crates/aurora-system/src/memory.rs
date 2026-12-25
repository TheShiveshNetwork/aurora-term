use serde::Serialize;
use sysinfo::System;

const MEGABYTE: u64 = 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
pub struct MemoryUsage {
    pub ram_used_mb: u64,
    pub ram_total_mb: u64,
}

pub fn memory_usage() -> MemoryUsage {
    let mut system = System::new();
    system.refresh_memory();
    let total = system.total_memory();
    MemoryUsage {
        ram_used_mb: total.saturating_sub(system.available_memory()) / MEGABYTE,
        ram_total_mb: total / MEGABYTE,
    }
}
