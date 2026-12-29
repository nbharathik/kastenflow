//! The vault's git history. Every op commits the
//! paths it touched; human edits are batched, agent ops commit at once with
//! their session in trailers. History is only ever added to: nothing here
//! amends, rebases, resets or force-pushes.

mod adding;
mod aside;
mod auth;
mod brought;
mod bundle;
mod changes;
mod copying;
mod damage;
mod fetch;
mod folder;
mod git_settings;
mod guarding;
mod heal;
mod held;
mod kept_log;
mod locks;
mod log;
mod log_walk;
mod loose;
mod made_here;
mod mend;
pub(crate) mod merging;
mod moved;
mod named;
mod notes_changed;
mod packing;
mod plain;
mod push;
mod remote;
mod renew;
mod restage;
mod shelter;
mod span;
mod start;
mod trail;
mod trust;
mod twice;
mod untrash;
mod waiting;
mod walk;
mod worktree;
mod writing_out;

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use git2::{Repository, RepositoryOpenFlags, Signature};
use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

pub use adding::LeftOut;
pub use auth::{GitToken, SignIn, choose, https_origin, redact, redacted};
pub use brought::git_starts_nothing;
pub use bundle::{BundleHeader, read_bundle_header, restore_from_bundle, verify_bundle};
pub use changes::FileChange;
pub(crate) use copying::is_copy;
pub use fetch::clone_backup;
pub(crate) use folder::{behind_link, cannot_be_here, in_git_folder, local_only};
use folder::{exclude_local, has_git_folder, stays_inside};
use locks::Writing;
pub(crate) use log::COPY_OF;
pub use log::CommitInfo;
pub(crate) use mend::{Found, find};
pub(crate) use moved::{MOVED_FROM, page_id};
pub use named::{LABEL_MAX, clean_label};
pub(crate) use notes_changed::{Edited, NoteChange, Reader};
pub use packing::Packed;
pub(crate) use plain::unreachable;
pub(crate) use push::BEHIND;
pub use push::{BackupState, BackupStatus};
pub use remote::check_remote;
pub use renew::HistorySource;
pub(crate) use renew::{entries_before, fetch_whole, put_in_place, start_again};
pub(crate) use shelter::{bring_back, is_gone, take_the_place};
pub(crate) use span::{LINK_FOLLOWING_OPS, SpanChange, SpanCommit};
pub(crate) use trail::{End, Want};
pub use trust::{GitAsks, keep_trust_in, know_vaults};
pub(crate) use trust::{clean, trust as trust_folder};
pub(crate) use trust::{kept_here, key as vault_key};
pub(crate) use worktree::blob_id;

/// Who made a change.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Actor {
    Human,
    /// An agent through MCP or the in-app chat, in one session.
    Agent {
        client: String,
        session: String,
    },
    /// An agent's proposal that a person accepted: committed as the agent's
    /// change, with an `Approved-by` trailer.
    Approved {
        client: String,
        session: String,
        by: String,
    },
}

impl Actor {
    pub fn is_agent(&self) -> bool {
        matches!(self, Actor::Agent { .. } | Actor::Approved { .. })
    }

    /// The agent session, for agents.
    pub fn session(&self) -> Option<&str> {
        match self {
            Actor::Human => None,
            Actor::Agent { session, .. } | Actor::Approved { session, .. } => Some(session),
        }
    }
}

impl From<git2::Error> for Error {
    fn from(err: git2::Error) -> Self {
        Error::Git(err.message().to_owned())
    }
}

pub struct History {
    repo: Mutex<Repository>,
    root: PathBuf,
    /// The files no entry could take in, and why (history/adding.rs).
    left_out: Mutex<BTreeMap<String, String>>,
    /// What is damaged in it, or was (history/damage.rs).
    damage: Mutex<damage::Damage>,
    /// The last answers of `log` (history/kept_log.rs).
    logs: Mutex<kept_log::KeptLogs>,
    /// The last answers of `first_change`.
    makings: Mutex<kept_log::KeptMakings>,
    /// Where history goes on from while an agent is watched, as this program
    /// knows it: the refs in the vault are in the agent's reach (history/guarding.rs).
    mark: Mutex<Option<guarding::Mark>>,
}

impl std::fmt::Debug for History {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("History").field("root", &self.root).finish()
    }
}

impl History {
    /// The vault's own repository, if it has one. A repository further up
    /// (the vault inside another project) is never used, and neither is
    /// one whose files are anywhere but in the vault's plain `.git` folder.
    pub fn open(root: &Path) -> Result<Option<History>> {
        if !has_git_folder(root)? {
            return Ok(None);
        }
        let repo = open_here(root)?;
        stays_inside(&repo, root)?;
        // Best effort: `dirty` leaves the local files out regardless.
        let _ = exclude_local(root);
        let _ = keep_line_endings(&repo);
        Ok(Some(History::over(repo, root)))
    }

