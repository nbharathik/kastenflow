//! An agent's session in the app's terminal, as the vault keeps it: which
//! agent, where the vault was before and after, and what it did. The list is
//! a cache file, never committed: losing it loses the grouping, not one
//! change, since every change is a commit.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::agent::Session;
use crate::atomic::write_atomic;
use crate::engine::UndoConflict;
use crate::error::Result;

const KEPT: &str = ".kasten/cache/watched-sessions.json";
/// The sessions kept in the list; the oldest that ended go first.
const MOST: usize = 60;
/// The variable that names the session to the programs started in it.
pub const SESSION_ENV: &str = "KASTEN_SESSION";
/// The variable that names the vault an agent works in a copy of.
pub const COPY_OF_ENV: &str = "KASTEN_COPY_OF";
/// The client name of a plain shell: what is typed there is the person's own.
pub const SHELL: &str = "shell";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GuardSession {
    pub id: String,
    /// `claude-code`, `codex` or `shell`: the name its changes are signed with.
    pub client: String,
    /// Milliseconds since the Unix epoch.
    pub started: u64,
    pub ended: Option<u64>,
    /// The app went away while it ran, so its end is the next start of the app.
    #[serde(default)]
    pub cut_short: bool,
    /// The newest commit when it began, and when it ended.
    pub before: String,
    pub after: Option<String>,
    /// The folder of its copy of the vault, in safe mode.
    #[serde(default)]
    pub copy: Option<String>,
    /// The copy's changes were taken over or let go.
    #[serde(default)]
    pub copy_settled: bool,
    /// Outside changes the person looked at and kept, by commit.
    #[serde(default)]
    pub kept: Vec<String>,
    /// Files put back by themselves already, each once: `path`.
    #[serde(default)]
    pub put_back: Vec<String>,
    /// How often git's history was rewritten under the app, and set right.
    #[serde(default)]
    pub history_mended: u32,
}

impl GuardSession {
    pub fn live(&self) -> bool {
        self.ended.is_none()
    }

    /// An agent, not a shell the person types in.
    pub fn is_agent(&self) -> bool {
        self.client != SHELL
    }

    /// The session its changes are signed with.
    pub fn as_session(&self) -> Session {
        Session {
            id: self.id.clone(),
            client: self.client.clone(),
            started: self.started,
        }
    }
}

/// How a change came about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum GuardKind {
    /// Through KastenFlow's own tools: checked before it was made.
    Tool,
    /// Straight in the files, past the tools.
    Outside,
    /// The app put it back by itself.
    PutBack,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum FileWhat {
    Added,
    Edited,
    Deleted,
    Moved,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TouchedFile {
    pub path: String,
    /// The page's title where it has one, else the file's name.
    pub title: String,
    pub what: FileWhat,
    /// Where a moved file was.
    pub from: Option<String>,
}

/// One change of a session: one commit.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuardChange {
    pub commit: String,
    pub time: u64,
    pub kind: GuardKind,
    pub summary: String,
    pub files: Vec<TouchedFile>,
    pub undone: bool,
    /// The person looked at it and kept it.
    pub kept: bool,
    /// Another agent worked at the same time, so either may have made it. "Undo all" leaves it.
    pub shared: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuardReport {
    pub session: GuardSession,
    /// Newest first.
    pub changes: Vec<GuardChange>,
    /// Changes in all that still stand (`PutBack` not counted).
    pub count: usize,
    /// Outside changes neither undone nor kept.
    pub to_look_at: usize,
    /// Proposals of the session that wait in Review.
    pub waiting: usize,
}

/// What "Undo all" came to. A change it could not take back without losing a
/// later edit is named, and the others are taken back all the same.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GuardUndone {
    /// The commits taken back.
    pub reverted: Vec<String>,
    pub conflicts: Vec<UndoConflict>,
}

/// One file the agent changed in its copy of the vault.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyChange {
    pub path: String,
    pub title: String,
    pub what: FileWhat,
    /// The text before and after; None for a file that is not text.
    pub before: Option<String>,
    pub after: Option<String>,
    /// The vault's own file changed on the same lines meanwhile: pick one.
    pub conflict: bool,
    /// KastenFlow's own settings and the agent's: never taken over.
    pub refused: bool,
}

/// Which side wins for a file both changed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CopyPick {
    Agent,
    Mine,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyReport {
    pub session: GuardSession,
    pub changes: Vec<CopyChange>,
}

/// The sessions kept for the vault at `root`, oldest first.
pub(crate) fn load(root: &Path) -> Vec<GuardSession> {
    std::fs::read_to_string(root.join(KEPT))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub(crate) fn save(root: &Path, all: &[GuardSession]) -> Result<()> {
    let extra = all.len().saturating_sub(MOST);
    let mut left = extra;
    let kept: Vec<&GuardSession> = all
        .iter()
        .filter(|s| {
            let goes = left > 0 && !s.live();
            left -= usize::from(goes);
            !goes
        })
        .collect();
    let path = root.join(KEPT);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    write_atomic(
        &path,
        serde_json::to_string(&kept).unwrap_or_default().as_bytes(),
    )?;
    Ok(())
}

/// The session a program was started in, when the variable `named` (see
/// `SESSION_ENV`) names one that runs in this vault: its changes are the
/// session's. A name that is made up is nobody's session.
pub fn adopted(root: &Path, named: Option<&str>) -> Option<Session> {
    let id = named?.trim();
    load(root)
        .into_iter()
        .find(|s| s.id == id && s.live() && s.is_agent())
        .map(|s| s.as_session())
}

/// The one session of `client` the app watches in this vault just now; None
/// when there is none, or several. For a tool call whose `SESSION_ENV` names no session that runs.
pub fn only_watched(root: &Path, client: &str) -> Option<Session> {
    let mut live = load(root)
        .into_iter()
        .filter(|s| s.live() && s.copy.is_none() && s.client == client);
    let one = live.next()?;
    live.next().is_none().then(|| one.as_session())
}
