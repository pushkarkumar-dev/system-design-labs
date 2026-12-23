//! # Write-Ahead Log (WAL)
//!
//! Four versions, each in its own module, each runs:
//!
//! - `v0` — in memory only. A restart forgets everything.
//! - `v1` — a file, one fsync for every record, recovery after a crash.
//! - `v2` — group commit: one fsync covers all the records that wait.
//! - `v3` — segments and a checkpoint: old files can go, a restart reads less.
//!
//! v1, v2 and v3 write the same bytes for a record. `group` lets many threads
//! share the fsyncs of v2 or v3; the HTTP server (main.rs) uses it.

use std::fs::File;
use std::io;
use std::path::Path;

pub mod group;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

/// fsync the folder a file is in. The bytes of a new file can be on the disk
/// while its name is not, and then a power cut takes the whole file.
pub(crate) fn sync_parent(path: &Path) -> io::Result<()> {
    match path.parent() {
        Some(dir) if !dir.as_os_str().is_empty() => sync_dir(dir),
        _ => sync_dir(Path::new(".")),
    }
}

pub(crate) fn sync_dir(dir: &Path) -> io::Result<()> {
    // Windows cannot open a folder as a file, and does not need this step.
    if cfg!(unix) {
        File::open(dir)?.sync_all()?;
    }
    Ok(())
}

pub(crate) fn failed_before() -> io::Error {
    io::Error::other("an earlier write failed: open the log again, that reads what is really there")
}

/// Shared record type used by all stages.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct LogRecord {
    pub offset: u64,
    /// Base64-encoded payload (JSON-safe for the HTTP API).
    pub data: String,
}

impl LogRecord {
    pub fn new(offset: u64, raw: &[u8]) -> Self {
        use base64::{engine::general_purpose::STANDARD, Engine};
        Self { offset, data: STANDARD.encode(raw) }
    }

    pub fn decode_data(&self) -> Vec<u8> {
        use base64::{engine::general_purpose::STANDARD, Engine};
        STANDARD.decode(&self.data).unwrap_or_default()
    }
}