    fn over(repo: Repository, root: &Path) -> History {
        History {
            repo: Mutex::new(repo),
            root: root.to_owned(),
            left_out: Mutex::default(),
            damage: Mutex::default(),
            logs: Mutex::default(),
            makings: Mutex::default(),
            mark: Mutex::default(),
        }
    }

    pub(crate) fn repo(&self) -> MutexGuard<'_, Repository> {
        self.repo
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// The repository's index as the disk has it now. libgit2 keeps the index
    /// it read in memory, so a commit made by another handle (the app next to
    /// an MCP server) would be missing from it, and the next `write_tree` would
    /// put the old files back. Reading again, unforced, takes only a file that
    /// changed.
    ///
    /// A vault can arrive without that file (a copy or a sync that left it
    /// out). Git then reads an empty list, and the next commit would say that
    /// every other file was deleted; the newest commit's own list stands in.
    pub(crate) fn fresh_index(repo: &Repository) -> Result<git2::Index> {
        let mut index = repo.index()?;
        index.read(false)?;
        if !repo.path().join("index").exists()
            && let Ok(newest) = repo.head().and_then(|head| head.peel_to_tree())
        {
            index.read_tree(&newest)?;
        }
        Ok(index)
    }

    /// Commits the current state of `paths` (added, changed or gone).
    /// Returns the new commit's id, or None when nothing changed. A file that
    /// cannot be read is left out and named by `left_out`.
    pub fn commit(
        &self,
        paths: &[String],
        message: &str,
        actor: &Actor,
        op: &str,
    ) -> Result<Option<String>> {
        self.commit_with(paths, message, actor, op, &[])
    }

    /// `commit` with extra trailers, such as `Kasten-Undo`.
    pub fn commit_with(
        &self,
        paths: &[String],
        message: &str,
        actor: &Actor,
        op: &str,
        trailers: &[(&str, String)],
    ) -> Result<Option<String>> {
        self.commit_told(paths, &|_| message.to_owned(), actor, op, trailers)
    }

    /// `commit_with`, whose message is made from the paths that went in: a
    /// file left out is in no entry, and is not named by one.
    pub(crate) fn commit_told(
        &self,
        paths: &[String],
        message: &dyn Fn(&[String]) -> String,
        actor: &Actor,
        op: &str,
        trailers: &[(&str, String)],
    ) -> Result<Option<String>> {
        let was = RefCell::default();
        self.mending(&was, paths, || {
            self.commit_once(paths, message, actor, op, trailers, &was)
        })
    }

    /// One try of `commit_told`. Notes in `was` what git's list had for the
    /// paths, the first time.
    fn commit_once(
        &self,
        paths: &[String],
        message: &dyn Fn(&[String]) -> String,
        actor: &Actor,
        op: &str,
        trailers: &[(&str, String)],
        was: &RefCell<Vec<heal::Before>>,
    ) -> Result<Option<String>> {
        self.clear_stale_locks();
        self.guard_mend()?;
        let _writing = Writing::start(&self.root);
        let asked = paths;
        // Files too big for GitHub stay out; the list of them goes in.
        let screened = crate::backup::skip::screen(&self.root, paths);
        let mut paths = screened.keep;
        if screened.wrote && !paths.iter().any(|p| p == crate::backup::SKIP_PATH) {
            paths.push(crate::backup::SKIP_PATH.to_owned());
        }
        {
            let repo = self.repo();
            let mut index = Self::fresh_index(&repo)?;
            let mut was = was.borrow_mut();
            if was.is_empty() {
                was.extend(paths.iter().map(|path| {
                    let held = index.get_path(Path::new(path), 0);
                    (path.clone(), held.map(|entry| (entry.mode, entry.id)))
                }));
            }
            drop(was);
            self.folders_were_read()?;
            paths.retain(|path| !Self::kept_out(&repo, &index, path));
            self.take_in(&mut index, &paths)?;
            // A file that grew past the limit between the check and the add (a
            // download still being written) is taken out again and listed, or
            // it would block every push.
            let mut grew = Vec::new();
            for path in paths.iter().filter(|p| !local_only(p)) {
                if crate::backup::skip::too_big(&self.root, path)
                    && index.get_path(Path::new(path), 0).is_some()
                {
                    index.remove_path(Path::new(path))?;
                    grew.push(path.clone());
                }
            }
            if !grew.is_empty() && crate::backup::skip::screen(&self.root, &grew).wrote {
                index.add_path(Path::new(crate::backup::SKIP_PATH))?;
            }
            index.write()?;
        }
        let went: Vec<String> = asked
            .iter()
            .filter(|path| paths.contains(path) && !self.is_left_out(path))
            .cloned()
            .collect();
        self.commit_index(&message(&went), actor, op, trailers)
    }

    /// A commit that changes no file, recording a decision in its trailers
    /// (an undo whose change was already reverted by hand).
    pub fn commit_marker(
        &self,
        message: &str,
        actor: &Actor,
        op: &str,
        trailers: &[(&str, String)],
    ) -> Result<Option<String>> {
        self.mending(&RefCell::default(), &[], || {
            self.clear_stale_locks();
            self.guard_mend()?;
            let _writing = Writing::start(&self.root);
            self.write_commit(message, actor, op, trailers, true)
        })
    }

