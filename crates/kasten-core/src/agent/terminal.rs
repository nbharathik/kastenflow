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
use crate::guard::{SESSION_ENV, adopted};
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
/// In the app's own terminal it is the session the app watches there.
pub fn terminal_session(root: &Path, name: &str, now: Instant) -> Result<(Session, bool)> {
    let watched = std::env::var(SESSION_ENV).ok();
    session_in(root, name, watched.as_deref(), now)
}

/// `terminal_session`, where `watched` is what `SESSION_ENV` holds.
fn session_in(
    root: &Path,
    name: &str,
    watched: Option<&str>,
    now: Instant,
) -> Result<(Session, bool)> {
    if let Some(session) = adopted(root, watched) {
        return Ok((session, false));
    }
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
    use crate::guard::GuardSession;

    #[test]
    fn an_agent_keeps_its_session_until_it_rests_and_another_has_its_own() {
        let now = Instant {
            millis: 1_790_000_000_000,
        };
        let root = std::env::temp_dir().join(format!(
            "kasten-core-terminal-{}",
            crate::ulid_at(Instant::now().millis)
        ));
        std::fs::create_dir_all(&root).unwrap();
        let after = |minutes: u64| Instant {
            millis: now.millis + minutes * 60_000,
        };
        let go = |name: &str, at: Instant| session_in(&root, name, None, at).unwrap();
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
    #[test]
    fn an_agent_in_the_apps_terminal_works_in_the_session_the_app_watches() {
        let now = Instant {
            millis: 1_790_000_000_000,
        };
        let root = std::env::temp_dir().join(format!(
            "kasten-core-watched-{}",
            crate::ulid_at(Instant::now().millis)
        ));
        std::fs::create_dir_all(&root).unwrap();
        let mut watched: GuardSession = serde_json::from_value(serde_json::json!({
            "id": "watched-1", "client": "codex", "started": now.millis,
            "ended": null, "before": "", "after": null, "branch": "main", "known": "",
        }))
        .unwrap();
        let go = |named| session_in(&root, "codex", named, now).unwrap();
        crate::guard::sessions::save(&root, std::slice::from_ref(&watched)).unwrap();
        assert_eq!(go(Some("watched-1")), (watched.as_session(), false));
        assert_ne!(go(Some("made-up")).0.id, "watched-1");
        assert_ne!(go(None).0.id, "watched-1");
        // Over is over: later work is a session of its own.
        watched.ended = Some(now.millis);
        crate::guard::sessions::save(&root, &[watched]).unwrap();
        assert_ne!(go(Some("watched-1")).0.id, "watched-1");
        let _ = std::fs::remove_dir_all(&root);
    }
}
