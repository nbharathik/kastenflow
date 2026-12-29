//! Going on with a conversation the CLI no longer has. The CLI deletes old
//! conversations itself, so a saved id can name nothing; it then exits before
//! its first event, and only an event ever replaces the saved id. The turn
//! forgets the id and runs once more without it.

use super::Agent;
use super::drive::Outcome;
use super::sessions::Sessions;
use crate::chat::turn::Ending;

/// Whether the turn ended because the CLI has no such conversation: an early
/// exit (nothing said, no `init` came) whose error names a conversation or
/// session that is not found. The words differ between versions, so they are
/// matched loosely; a network fault or a sign-in problem is not this.
pub fn conversation_gone(outcome: &Outcome) -> bool {
    if outcome.session.is_some() || !outcome.text.trim().is_empty() {
        return false;
    }
    let Ending::Error {
        message, detail, ..
    } = &outcome.ending
    else {
        return false;
    };
    // The CLI's own words are behind the plain ones, or are the message itself.
    let said = detail.as_deref().unwrap_or(message).to_lowercase();
    let names = said.contains("conversation") || said.contains("session");
    let missing = [
        "not found",
        "no such",
        "does not exist",
        "doesn't exist",
        "could not find",
        "couldn't find",
        "unknown",
        "no longer exists",
    ]
    .iter()
    .any(|w| said.contains(w));
    said.contains("no conversation found") || (names && missing)
}

/// Runs the turn with `once` (given the id to resume, if one is saved) and
/// keeps the id the CLI gives. When the saved conversation is gone, forgets
/// it, says so with `say`, and runs once more without an id: never more than
/// twice.
pub fn go_on(
    sessions: &Sessions,
    chat: &str,
    agent: Agent,
    mut once: impl FnMut(Option<&str>) -> Outcome,
    say: impl FnOnce(&str),
) -> Outcome {
    let saved = sessions.get(chat, agent);
    let mut outcome = once(saved.as_deref());
    if saved.is_some() && conversation_gone(&outcome) {
        sessions.forget(chat);
        say(&format!(
            "{} no longer has this conversation, so it starts a new one.",
            agent.label()
        ));
        outcome = once(None);
    }
    if let Some(id) = &outcome.session {
        sessions.set(chat, agent, id);
    }
    outcome
}
