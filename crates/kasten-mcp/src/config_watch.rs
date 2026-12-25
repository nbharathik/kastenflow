//! Tells a connected client when the tools it can call change because the
//! vault's config did (a plugin turned on or off in the app while this server
//! runs). The config itself is read live by the engine; this only notices
//! that what the tools depend on moved.

use std::sync::Arc;
use std::time::Duration;

use kasten_core::{Config, Kasten};
use rmcp::service::{Peer, RoleServer};

use crate::groups::Sent;
use crate::presence::{BEAT, Connected};
use crate::tools::plugins;

/// How often the config is looked at. The engine reads the file at most
/// every 100 ms; a client does not need to hear sooner than this.
const EVERY: Duration = Duration::from_secs(2);

/// What the offered tools depend on, as text: equal text, same tools.
/// Plugins gate their tools, so the plugins' state is the whole of it.
pub(crate) fn signature(config: &Config) -> String {
    plugins(config).to_string()
}

/// How often the vault is looked at for its first deck (the deck tools that edit are listed once it has one).
const DECKS_EVERY: Duration = Duration::from_secs(4);

/// While the vault has no deck, each look that finds none waits twice as long as the one before, up to this: a vault
/// with no deck is looked at about once a minute, not walked every few seconds for as long as the client is connected.
const DECKS_MOST: Duration = Duration::from_secs(60);

/// Remembers what the tools depended on when last asked.
pub(crate) struct ToolsWatch {
    kasten: Arc<Kasten>,
    generation: u64,
    signature: String,
    /// Whether the vault had a deck when last looked, and when that was.
    decks: bool,
    looked: std::time::Instant,
    /// How long to wait before the next look for decks.
    wait: Duration,
}

impl ToolsWatch {
    pub(crate) fn new(kasten: Arc<Kasten>) -> ToolsWatch {
        ToolsWatch {
            generation: kasten.config_generation(),
            signature: signature(&kasten.config()),
            decks: crate::slides_group::has_decks_now(&kasten),
            looked: std::time::Instant::now(),
            wait: DECKS_EVERY,
            kasten,
        }
    }

    /// Whether the set of tools changed since the last call: a plugin came on or went off, or the vault got its first
    /// deck (or lost its last). Costs a stat at most, unless the config changed or it is time to look for decks.
    pub(crate) fn changed(&mut self) -> bool {
        self.changed_at(std::time::Instant::now())
    }

    /// `changed` at time `now`, which tests move along.
    fn changed_at(&mut self, now: std::time::Instant) -> bool {
        let config = self.config_changed();
        if config {
            // Something moved: look again soon, as at the start.
            self.wait = DECKS_EVERY;
        }
        if now.saturating_duration_since(self.looked) < self.wait {
            return config;
        }
        self.looked = now;
        let decks = crate::slides_group::has_decks_now(&self.kasten);
        let moved = decks != self.decks;
        self.decks = decks;
        // With a deck the look stops at the first one and costs little; with none it is a walk, so it backs off.
        self.wait = if decks || moved || config {
            DECKS_EVERY
        } else {
            (self.wait * 2).min(DECKS_MOST)
        };
        config || moved
    }

    fn config_changed(&mut self) -> bool {
        let generation = self.kasten.config_generation();
        if generation == self.generation {
            return false;
        }
        self.generation = generation;
        let signature = signature(&self.kasten.config());
        if signature == self.signature {
            return false;
        }
        self.signature = signature;
        true
    }
}

/// Watches both what the tools depend on and the skills, which are the prompts, until the client goes away.
pub(crate) async fn watch(
    kasten: Arc<Kasten>,
    peer: Peer<RoleServer>,
    sent: Sent,
    connected: Arc<Connected>,
) {
    // Each stops when the client goes away; the tools' may stop at once, and the skills are still watched.
    // The beat has no end of its own, so it goes when the other two are over or this task is stopped.
    let watching = async {
        tokio::join!(
            watch_tools(Arc::clone(&kasten), peer.clone(), sent),
            crate::mcp_prompts::watch(kasten, peer),
        );
    };
    tokio::select! {
        () = watching => {}
        () = beats(&connected) => {}
    }
}

/// Notes now and then that the client is still here, for one that asks for nothing.
async fn beats(connected: &Connected) {
    loop {
        tokio::time::sleep(BEAT).await;
        connected.beat();
    }
}

