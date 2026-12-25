//! Changes made straight in the files while an agent works in the vault's
//! terminal: whose they are, how soon they go into history, and what the app
//! puts back by itself (a file the agent deleted, the settings that hold it).

use super::super::state::State;
use super::super::{Change, Kasten, QUIET_MS};
use super::sessions::shown;
use crate::config::CONFIG_PATH;
use crate::error::Result;
use crate::guard::{FileWhat, GuardSession};
use crate::history::{Actor, History};
use crate::rollback::Rollback;
use crate::time::Instant;

/// While an agent works, an outside change waits this long for the next one.
const GUARD_QUIET_MS: u64 = 3_000;
/// And at most this long, however busy the agent is.
const GUARD_MOST_MS: u64 = 20_000;
/// With no agent, changes that never pause for the quiet spell (a program that
/// writes every few seconds) go into history after this long all the same.
const OUTSIDE_MOST_MS: u64 = 5 * 60_000;
/// How often one file is put back in a session: an agent that keeps deleting
/// it has a reason, and the person decides.
const PUT_BACK_MOST: usize = 3;

/// The trailer that names the sessions an outside change may belong to.
pub(super) const DURING: &str = "Kasten-During";
pub(super) const OUTSIDE: &str = "outside";
pub(super) const PUT_BACK: &str = "put_back";

/// How a commit of outside changes is signed.
pub(in crate::engine) struct OutsideBy {
    pub actor: Actor,
    pub op: &'static str,
    pub trailers: Vec<(&'static str, String)>,
}

impl State {
    /// When the outside changes that wait are due in history.
    pub(in crate::engine) fn outside_due_at(&self) -> Option<u64> {
        let last = self.outside?;
        let first = self.outside_since.unwrap_or(last);
        let (quiet, most) = if self.guards.is_empty() {
            (QUIET_MS, OUTSIDE_MOST_MS)
        } else {
            (GUARD_QUIET_MS, GUARD_MOST_MS)
        };
        Some(last.saturating_add(quiet).min(first.saturating_add(most)))
    }
}

/// Whether the app puts back what an agent writes past the tools into this
/// file: what an agent may do is the person's to change, in the app. In the two files
/// of rules a person writes too, only KastenFlow's own part counts.
fn holds_the_agent(path: &str) -> bool {
    matches!(
        path,
        CONFIG_PATH
            | "AGENTS.md"
            | "CLAUDE.md"
            | ".claude/settings.json"
            | ".codex/config.toml"
            | ".codex/rules/kastenflow.rules"
    )
}

/// KastenFlow's part of a file of rules.
fn own_part(text: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(text);
    let from = text.find("<!-- kastenflow:begin")?;
    let to = text[from..].find("<!-- kastenflow:end -->")? + from;
    Some(text[from..to].to_owned())
}

impl Kasten {
    /// The sessions a change to the vault's own files may come from.
    fn guards_here(&self) -> Vec<GuardSession> {
        self.all_guards()
            .into_iter()
            // An agent in a copy of the vault does not work here.
            .filter(|s| s.live() && s.copy.is_none())
            .collect()
    }

    /// Who signs what changed outside: the agent at work when there is one.
    /// With several, none of them is blamed: the commit names them all. What
    /// is typed in a plain shell is the person's own, and only noted.
    pub(in crate::engine) fn who_outside(&self) -> OutsideBy {
        // One that works in a copy can still reach the vault by its whole path.
        let here: Vec<GuardSession> = self
            .all_guards()
            .into_iter()
            .filter(GuardSession::live)
            .collect();
        let agents: Vec<&GuardSession> = here.iter().filter(|s| s.is_agent()).collect();
        if let [one] = agents.as_slice()
            && one.copy.is_none()
        {
            return OutsideBy {
                actor: one.as_session().actor(),
                op: OUTSIDE,
                trailers: Vec::new(),
            };
        }
        let named: Vec<&str> = if agents.is_empty() {
            here.iter().map(|s| s.id.as_str()).collect()
        } else {
            agents.iter().map(|s| s.id.as_str()).collect()
        };
        OutsideBy {
            actor: Actor::Human,
            op: "external",
            trailers: if named.is_empty() {
                Vec::new()
            } else {
                vec![(DURING, named.join(" "))]
            },
        }
    }

