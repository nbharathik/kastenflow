//! Moving a deck to another folder: the file and the scripts folder beside it
//! go together, and the links that name the deck follow. Every step is noted
//! in a `Rollback`, so the op that asked puts all of it back when a later step
//! fails.

use std::fs;

use super::scripts::carry_scripts;
use super::templates::is_template;
use crate::error::{Error, Result};
use crate::ops::{free_file, kind_folder};
use crate::rollback::Rollback;
use crate::vault::Vault;

const EXT: &str = ".deck";

/// Every file that moved, as its (old, new) path: the deck first.
pub(crate) type Moves = Vec<(String, String)>;

/// Moves the deck at `path` to `project` (a folder under `projects/`) or, with
/// None, to the library, keeping its file's name where it is free. A deck that
/// is there already moves nothing.
pub(crate) fn move_deck_with(
    vault: &Vault,
    path: &str,
    project: Option<&str>,
    done: &mut Rollback,
) -> Result<(String, Moves)> {
    let file = vault.file_of(path, &[EXT])?;
    if !file.is_file() {
        return Err(Error::NotFound(path.to_owned()));
    }
    if is_template(path) {
        return Err(Error::Invalid(
            "A slide template stays in the vault's templates folder".to_owned(),
        ));
    }
    let to = kind_folder(vault, project, "decks")?;
    let (folder, name) = path.rsplit_once('/').unwrap_or(("", path));
    if folder == to {
        return Ok((path.to_owned(), Vec::new()));
    }
    let target = free_file(vault, &to, name.strip_suffix(EXT).unwrap_or(name), EXT);
    let mut moves = vec![(path.to_owned(), target.clone())];
    done.rename(&file, &vault.file_of(&target, &[EXT])?)?;
    moves.extend(carry_scripts(vault, path, &target, done)?);
    Ok((target, moves))
}

/// Whether no other deck has the file name of the one at `path`, so a link
/// that names it by its file name alone cannot mean another.
pub(crate) fn has_unique_name(vault: &Vault, path: &str) -> bool {
    let name = |path: &str| path.rsplit('/').next().unwrap_or(path).to_lowercase();
    let wanted = name(path);
    vault
        .files(EXT)
        .is_ok_and(|all| all.iter().filter(|f| name(&f.path) == wanted).count() <= 1)
}

/// A path as the app writes it in a `kasten:` address (`encodePath` in
/// app/src/lib/kasten-links.ts).
fn encoded(path: &str) -> String {
    path.bytes()
        .map(|b| match b {
            b'/' | b'-' | b'_' | b'.' | b'~' => char::from(b).to_string(),
            _ if b.is_ascii_alphanumeric() => char::from(b).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// `text` with the whole address `old` written as `new`: not where a longer name goes
/// on after it (`talk.deck.bak`) or before it.
fn swapped(text: &str, old: &str, new: &str) -> String {
    let goes_on = |c: char| c.is_alphanumeric() || matches!(c, '-' | '_');
    let mut out = String::with_capacity(text.len());
    let mut copied = 0;
    for (start, _) in text.match_indices(old) {
        let end = start + old.len();
        let mut after = text[end..].chars();
        let longer = match after.next() {
            None => false,
            Some('.') => after.next().is_some_and(char::is_alphanumeric),
            Some(c) => goes_on(c) || c == '%',
        };
        let inside = text[..start].chars().next_back().is_some_and(goes_on);
        if longer || inside {
            continue;
        }
        out.push_str(&text[copied..start]);
        out.push_str(new);
        copied = end;
    }
    out.push_str(&text[copied..]);
    out
}

/// `text` with every `kasten:deck/` address of the deck at `old` naming `new`.
fn readdressed(text: &str, old: &str, new: &str) -> String {
    let address = |path: &str| format!("kasten:deck/{path}");
    let to = address(&encoded(new));
    let out = swapped(text, &address(&encoded(old)), &to);
    swapped(&out, &address(old), &to)
}

/// Rewrites the `kasten:deck/` addresses in every page and board that named
/// the deck at `old`, which is now at `new`. Returns the files written, each
/// noted in `done`.
pub(crate) fn readdress(
    vault: &Vault,
    old: &str,
    new: &str,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let mut written = Vec::new();
    for file in vault.files_among(&[".md", ".canvas"])? {
        let Ok(full) = vault.file_of(&file.path, &[".md", ".canvas"]) else {
            continue;
        };
        let Ok(text) = fs::read_to_string(&full) else {
            continue;
        };
        if !text.contains("kasten:deck/") {
            continue;
        }
        let after = readdressed(&text, old, new);
        if after != text {
            done.write(&full, after.as_bytes(), Some(text.into_bytes()))?;
            written.push(file.path);
        }
    }
    Ok(written)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_follows_as_the_app_writes_it_and_no_other_one_does() {
        let (old, new) = ("library/My talk.deck", "projects/trip/decks/My talk.deck");
        assert_eq!(
            readdressed(
                "[a](kasten:deck/library/My%20talk.deck?slide=s1) [b](kasten:deck/library/My%20talk.deck.bak) [c](kasten:deck/d-1)",
                old,
                new
            ),
            "[a](kasten:deck/projects/trip/decks/My%20talk.deck?slide=s1) [b](kasten:deck/library/My%20talk.deck.bak) [c](kasten:deck/d-1)"
        );
    }
}
