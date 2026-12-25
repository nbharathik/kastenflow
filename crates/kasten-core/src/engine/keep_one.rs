//! Keeping one of two versions of a file: the page and the copy that Get
//! latest, a save or a sync app left beside it (copies.rs). The other one goes
//! to the trash, so both can still be had, and Undo takes the choice back.

use std::path::Path;

use super::ops::title_of;
use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::rollback::Rollback;
use crate::time::Instant;

/// The endings of what can be kept this way: the files the app shows.
const KINDS: [&str; 3] = [".md", ".canvas", ".deck"];

/// The text of the copy at `copy` before and after it is made the page it
/// takes the place of (clashes.rs). None when nothing changes, or when one of
/// them is no text.
fn as_the_original(copy: &Path, original: &Path, path: &str) -> Option<(String, String)> {
    let text = crate::note_text::read(copy).ok()?;
    let there = crate::note_text::read(original).ok()?;
    let now = crate::clashes::as_the_original(&text, &there, path);
    (now != text).then_some((text, now))
}

impl Kasten {
    /// Puts the copy at `copy` in the place of `original`, which goes to the
    /// trash; links lead to it as before. Comments and highlights stay beside
    /// the page. Keeping the original is `trash` of the copy. Returns the entry
    /// that holds the choice, to take it back; none without a history.
    pub fn keep_copy(
        &self,
        actor: &Actor,
        copy: &str,
        original: &str,
        now: Instant,
    ) -> Result<Option<String>> {
        let made_from = crate::copies::named(copy, crate::copies::this_computer())
            .is_some_and(|named| named.original == original);
        if !made_from {
            return Err(Error::Invalid(format!("{copy} is no copy of {original}")));
        }
        let run = |vault: &crate::vault::Vault| {
            let from = vault.file_of(copy, &KINDS)?;
            let place = vault.file_of(original, &KINDS)?;
            for (path, file) in [(copy, &from), (original, &place)] {
                if !file.is_file() {
                    return Err(Error::NotFound(path.to_owned()));
                }
            }
            let title = title_of(vault, original);
            let text = if crate::note_name::is_note(original) {
                as_the_original(&from, &place, original)
            } else {
                None
            };
            let mut done = Rollback::default();
            let steps = crate::trash::trash_with_folders(
                vault,
                &[original.to_owned()],
                &[],
                now,
                &|_, _| Ok(()),
                &mut done,
            )
            .and_then(|stamp| {
                done.rename(&from, &place)?;
                if let Some((before, now)) = text {
                    done.write(&place, now.as_bytes(), Some(before.into_bytes()))?;
                }
                Ok(stamp)
            });
            let stamp = match steps {
                Ok(stamp) => stamp,
                Err(err) => {
                    done.put_back();
                    return Err(err);
                }
            };
            Ok(Change {
                message: format!("keep copy: {title}"),
                paths: vec![
                    copy.to_owned(),
                    original.to_owned(),
                    format!("{stamp}/{original}"),
                ],
                value: (),
            })
        };
        self.apply_committing(actor, "keep_copy", false, now.millis, &[], run)
            .map(|((), commit)| commit)
    }
}
