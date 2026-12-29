//! Moving a deck into a project or the library, as one change that one undo
//! takes back. The deck keeps its id, the scripts saved beside it, and its
//! versions: the entry says where the deck was, and history reads on from
//! there (history/moved.rs).

use serde::Serialize;

use super::{Change, Kasten};
use crate::deck;
use crate::error::{Error, Result};
use crate::history::{Actor, MOVED_FROM};
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

/// What moving a deck did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeckMoved {
    /// Where the deck is now.
    pub path: String,
    /// Every file that moved, old and new path: the deck first, then its
    /// scripts. Empty when it was there already.
    pub moves: Vec<(String, String)>,
    /// The pages and boards whose links were rewritten.
    pub relinked: Vec<String>,
    /// The commit it made, to undo it with; None if nothing moved or the vault
    /// keeps no history.
    pub commit: Option<String>,
}

/// The move and every link after it, all or nothing. `last` is the step after
/// them all: what fails there puts back everything too.
fn moved(
    vault: &Vault,
    path: &str,
    project: Option<&str>,
    last: impl FnOnce() -> Result<()>,
) -> Result<DeckMoved> {
    let bare = deck::has_unique_name(vault, path);
    let mut done = Rollback::default();
    let result = (|| -> Result<DeckMoved> {
        let (to, moves) = deck::move_deck_with(vault, path, project, &mut done)?;
        let mut relinked = Vec::new();
        if !moves.is_empty() {
            relinked = crate::diagrams::relink_pages(vault, path, &to, bare, &mut done)?;
            relinked.extend(crate::board::relink_boards_with(vault, &moves, &mut done)?);
            relinked.extend(deck::readdress(vault, path, &to, &mut done)?);
            relinked.sort();
            relinked.dedup();
        }
        last()?;
        Ok(DeckMoved {
            path: to,
            moves,
            relinked,
            commit: None,
        })
    })();
    if result.is_err() {
        done.put_back();
    }
    result
}

impl Kasten {
    /// Moves the deck at `path` into `project` or, with None, the library. It
    /// takes the next free name when its own is taken there; links, embeds and
    /// board cards that named it follow.
    pub fn move_deck(
        &self,
        actor: &Actor,
        path: &str,
        project: Option<&str>,
        now: Instant,
    ) -> Result<DeckMoved> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Moving a deck is for a person to do in the app".to_owned(),
            ));
        }
        let from = [(MOVED_FROM, path.to_owned())];
        let (deck, commit) =
            self.apply_committing(actor, "move_deck", false, now.millis, &from, |vault| {
                let deck = moved(vault, path, project, || Ok(()))?;
                let title = deck::title_at(vault, &deck.path);
                Ok(Change {
                    message: super::deck_agent::one_line(&format!(
                        "move: {title} to {}",
                        project.unwrap_or("library")
                    )),
                    paths: deck
                        .moves
                        .iter()
                        .flat_map(|(old, new)| [old.clone(), new.clone()])
                        .chain(deck.relinked.iter().cloned())
                        .collect(),
                    value: deck,
                })
            })?;
        Ok(DeckMoved { commit, ..deck })
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use super::*;

    fn write(root: &Path, path: &str, text: &str) {
        let file = root.join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    /// Every file and folder under `dir`, with the bytes of each file.
    fn all(dir: &Path) -> Vec<(String, Option<Vec<u8>>)> {
        let mut out = Vec::new();
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path.to_string_lossy().into_owned();
            if path.is_dir() {
                out.push((name, None));
                out.extend(all(&path));
            } else {
                out.push((name, Some(fs::read(&path).unwrap())));
            }
        }
        out.sort();
        out
    }

    #[test]
    fn a_failure_after_every_step_leaves_the_vault_byte_for_byte_as_it_was() {
        let dir = std::env::temp_dir().join(format!(
            "kasten-deck-move-{}",
            crate::ulid_at(Instant::now().millis)
        ));
        write(&dir, "projects/trip/_project.md", "---\ntitle: Trip\n---\n");
        write(&dir, "library/talk.deck", "{\"title\":\"Talk\"}\n");
        write(&dir, "library/talk.scripts/plot.js", "1;\r\n");
        write(
            &dir,
            "library/page.md",
            "\u{feff}See ![[library/talk.deck]]\r\nand [it](kasten:deck/library/talk.deck).\r\n",
        );
        write(
            &dir,
            "library/plan.canvas",
            r#"{"nodes":[{"id":"n","type":"file","file":"library/talk.deck","x":0,"y":0,"width":9,"height":9}],"edges":[]}"#,
        );
        #[cfg(unix)]
        let dir = crate::local_paths::resolve_root(&dir).unwrap();
        let vault = Vault::open(&dir).unwrap();
        let before = all(&dir);

        let mut reached = false;
        let result = moved(&vault, "library/talk.deck", Some("trip"), || {
            // Everything was done by now, so everything has to be put back.
            reached = dir
                .join("projects/trip/decks/talk.scripts/plot.js")
                .is_file()
                && !dir.join("library/talk.deck").exists()
                && all(&dir) != before;
            Err(Error::Invalid("the disk is full".to_owned()))
        });

        assert!(result.is_err() && reached);
        assert!(all(&dir) == before, "a file or a folder is not as it was");
        fs::remove_dir_all(&dir).unwrap();
    }
}