    fn commit_index(
        &self,
        message: &str,
        actor: &Actor,
        op: &str,
        trailers: &[(&str, String)],
    ) -> Result<Option<String>> {
        self.write_commit(message, actor, op, trailers, false)
    }

    fn write_commit(
        &self,
        message: &str,
        actor: &Actor,
        op: &str,
        trailers: &[(&str, String)],
        empty: bool,
    ) -> Result<Option<String>> {
        let repo = self.repo();
        let mut index = Self::fresh_index(&repo)?;
        let tree_id = index.write_tree()?;
        let head = match mend::newest(&repo) {
            Ok(id) => id.map(|id| repo.find_commit(id)).transpose()?,
            Err(_) if repo.head().is_err() => None,
            // Never an entry that seems to be the first one.
            Err(err) => return Err(err),
        };
        if !empty && head.as_ref().is_some_and(|h| h.tree_id() == tree_id) {
            return Ok(None);
        }
        let tree = repo.find_tree(tree_id)?;
        let signature = signature(&repo, actor)?;
        let parents: Vec<&git2::Commit> = head.iter().collect();
        let id = repo.commit(
            Some("HEAD"),
            &signature,
            &signature,
            &full_message(message, actor, op, trailers),
            &tree,
            &parents,
        )?;
        self.guard_follow(&repo, head.as_ref().map(|h| h.id()), id);
        Ok(Some(id.to_string()))
    }

    /// The checked-out branch.
    pub fn branch(&self) -> Result<String> {
        let repo = self.repo();
        let head = repo.head()?;
        Ok(head.shorthand().unwrap_or("main").to_owned())
    }
}

/// Settings each vault's own git needs, whatever the computer's git says:
///
/// - line endings kept as they are written: Git for Windows converts them
///   for everyone by default, and a restore or a merge would then rewrite
///   every note's;
/// - commits and branches flushed to disk as they are written, so a power
///   cut can't leave history pointing at objects that never reached it;
/// - paths longer than Windows' old 260-character limit.
pub(crate) fn keep_line_endings(repo: &Repository) -> Result<()> {
    let mut local = repo.config()?.open_level(git2::ConfigLevel::Local)?;
    for (key, value) in [
        ("core.autocrlf", false),
        ("core.fsyncObjectFiles", true),
        ("core.longpaths", true),
    ] {
        if local.get_bool(key).ok() != Some(value) {
            local.set_bool(key, value)?;
        }
    }
    Ok(())
}

/// The repository at `root` itself, never one further up, and only when its
/// `.git` folder was looked at first (history/trust.rs).
fn open_here(root: &Path) -> Result<Repository> {
    trust::check(root)?;
    Ok(Repository::open_ext(
        root,
        RepositoryOpenFlags::NO_SEARCH,
        std::iter::empty::<&std::ffi::OsStr>(),
    )?)
}

fn signature(repo: &Repository, actor: &Actor) -> Result<Signature<'static>> {
    Ok(match actor {
        Actor::Agent { client, .. } | Actor::Approved { client, .. } => {
            Signature::now(&format!("agent:{client}"), "agent@kasten.local")?
        }
        Actor::Human => {
            let config = repo.config().ok();
            let get = |key: &str| {
                config
                    .as_ref()
                    .and_then(|c| c.get_string(key).ok())
                    .filter(|v: &String| !v.trim().is_empty())
            };
            let name = get("user.name").unwrap_or_else(|| "Kasten".to_owned());
            let email = get("user.email").unwrap_or_else(|| "kasten@localhost".to_owned());
            Signature::now(&name, &email)?
        }
    })
}

/// The commit message: agent commits carry the agent's name, their session
/// and op as trailers, accepted proposals who approved them, and undo commits what
/// they undo.
fn full_message(message: &str, actor: &Actor, op: &str, extra: &[(&str, String)]) -> String {
    // One line, whatever a title or path in it holds, so nothing in it can
    // pass for a trailer.
    let summary: String = message
        .trim()
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    let mut trailers: Vec<(&str, String)> = match actor {
        Actor::Human => vec![],
        Actor::Agent { client, session } => {
            vec![
                ("Kasten-Agent", client.clone()),
                ("Kasten-Session", session.clone()),
                ("Kasten-Op", op.to_owned()),
            ]
        }
        Actor::Approved {
            client,
            session,
            by,
        } => vec![
            ("Kasten-Agent", client.clone()),
            ("Kasten-Session", session.clone()),
            ("Kasten-Op", op.to_owned()),
            ("Approved-by", by.clone()),
        ],
    };
    trailers.extend(extra.iter().cloned());
    if trailers.is_empty() {
        return format!("{summary}\n");
    }
    let lines: String = trailers
        .iter()
        .map(|(k, v)| format!("{k}: {}\n", v.replace(['\n', '\r'], " ")))
        .collect();
    format!("{summary}\n\n{lines}")
}
