//! What an agent read against what it is about to change. The hash of each
//! page an agent read or wrote is kept with its session (agent/live.rs); when
//! it then replaces or removes text of a page that someone else changed since,
//! the change is refused and the agent reads the page again. Adding text, tags
//! and pages it never read go on as they always did, and so do the ops that
//! carry the version they start from, which have a finer check of their own.
//!
//! It is also where an agent's file learns what it is doing and what it wrote.

use std::collections::HashSet;

use super::Kasten;
use super::digest::is_a_note;
use super::ops::title_of;
use crate::agent::{AgentOp, Doing, Session, is_own_name, live};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::note_name::is_note;
use crate::time::Instant;

/// The most characters of a title in the words of what an agent does.
const TITLE_MAX: usize = 80;
/// An op that wrote more files than this has only the pages it names looked at.
const MOST_LOOKED_AT: usize = 20;

/// The pages the op being run names, and those it takes text from.
#[derive(Debug, Default)]
pub(super) struct Named {
    pages: HashSet<String>,
    replaces: Vec<String>,
}

/// While it lives, the op being run names its pages.
pub(super) struct NamedScope<'a>(&'a Kasten);

impl Drop for NamedScope<'_> {
    fn drop(&mut self) {
        self.0.state().named = None;
    }
}

/// An agent's session as a write begins, and the pages that are not as it
/// knows them.
pub(super) struct PagesRead {
    session: Session,
    stale: HashSet<String>,
}

fn named_by(op: &AgentOp, into: &mut HashSet<String>) {
    into.extend(op.path().map(str::to_owned));
    match op {
        AgentOp::Batch { ops, .. } => ops.iter().for_each(|op| named_by(op, into)),
        AgentOp::MergeNotes { from, .. } => into.extend(from.iter().cloned()),
        AgentOp::SplitPage { into: page, .. } => into.extend(page.iter().cloned()),
        _ => {}
    }
}

/// The pages whose text `op` replaces or takes away without saying which
/// version of it the agent saw.
fn replaced_by(op: &AgentOp) -> Vec<String> {
    match op {
        AgentOp::Batch { ops, .. } => ops.iter().flat_map(replaced_by).collect(),
        AgentOp::ReplaceSection { path, .. }
        | AgentOp::UpdateProps { path, .. }
        | AgentOp::Trash { path, .. }
        | AgentOp::SplitPage { path, .. } => vec![path.clone()],
        AgentOp::MergeNotes { from, .. } => from.clone(),
        _ => Vec::new(),
    }
}

fn changed_since(path: &str) -> Error {
    Error::Invalid(format!(
        "This page changed since you read it, so nothing was changed. Read {path} again and make the change once more"
    ))
}

/// The words for an op on the page called `title`.
fn words_of(op: &AgentOp, title: Option<&str>) -> String {
    match (op, title) {
        (AgentOp::Batch { ops, .. }, _) => format!("Making {} changes", ops.len()),
        (AgentOp::UndoSession { .. }, _) => "Taking changes back".to_owned(),
        (AgentOp::Trash { .. }, Some(title)) => format!("Moving “{title}” to the trash"),
        (AgentOp::AddComment { .. }, Some(title)) => format!("Commenting on “{title}”"),
        (_, Some(title)) => format!("Changing “{title}”"),
        (op, None) if op.creates() => "Making something new".to_owned(),
        _ => "Making a change".to_owned(),
    }
}

impl Kasten {
    fn short_title(&self, path: &str) -> String {
        let title = title_of(&self.vault, path);
        let mut short: String = title.chars().take(TITLE_MAX).collect();
        if short.len() < title.len() {
            short.push('…');
        }
        short
    }

    /// The page as it is now is not the one with `hash`. One that cannot be
    /// read is the op's own to refuse.
    fn is_another(&self, path: &str, hash: &str) -> bool {
        self.vault.read(path).is_ok_and(|note| note.hash != hash)
    }

    /// `session` read the page at `path`, whose hash was `hash` (none for what
    /// is not a page, such as a board): for whoever serves an agent its reads.
    /// Never fails: a read is a read, whether or not it could be noted.
    pub fn agent_read(&self, session: &Session, path: &str, hash: Option<&str>, now: Instant) {
        let words = format!("Reading “{}”", self.short_title(path));
        let _ = live::note(self.vault.root(), session, now, |seen| {
            seen.doing = Some(Doing {
                words,
                path: Some(path.to_owned()),
                at: now.millis,
            });
            if let Some(hash) = hash {
                seen.knows(path, hash);
            }
        });
    }

