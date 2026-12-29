//! The page a deck was made from, for the deck tools: read the way `read_note` reads it, so what an agent may not read
//! there it is not told of here either.

use std::sync::Mutex;

use kasten_core::Kasten;
use kasten_core::agent::ChangeSet;
use kasten_core::frontmatter::split;
use slides_core::agent::AgentPage;

use crate::tools::locked;

/// The page as it is now, with the staged changes of a chat on top when it has some. A page that was moved is found by
/// its id. `None` for one that is not there and for one that cannot be read alike.
pub(super) fn read(
    kasten: &Kasten,
    stage: Option<&Mutex<ChangeSet>>,
    path: &str,
    id: Option<&str>,
) -> Option<AgentPage> {
    let get = |path: &str| match stage {
        Some(set) => kasten.read_in(&locked(set), path),
        None => kasten.read(path),
    };
    let here = get(path)
        .ok()
        .filter(|note| id.is_none_or(|id| note.meta.id.as_deref().is_none_or(|own| own == id)));
    let note = here.or_else(|| {
        let moved = kasten.path_of_id(id?).ok()??;
        get(&moved).ok()
    })?;
    Some(AgentPage {
        title: note.meta.title.clone(),
        markdown: split(&note.text).body.to_owned(),
    })
}
