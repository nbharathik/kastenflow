//! The MCP server build an agent last connected to, kept in the cache (never in a note) so the app can tell when an
//! agent runs an older server than the one the app ships. A coding agent starts its server once and keeps it, so after
//! an update it can go on offering the old tool list until its setup line is run again.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::atomic::write_atomic;
use crate::error::Result;

const SEEN: &str = ".kasten/cache/mcp-seen.json";

/// What a server told when a client connected.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct McpSeen {
    pub version: String,
    /// How many tools the build ships (not how many the vault lists now).
    pub tools: usize,
    /// A hash of the names of those tools: two builds with the same tools have the same one.
    pub router_hash: String,
    /// The client's own name for itself, as the session cleans it.
    #[serde(default)]
    pub client: String,
    /// Milliseconds since the Unix epoch.
    pub seen_at: u64,
}

/// The build seen last, if one was and the file can be read.
pub fn load_mcp_seen(root: &Path) -> Option<McpSeen> {
    let text = std::fs::read_to_string(root.join(SEEN)).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn save_mcp_seen(root: &Path, seen: &McpSeen) -> Result<()> {
    let path = root.join(SEEN);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let text = serde_json::to_string_pretty(seen).unwrap_or_else(|_| "{}".to_owned());
    write_atomic(&path, text.as_bytes())?;
    Ok(())
}

/// The one quiet sentence to show when the build seen is not the build the app ships (`tools` and `router_hash`), and
/// nothing when it is.
pub fn mcp_stale_warning(seen: &McpSeen, tools: usize, router_hash: &str) -> Option<String> {
    if seen.tools == tools && seen.router_hash == router_hash {
        return None;
    }
    let who = if seen.client.to_lowercase().contains("claude") {
        "Claude Code"
    } else {
        "An agent"
    };
    Some(format!(
        "{who} is using an older KastenFlow server ({} tools). Copy the setup line.",
        seen.tools
    ))
}