    /// Notes what `session` is about to do.
    pub(super) fn note_doing(&self, session: &Session, op: &AgentOp, now: Instant) {
        let title = op.path().map(|path| self.short_title(path));
        let doing = Doing {
            words: words_of(op, title.as_deref()),
            path: op.path().map(str::to_owned),
            at: now.millis,
        };
        let _ = live::note(self.vault.root(), session, now, |seen| {
            seen.doing = Some(doing);
        });
    }

    /// Refuses an op that takes text from a page that is not as `session` read
    /// it any more.
    pub(super) fn unchanged_since_read(&self, session: &Session, op: &AgentOp) -> Result<()> {
        self.unchanged_since_read_but(session, op, &|_| false)
    }

    /// `unchanged_since_read`, not looking at the pages `but` names.
    pub(super) fn unchanged_since_read_but(
        &self,
        session: &Session,
        op: &AgentOp,
        but: &dyn Fn(&str) -> bool,
    ) -> Result<()> {
        let replaced = replaced_by(op);
        if replaced.is_empty() {
            return Ok(());
        }
        let read = live::read_by(self.vault.root(), &session.id);
        let stale = read.iter().find(|(path, hash)| {
            replaced.contains(path) && !but(path) && self.is_another(path, hash)
        });
        stale.map_or(Ok(()), |(path, _)| Err(changed_since(path)))
    }

    /// Says which pages the op about to run names, until the scope is dropped.
    /// The caller has the agents' turn, so there is one such op at a time.
    pub(super) fn names(&self, op: &AgentOp) -> NamedScope<'_> {
        let mut pages = HashSet::new();
        named_by(op, &mut pages);
        self.state().named = Some(Named {
            pages,
            replaces: replaced_by(op),
        });
        NamedScope(self)
    }

    /// `names`, for a change set's files.
    pub(super) fn names_paths(&self, pages: HashSet<String>) -> NamedScope<'_> {
        self.state().named = Some(Named {
            pages,
            replaces: Vec::new(),
        });
        NamedScope(self)
    }

    /// As a write by an agent begins, under the write lock: which pages are
    /// not as it knows them, and the refusal when it is to take text from one.
    /// What a person approved is never refused for it. The session of an agent
    /// from outside is noted by the program that serves it, and by no other.
    pub(super) fn pages_read(&self, actor: &Actor) -> Result<Option<PagesRead>> {
        let (client, session, own_write) = match actor {
            Actor::Agent { client, session } => (client, session, true),
            Actor::Approved {
                client, session, ..
            } if is_own_name(client) => (client, session, false),
            _ => return Ok(None),
        };
        let mut stale = HashSet::new();
        for (path, hash) in live::read_by(self.vault.root(), session) {
            let (named, replaced) = match &self.state().named {
                Some(op) => (op.pages.contains(&path), op.replaces.contains(&path)),
                None => (false, false),
            };
            // A page the op does not name is not looked at, so it cannot be
            // said to be as the agent knows it.
            if named && !self.is_another(&path, &hash) {
                continue;
            }
            if named && replaced && own_write {
                return Err(changed_since(&path));
            }
            stale.insert(path);
        }
        Ok(Some(PagesRead {
            session: Session {
                id: session.clone(),
                client: client.clone(),
                started: 0,
            },
            stale,
        }))
    }

    /// The agent wrote `paths`: noted in its file, with the pages as they are
    /// now, but for those that were not as it knew them before.
    pub(super) fn pages_written(&self, read: &PagesRead, paths: &[String], now: u64) {
        let pages: Vec<&String> = paths.iter().filter(|path| is_a_note(path)).collect();
        if pages.is_empty() {
            return;
        }
        let few = pages.len() <= MOST_LOOKED_AT;
        let known: Vec<(&String, Option<String>)> = pages
            .into_iter()
            .map(|path| {
                let look = is_note(path) && !read.stale.contains(path) && few;
                let hash = look.then(|| self.vault.read(path).ok()).flatten();
                (path, hash.map(|note| note.hash))
            })
            .collect();
        let now = Instant { millis: now };
        let _ = live::note(self.vault.root(), &read.session, now, |seen| {
            for (path, hash) in known {
                if self.vault.exists(path) {
                    seen.wrote(path, now.millis);
                } else {
                    // Trashed or renamed: a page made here later is another one.
                    seen.forgets(path);
                }
                if let Some(hash) = hash {
                    seen.knows(path, &hash);
                }
            }
        });
    }
}
