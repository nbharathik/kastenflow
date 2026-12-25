//! The session of an agent that works through the command line. Each command
//! is a program of its own, so the session's id is kept in the cache (never in
//! a note) under the agent's name: while the agent keeps working it is one
//! session, and one undo takes back all of it.

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::Session;
use crate::atomic::write_atomic;
use crate::error::Result;
use crate::time::Instant;

const KEPT: &str = ".kasten/cache/terminal-sessions.json";

/// A session is over when the agent did nothing for this long, as for one connected over HTTP.
const IDLE_MS: u64 = 30 * 60 * 1000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Kept {
    id: String,
    started: u64,
    last: u64,
}

fn load(root: &Path) -> BTreeMap<String, Kept> {
    std::fs::read_to_string(root.join(KEPT))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// The session `name` is working in, or a new one; the second value says whether it is new.
pub fn terminal_session(root: &Path, name: &str, now: Instant) -> Result<(Session, bool)> {
    let fresh = Session::named(name, now);
    let mut all = load(root);
    all.retain(|_, kept| now.millis.saturating_sub(kept.last) <= IDLE_MS);
    let session = match all.get(&fresh.client) {
        Some(kept) => Session {
            id: kept.id.clone(),
            started: kept.started,
            client: fresh.client.clone(),
        },
        None => fresh.clone(),
    };
    all.insert(
        session.client.clone(),
        Kept {
            id: session.id.clone(),
            started: session.started,
            last: now.millis,
        },
    );
    let path = root.join(KEPT);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    write_atomic(
        &path,
        serde_json::to_string(&all).unwrap_or_default().as_bytes(),
    )?;
    let new = session.id == fresh.id;
    Ok((session, new))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_agent_keeps_its_session_until_it_rests_and_another_has_its_own() {
        let now = Instant {
            millis: 1_790_000_000_000,
        };
        let root = std::env::temp_dir().join(format!(
            "kasten-core-terminal-{}",
            crate::ulid_at(Instant::now().millis)
        ));
        let after = |minutes: u64| Instant {
            millis: now.millis + minutes * 60_000,
        };
        let go = |name: &str, at: Instant| terminal_session(&root, name, at).unwrap();
        let (first, new) = go("codex", now);
        assert!(new);
        assert_eq!(go("codex", after(20)), (first.clone(), false));
        assert_eq!(
            go("codex", after(45)),
            (first.clone(), false),
            "it worked on"
        );
        assert_ne!(go("claude-code", after(46)).0.id, first.id);
        let (later, new) = go("codex", after(80));
        assert!(new && later.id != first.id);
        let _ = std::fs::remove_dir_all(&root);
    }
}
