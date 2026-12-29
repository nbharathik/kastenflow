//! The last look at an agent's change: once its files are written and before
//! they are committed or anyone is told. An op is weighed by what it asks for
//! (`decide`), but what it does can reach further: a rename rewrites the links
//! in other pages, a template can come out as a skill once its title is filled
//! in, a page takes its sub-pages along. So what was really touched is weighed
//! once more. When a person should have been asked, the files go back as they
//! were and the op waits for review like any other.

use super::Kasten;
use super::boards::project_of;
use crate::agent::Session;
use crate::config_keys::AgentMode;
use crate::history::Actor;
use crate::policy::Commit;
use crate::time::Instant;
use crate::underway::{Was, touched};

const SKILL: &str = "This changes a skill too. A skill is an instruction for every assistant, so a change to one waits for you";
const STRICTER: &str = "This also changes pages where changes wait for your review";

/// The op being made: whose, and how it was let through.
#[derive(Debug, Clone)]
pub(super) struct Looked {
    session: Session,
    how: Commit,
    now: Instant,
}

/// While it lives, the changes of one session get the last look.
pub(super) struct LookScope<'a>(&'a Kasten);

impl Drop for LookScope<'_> {
    fn drop(&mut self) {
        self.0.state().looked_at = None;
    }
}

/// Whether `path` is something a person writes in, not one of the vault's own files.
fn is_content(path: &str) -> bool {
    !path.starts_with('.')
        && (crate::note_name::is_note(path)
            || [".canvas", ".deck", ".tex", ".mmd", ".drawio"]
                .iter()
                .any(|end| path.ends_with(end)))
}

impl Kasten {
    /// From here on the changes of `session`, let through as `how`, get the last look.
    pub(super) fn look_scope(&self, session: &Session, how: Commit, now: Instant) -> LookScope<'_> {
        let mut state = self.state();
        state.held_back = None;
        state.looked_at = Some(Looked {
            session: session.clone(),
            how,
            now,
        });
        LookScope(self)
    }

    /// Why the change just written must wait for the person after all; none for one
    /// that may stay, and for one a person made or accepted.
    pub(super) fn last_look(&self, actor: &Actor) -> Option<String> {
        let looked = self.state().looked_at.clone()?;
        if actor.session() != Some(looked.session.id.as_str()) {
            return None;
        }
        let touched = touched();
        if touched.iter().any(|(_, was, is)| was.skill != is.skill) {
            return Some(SKILL.to_owned());
        }
        let projects: Vec<Option<String>> = touched
            .iter()
            .filter(|(path, was, _)| was.there && is_content(path))
            .map(|(path, _, _): &(String, Was, Was)| project_of(path))
            .collect();
        if projects.is_empty() {
            return None;
        }
        let waits = match self.mode_for(&looked.session, &projects, looked.now) {
            AgentMode::Review => true,
            // Alone it would have waited, and only Autonomous let it through.
            AgentMode::Balanced => looked.how.auto_accepted,
            AgentMode::Autonomous => false,
        };
        waits.then(|| STRICTER.to_owned())
    }

    /// The reason the last op was taken back for, once.
    pub(super) fn why_held_back(&self) -> Option<String> {
        self.state().held_back.take()
    }
}
