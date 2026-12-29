//! Which agents are here now and what they are doing: one small file each in
//! the vault's cache (never a note), written by the program that serves the
//! agent, so the app can show at one look who works on what. A file holds
//! paths, plain words and hashes of what the agent read, never a note's text.
//!
//! The key names the file: the session's id where there is a session, else an
//! id of the connection. Everything here is best effort for the callers: an
//! agent's work never fails because its file could not be written.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};

use super::Session;
use super::counts::is_own_name;
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::time::Instant;

const FOLDER: &str = ".kasten/cache/agents";

/// An agent heard of within this long is connected.
pub const CONNECTED_MS: u64 = 5 * 60 * 1000;
/// Something begun within this long is still being done.
pub const WORKING_MS: u64 = 30 * 1000;
/// A file nothing was heard of for this long is let go.
const KEPT_MS: u64 = 24 * 60 * 60 * 1000;
/// A sign of life is written at most this often.
const BEAT_EVERY_MS: u64 = 20 * 1000;
/// The pages written that are named, and the pages read that are remembered.
const MOST_PAGES: usize = 20;
const MOST_READ: usize = 200;

/// How an agent reaches the vault.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Via {
    App,
    Mcp,
    Terminal,
    /// Not here now: known from history or the settings only.
    History,
}

/// What an agent is doing, in words for a person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Doing {
    pub words: String,
    pub path: Option<String>,
    /// Milliseconds since the Unix epoch, as every time here.
    pub at: u64,
}

/// One agent's file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentSeen {
    pub key: String,
    pub client: String,
    pub via: Via,
    #[serde(default)]
    pub session: Option<String>,
    pub connected: u64,
    pub beat: u64,
    #[serde(default)]
    pub doing: Option<Doing>,
    /// The pages it wrote last, and when; the newest at the end.
    #[serde(default)]
    pub pages: Vec<(String, u64)>,
    /// The hash of each page as it last read or wrote it (engine/agent_reads.rs).
    #[serde(default)]
    pub read: Vec<(String, String)>,
}

impl AgentSeen {
    pub fn is_connected(&self, now: u64) -> bool {
        now.saturating_sub(self.beat) < CONNECTED_MS
    }

    pub fn is_working(&self, now: u64) -> bool {
        self.doing
            .as_ref()
            .is_some_and(|doing| now.saturating_sub(doing.at) < WORKING_MS)
    }

    /// Notes that it wrote `path`.
    pub fn wrote(&mut self, path: &str, at: u64) {
        self.pages.retain(|(known, _)| known != path);
        self.pages.push((path.to_owned(), at));
        let over = self.pages.len().saturating_sub(MOST_PAGES);
        self.pages.drain(..over);
    }

    /// Remembers the page at `path` as the agent knows it.
    pub fn knows(&mut self, path: &str, hash: &str) {
        self.forgets(path);
        self.read.push((path.to_owned(), hash.to_owned()));
        let over = self.read.len().saturating_sub(MOST_READ);
        self.read.drain(..over);
    }

    pub fn forgets(&mut self, path: &str) {
        self.read.retain(|(known, _)| known != path);
    }
}

/// One change to the files at a time in this program: a server answers an
/// agent's calls side by side, and one would write over what the other noted.
fn turn() -> MutexGuard<'static, ()> {
    static TURN: Mutex<()> = Mutex::new(());
    TURN.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The file of `key`, which may only be a plain id: it comes from a session or
/// a connection, and must not point anywhere else.
fn file_of(root: &Path, key: &str) -> Result<PathBuf> {
    let plain = (1..=80).contains(&key.len())
        && key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'));
    if !plain {
        return Err(Error::Invalid(format!("Not the id of a connection: {key}")));
    }
    Ok(root.join(FOLDER).join(format!("{key}.json")))
}

fn load(file: &Path) -> Option<AgentSeen> {
    serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()
}

fn save(root: &Path, seen: &AgentSeen) -> Result<()> {
    let text = serde_json::to_string(seen).map_err(|e| Error::Invalid(e.to_string()))?;
    write_atomic(&file_of(root, &seen.key)?, text.as_bytes())?;
    Ok(())
}

fn let_go(file: &Path) {
    let _ = std::fs::remove_file(file);
}

/// Every file there is, with where it is.
fn files(root: &Path) -> Vec<(PathBuf, Option<AgentSeen>)> {
    std::fs::read_dir(root.join(FOLDER))
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
        .map(|path| {
            let seen = load(&path);
            (path, seen)
        })
        .collect()
}

/// The agents heard of in the last day. Only reads.
pub fn load_live(root: &Path, now: u64) -> Vec<AgentSeen> {
    files(root)
        .into_iter()
        .filter_map(|(_, seen)| seen)
        .filter(|seen| now.saturating_sub(seen.beat) < KEPT_MS)
        .collect()
}

/// An agent is here: called when it connects, and again when a connection
/// begins its session. What its file held already is kept.
pub fn seen(
    root: &Path,
    key: &str,
    client: &str,
    via: Via,
    session: Option<&str>,
    now: Instant,
) -> Result<()> {
    let _turn = turn();
    for (file, old) in files(root) {
        if old.is_none_or(|old| now.millis.saturating_sub(old.beat) >= KEPT_MS) {
            let_go(&file);
        }
    }
    let kept = load(&file_of(root, key)?);
    let mut entry = kept.unwrap_or_else(|| fresh(key, client, via, now.millis));
    entry.client = client.to_owned();
    entry.via = via;
    entry.beat = now.millis;
    if let Some(session) = session {
        entry.session = Some(session.to_owned());
    }
    save(root, &entry)
}