    /// Puts back, as a new commit, what the newest outside changes took away
    /// and an agent may not: see `holds_the_agent`, deleted files, and files a
    /// rewritten history threw back to an older version.
    pub(in crate::engine) fn put_back_after(&self, history: &History) -> Result<()> {
        let agents: Vec<GuardSession> = self
            .guards_here()
            .into_iter()
            .filter(GuardSession::is_agent)
            .collect();
        let Some(oldest) = agents.first() else {
            return Ok(());
        };
        let left = history.guard_take_left();
        if left.is_some() {
            for session in &agents {
                self.change_guard_session(&session.id, |s| s.history_mended += 1)?;
            }
        }
        let by_git = history.made_with_git();
        let since = history.since(&oldest.before, 200)?;
        // What was looked at already is behind the last commit that puts back.
        for commit in since
            .iter()
            .take_while(|c| !looked_at(&oldest.put_back, &c.id))
        {
            let outside = commit.op.as_deref() == Some(OUTSIDE)
                || commit.summary.starts_with("external:")
                || by_git.contains(&commit.id);
            if outside && (!commit.merge || by_git.contains(&commit.id)) {
                self.put_back_one(
                    history,
                    &commit.id,
                    &commit.summary,
                    left.as_deref(),
                    &agents,
                )?;
            }
        }
        if let Some(newest) = since.first() {
            let seen = format!("{SEEN}{}", newest.id);
            self.change_guard_session(&oldest.id, |s| {
                s.put_back.retain(|p| !p.starts_with(SEEN));
                s.put_back.push(seen);
            })?;
        }
        Ok(())
    }

    fn put_back_one(
        &self,
        history: &History,
        commit: &str,
        summary: &str,
        left: Option<&str>,
        agents: &[GuardSession],
    ) -> Result<()> {
        let parent = format!("{commit}^");
        let touched = history.touched(commit)?;
        let mut paths = Vec::new();
        for touch in &touched {
            let was = touch.from.as_deref().unwrap_or(&touch.path);
            let held = holds_the_agent(was) && {
                let before = history.blob_at(&parent, was)?.unwrap_or_default();
                let after = history.blob_at(commit, was)?;
                let rules = was.ends_with(".md");
                !rules || own_part(&before) != after.as_deref().and_then(own_part)
            };
            let thrown_back = match left {
                Some(left) => history.same_at(commit, left, &touch.path)?,
                None => false,
            };
            let gone = touch.what == FileWhat::Deleted && !was.starts_with(".trash/");
            let times = |s: &GuardSession| s.put_back.iter().filter(|p| *p == was).count();
            let again = agents.iter().map(times).max().unwrap_or(0) < PUT_BACK_MOST;
            // A file that was not there before has nothing to go back to.
            let there = touch.what != FileWhat::Added;
            if there && (held || thrown_back || (gone && again)) {
                paths.push(was.to_owned());
            }
        }
        if paths.is_empty() {
            return Ok(());
        }
        let ids: Vec<&str> = agents.iter().map(|s| s.id.as_str()).collect();
        let mut trailers = vec![(DURING, ids.join(" "))];
        // All of the change went back: it reads as undone.
        if touched.len() == paths.len() {
            trailers.push(("Kasten-Undo", commit.to_owned()));
        }
        let many = if paths.len() == 1 { "file" } else { "files" };
        let who = shown(&agents[0].client);
        let message = format!("put back: {} {many} after {who} ({summary})", paths.len());
        let now = Instant::now().millis;
        self.apply_with(&Actor::Human, PUT_BACK, false, now, &trailers, |vault| {
            let mut done = Rollback::default();
            let mut written = Vec::new();
            let all = (|| -> Result<()> {
                for path in &paths {
                    let Some(bytes) = history.blob_at(&parent, path)? else {
                        continue;
                    };
                    let file = vault.tracked_file(path)?;
                    let current = crate::atomic::read_if_there(&file)?;
                    // Something newer than the change stands there: it stays.
                    if current != history.blob_at(commit, path)? {
                        continue;
                    }
                    done.write(&file, &bytes, current)?;
                    written.push(path.clone());
                }
                Ok(())
            })();
            if let Err(err) = all {
                done.put_back();
                return Err(err);
            }
            Ok(Change {
                value: (),
                paths: written,
                message,
            })
        })?;
        for session in agents {
            self.change_guard_session(&session.id, |s| s.put_back.extend(paths.iter().cloned()))?;
        }
        Ok(())
    }
}

/// Marks the newest commit that was looked at, in the list of what was put back.
const SEEN: &str = "seen ";

fn looked_at(put_back: &[String], commit: &str) -> bool {
    put_back
        .iter()
        .any(|p| p.strip_prefix(SEEN) == Some(commit))
}
