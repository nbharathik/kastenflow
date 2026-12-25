//! A session several runs of an agent share. The app starts a command-line
//! agent anew for each message of a chat, and a terminal agent runs `kasten`
//! once for each tool: whoever starts them gives them one session's id, so
//! the limits count all of it and one undo takes all of it back.

use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten};

/// Whether `id` is the kind of id a session has.
pub fn is_session_id(id: &str) -> bool {
    id.len() == 26
        && id
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
}

/// The session `id` as `client` goes on with it. A session that another agent
/// wrote in is not for the taking (its undo would then run unasked): the
/// client gets one of its own beside it, the same one each time, so a chat that
/// began with another model is not a new session at every message.
pub fn session_of(kasten: &Kasten, client: &str, id: Option<&str>) -> Session {
    let fresh = Session::named(client, Instant::now());
    let Some(id) = id.filter(|id| is_session_id(id)) else {
        return fresh;
    };
    let Ok(all) = kasten.sessions(usize::MAX) else {
        return fresh;
    };
    let others = |id: &str| all.iter().any(|s| s.id == id && s.client != fresh.client);
    let beside = Session::id_beside(id, &fresh.client);
    match [id, &beside].into_iter().find(|id| !others(id)) {
        Some(id) => Session {
            id: id.to_owned(),
            ..fresh
        },
        None => fresh,
    }
}
