//! What each agent from outside did lately, for the limits, kept in the
//! vault's cache by the name the agent gives itself. A session's own count
//! ends with the session, and a command-line agent connects anew every time
//! it is started: on that count alone each start would be a fresh allowance.
//! The app and every `kasten-mcp` share the file. What counts against whom is
//! in engine/agent_counts.rs.

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

use super::Tally;
use crate::atomic::write_atomic;
use crate::error::Result;

const COUNTS: &str = ".kasten/cache/agent-counts.json";

/// The app's own agents: its chat, the brainstorm, and each smart page and
/// Studio. A person starts their sessions in the app, so each session counts
/// by itself.
const OWN_NAMES: [&str; 2] = ["kasten-chat", "kasten-brainstorm"];
const OWN_KINDS: [&str; 2] = ["smart:", "studio:"];

/// The letters and digits of a name, in lower case: `Claude Code` and
/// `claude-code` are one agent, with one allowance.
fn key_of(client: &str) -> String {
    let key: String = client
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect();
    if key.is_empty() {
        "agent".to_owned()
    } else {
        key
    }
}

/// Whether two names are the same agent's.
pub fn same_agent(one: &str, other: &str) -> bool {
    key_of(one) == key_of(other)
}

/// Whether `client` is the name of one of the app's own agents. Nobody else
/// has such a name: `Session::named` gives an agent from outside another.
pub fn is_own_name(client: &str) -> bool {
    let name = client.trim().to_lowercase();
    OWN_KINDS.iter().any(|kind| name.starts_with(kind))
        || OWN_NAMES.iter().any(|own| same_agent(own, client))
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Counts {
    agents: BTreeMap<String, Tally>,
}

impl Counts {
    /// The counts kept in the vault at `root`, without what counts for
    /// nothing any more at `now`. A file that is missing or cannot be read
    /// counts nothing, as for any cache.
    pub fn load(root: &Path, now: u64) -> Counts {
        let mut counts: Counts = std::fs::read_to_string(root.join(COUNTS))
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        counts.agents.retain(|_, tally| tally.still_counts(now));
        counts
    }

    pub fn save(&self, root: &Path) -> Result<()> {
        let path = root.join(COUNTS);
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let text = serde_json::to_string(self).unwrap_or_else(|_| "{}".to_owned());
        write_atomic(&path, text.as_bytes())?;
        Ok(())
    }

    /// What the agent called `client` did, in all its sessions.
    pub fn of(&self, client: &str) -> Tally {
        self.agents
            .get(&key_of(client))
            .cloned()
            .unwrap_or_default()
    }

    /// Keeps `tally` as what the agent called `client` did.
    pub fn set(&mut self, client: &str, tally: Tally) {
        self.agents.insert(key_of(client), tally);
    }

    /// What all of them did, taken together.
    pub fn all(&self) -> Tally {
        self.agents.values().fold(Tally::default(), |mut all, one| {
            all.join(one);
            all
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent::session::MEMORY_MS;

    #[test]
    fn one_agent_has_one_count_however_it_writes_its_name() {
        let mut counts = Counts::default();
        let mut tally = Tally::default();
        tally.record(&["a.md".into()], 1_000);
        counts.set("Claude Code", tally.clone());
        assert_eq!(counts.of("claude-code"), tally);
        assert_eq!(counts.of("codex"), Tally::default());
        assert!(same_agent("—", ""), "a name of no letters is any other's");
        for own in ["kasten-chat", " Kasten Chat", "SMART:a.md", "studio:trip"] {
            assert!(is_own_name(own), "{own}");
        }
        for other in ["claude-code", "outside kasten-chat", "smart", "chat"] {
            assert!(!is_own_name(other), "{other}");
        }
    }

    #[test]
    fn counts_are_kept_between_programs_and_let_go_after_an_hour() {
        let root = std::env::temp_dir().join(format!(
            "kasten-counts-{}",
            crate::ulid_at(crate::Instant::now().millis)
        ));
        let now = 10 * MEMORY_MS;
        assert_eq!(Counts::load(&root, now), Counts::default());
        let mut counts = Counts::default();
        let mut tally = Tally::default();
        tally.record(&["a.md".into()], now);
        tally.sent_to_trash(2, now);
        tally.added_picture(10, now);
        counts.set("codex", tally.clone());
        counts.set("other", tally);
        counts.save(&root).unwrap();

        let back = Counts::load(&root, now + 1);
        assert_eq!(back.of("codex").trashed_lately(now, MEMORY_MS), 2);
        assert_eq!(back.all().trashed_lately(now, MEMORY_MS), 4);
        assert_eq!(back.all().pictures_added(now, MEMORY_MS), (2, 20));
        assert_eq!(back.all().recent(now, MEMORY_MS).len(), 1, "one note");
        assert_eq!(Counts::load(&root, now + MEMORY_MS + 1), Counts::default());
        // A clock that was wrong and is set back leaves nothing that counts for ever.
        assert_eq!(Counts::load(&root, now - MEMORY_MS - 1), Counts::default());
        // A damaged file is a cache that starts again.
        std::fs::write(root.join(COUNTS), "{\"agents\": [").unwrap();
        assert_eq!(Counts::load(&root, now), Counts::default());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