fn fresh(key: &str, client: &str, via: Via, now: u64) -> AgentSeen {
    AgentSeen {
        key: key.to_owned(),
        client: client.to_owned(),
        via,
        session: None,
        connected: now,
        beat: now,
        doing: None,
        pages: Vec::new(),
        read: Vec::new(),
    }
}

/// The connection `key` began something, such as reading a page.
pub fn doing(root: &Path, key: &str, words: &str, path: Option<&str>, now: Instant) -> Result<()> {
    let _turn = turn();
    let Some(mut entry) = load(&file_of(root, key)?) else {
        return Ok(());
    };
    entry.beat = now.millis;
    entry.doing = Some(Doing {
        words: words.to_owned(),
        path: path.map(str::to_owned),
        at: now.millis,
    });
    save(root, &entry)
}

/// A sign of life. Cheap to call for every request.
pub fn beat(root: &Path, key: &str, now: Instant) -> Result<()> {
    let _turn = turn();
    match load(&file_of(root, key)?) {
        Some(mut entry) if now.millis.saturating_sub(entry.beat) >= BEAT_EVERY_MS => {
            entry.beat = now.millis;
            save(root, &entry)
        }
        _ => Ok(()),
    }
}

/// The connection is over: its file goes. What it did is in history.
pub fn gone(root: &Path, key: &str) -> Result<()> {
    let _turn = turn();
    let_go(&file_of(root, key)?);
    Ok(())
}

/// The file `session` works under: its own, or that of the connection that
/// began it.
fn of_session(root: &Path, session: &str) -> Option<AgentSeen> {
    let own = file_of(root, session).ok().and_then(|file| load(&file));
    own.or_else(|| {
        files(root)
            .into_iter()
            .filter_map(|(_, seen)| seen)
            .find(|seen| seen.session.as_deref() == Some(session))
    })
}

/// What `session` read, as it knows it.
pub(crate) fn read_by(root: &Path, session: &str) -> Vec<(String, String)> {
    of_session(root, session)
        .map(|seen| seen.read)
        .unwrap_or_default()
}

/// Changes what is kept of `session`, making its file if it has none yet.
pub(crate) fn note(
    root: &Path,
    session: &Session,
    now: Instant,
    change: impl FnOnce(&mut AgentSeen),
) -> Result<()> {
    let _turn = turn();
    let mut entry = of_session(root, &session.id).unwrap_or_else(|| {
        let via = if is_own_name(&session.client) {
            Via::App
        } else {
            Via::Mcp
        };
        fresh(&session.id, &session.client, via, now.millis)
    });
    entry.session = Some(session.id.clone());
    entry.beat = now.millis;
    change(&mut entry);
    save(root, &entry)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_connection_comes_works_and_goes() {
        let root = std::env::temp_dir().join(format!(
            "kasten-live-{}",
            crate::ulid_at(Instant::now().millis)
        ));
        std::fs::create_dir_all(&root).unwrap();
        let at = |millis| Instant { millis };
        let day = KEPT_MS;
        seen(&root, "old", "codex", Via::Mcp, None, at(1)).unwrap();
        seen(&root, "one", "claude-code", Via::Mcp, None, at(day + 1)).unwrap();
        assert_eq!(
            load_live(&root, day + 1).len(),
            1,
            "a day later it is let go"
        );
        assert!(!root.join(FOLDER).join("old.json").exists());

        // The session it begins keeps its file, and so what it does.
        seen(
            &root,
            "one",
            "claude-code",
            Via::Mcp,
            Some("S1"),
            at(day + 2),
        )
        .unwrap();
        doing(&root, "one", "Reading “Plan”", Some("plan.md"), at(day + 3)).unwrap();
        let session = Session {
            id: "S1".into(),
            client: "claude-code".into(),
            started: 0,
        };
        note(&root, &session, at(day + 4), |seen| {
            seen.knows("plan.md", "h1");
            for n in 0..30 {
                seen.wrote(&format!("{n}.md"), day);
            }
        })
        .unwrap();
        let live = load_live(&root, day + 4);
        assert_eq!(live.len(), 1);
        assert_eq!((live[0].connected, live[0].beat), (day + 1, day + 4));
        assert_eq!(live[0].pages.len(), MOST_PAGES);
        assert!(live[0].is_working(day + 5) && !live[0].is_working(day + 3 + WORKING_MS));
        assert!(!live[0].is_connected(day + 4 + CONNECTED_MS));
        assert_eq!(read_by(&root, "S1"), [("plan.md".into(), "h1".into())]);

        gone(&root, "one").unwrap();
        assert!(load_live(&root, day + 5).is_empty());
        for bad in ["", "../config", "a/b", "a.b"] {
            assert!(
                seen(&root, bad, "x", Via::Mcp, None, at(1)).is_err(),
                "{bad}"
            );
        }
        std::fs::remove_dir_all(&root).unwrap();
    }
}