/// Looks at the config for as long as the client is connected, and sends it
/// `notifications/tools/list_changed` when the tools changed. The few tools are the same whatever is on.
async fn watch_tools(kasten: Arc<Kasten>, peer: Peer<RoleServer>, sent: Sent) {
    if sent == Sent::Few {
        return;
    }
    let mut tools = ToolsWatch::new(kasten);
    loop {
        tokio::time::sleep(EVERY).await;
        if tools.changed() && peer.notify_tool_list_changed().await.is_err() {
            // The client went away.
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn empty_vault(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kasten-mcp-{name}-{}",
            kasten_core::ulid_at(kasten_core::Instant::now().millis)
        ));
        std::fs::create_dir_all(dir.join(".kasten")).unwrap();
        std::fs::create_dir_all(dir.join("library")).unwrap();
        dir
    }

    #[test]
    fn an_idle_vault_with_no_deck_is_walked_less_and_less_often() {
        let dir = empty_vault("idle");
        let kasten = Arc::new(Kasten::open(&dir).unwrap());
        let mut tools = ToolsWatch::new(Arc::clone(&kasten));
        let start = tools.looked;
        let mut gaps = Vec::new();
        let (mut last_walks, mut last_at) = (kasten.vault_walks(), 0u64);
        // Ten minutes, a second at a time.
        for second in 1..=600u64 {
            assert!(!tools.changed_at(start + Duration::from_secs(second)));
            if kasten.vault_walks() != last_walks {
                assert_eq!(kasten.vault_walks(), last_walks + 1, "one walk per look");
                gaps.push(second - last_at);
                (last_walks, last_at) = (kasten.vault_walks(), second);
            }
        }
        assert_eq!(gaps[..5], [4, 8, 16, 32, 60], "{gaps:?}");
        assert!(gaps[5..].iter().all(|gap| *gap == 60), "{gaps:?}");
        assert!(gaps.len() <= 14, "{} walks in ten minutes", gaps.len());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_deck_that_appears_is_told_and_the_looks_start_over_at_the_short_wait() {
        let dir = empty_vault("first-deck");
        let kasten = Arc::new(Kasten::open(&dir).unwrap());
        let mut tools = ToolsWatch::new(Arc::clone(&kasten));
        let start = tools.looked;
        // Back off for a while.
        for second in 1..=100u64 {
            assert!(!tools.changed_at(start + Duration::from_secs(second)));
        }
        assert_eq!(tools.wait, DECKS_MOST);
        let deck = slides_core::ops::Engine::create("Talk", "Light", 3).unwrap();
        let text = slides_core::canonical::write(deck.deck()).unwrap();
        std::fs::write(dir.join("library/talk.deck"), text).unwrap();
        // Told at the next look, which is within the longest wait.
        let told =
            (101..=170u64).find(|second| tools.changed_at(start + Duration::from_secs(*second)));
        assert!(told.is_some(), "the first deck is found within a minute");
        assert_eq!(tools.wait, DECKS_EVERY, "and the next look is soon");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_config_change_makes_the_next_look_soon() {
        let dir = empty_vault("reset");
        let kasten = Arc::new(Kasten::open(&dir).unwrap());
        let mut tools = ToolsWatch::new(Arc::clone(&kasten));
        let start = tools.looked;
        for second in 1..=100u64 {
            tools.changed_at(start + Duration::from_secs(second));
        }
        assert_eq!(tools.wait, DECKS_MOST);
        std::thread::sleep(Duration::from_millis(200));
        std::fs::write(dir.join(".kasten/config.yaml"), "plugins:\n  latex: true\n").unwrap();
        std::thread::sleep(Duration::from_millis(200));
        assert!(tools.changed_at(start + Duration::from_secs(101)));
        assert_eq!(tools.wait, DECKS_EVERY);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn notices_a_plugin_turned_on_and_not_a_change_that_leaves_the_tools_alone() {
        let dir = std::env::temp_dir().join(format!(
            "kasten-mcp-watch-{}",
            kasten_core::ulid_at(kasten_core::Instant::now().millis)
        ));
        std::fs::create_dir_all(dir.join(".kasten")).unwrap();
        let kasten = Arc::new(Kasten::open(&dir).unwrap());
        let mut tools = ToolsWatch::new(Arc::clone(&kasten));
        assert!(!tools.changed());

        let pause = Duration::from_millis(200);
        std::thread::sleep(pause);
        std::fs::write(dir.join(".kasten/config.yaml"), "plugins:\n  latex: true\n").unwrap();
        std::thread::sleep(pause);
        assert!(tools.changed(), "a plugin came on");
        assert!(!tools.changed(), "told once");

        std::thread::sleep(pause);
        std::fs::write(
            dir.join(".kasten/config.yaml"),
            "plugins:\n  latex: true\nguardrails:\n  max_trash_per_session: 2\n",
        )
        .unwrap();
        std::thread::sleep(pause);
        assert!(!tools.changed(), "a limit is not a tool");

        std::thread::sleep(pause);
        std::fs::write(
            dir.join(".kasten/config.yaml"),
            "plugins:\n  latex: false\n",
        )
        .unwrap();
        std::thread::sleep(pause);
        assert!(tools.changed(), "the plugin went off");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
