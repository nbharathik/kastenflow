//! Many highlights of a PDF in one change: the parts of a passage that runs
//! over pages, highlights put back after their removal, and quotes read again
//! from the PDF where words had been glued together at line ends.

use std::fs;

use super::bibliography::person_only;
use super::highlight_cards::quoted_before;
use super::source_notes::plain;
use super::sources::{check_source, read_sidecar, stem};
use super::{Change, Kasten};
use crate::companions::HIGHLIGHTS;
use crate::error::Result;
use crate::frontmatter::split;
use crate::history::Actor;
use crate::id::ulid_at;
use crate::rollback::Rollback;
use crate::sources::{
    Highlight, MAX_AT_ONCE, NewHighlight, ReadAgain, Removed, Sidecar, shortened, sidecar_of,
};
use crate::time::Instant;
use crate::vault::Vault;

/// `text` with the quotation of `old` saying `new`, when the page still has
/// exactly the line a highlight card is or was made with, once.
fn requoted(text: &str, old: &str, new: &str) -> Option<String> {
    let line = |quote: String| format!("> {quote}");
    requoted_as(text, &line(plain(old)), &line(plain(new)))
        .or_else(|| requoted_as(text, &line(quoted_before(old)), &line(plain(new))))
}

fn requoted_as(text: &str, was: &str, now: &str) -> Option<String> {
    let mut at = text.len() - split(text).body.len();
    let mut found = None;
    for line in text[at..].split_inclusive('\n') {
        if line.trim_end_matches(['\n', '\r']) == was {
            if found.is_some() {
                return None;
            }
            found = Some(at);
        }
        at += line.len();
    }
    let at = found.filter(|_| was != now)?;
    Some(format!("{}{now}{}", &text[..at], &text[at + was.len()..]))
}

impl Kasten {
    /// Adds `new` to `source` in one commit: all of them, or none when one
    /// cannot be kept. `linked` makes them the parts of one passage.
    pub fn add_highlights(
        &self,
        actor: &Actor,
        source: &str,
        new: &[NewHighlight],
        linked: bool,
        now: Instant,
    ) -> Result<Vec<Highlight>> {
        person_only(actor, "Adding many highlights")?;
        crate::sources::check_count(new.len())?;
        let Some(first) = new.first() else {
            check_source(&self.vault, source)?;
            return Ok(Vec::new());
        };
        self.edit_sidecar(actor, "add_highlights", source, now, |car, title| {
            let ids: Vec<String> = new.iter().map(|_| ulid_at(now.millis)).collect();
            let added = car.add_all(&ids, new, linked, &now.rfc3339())?;
            let what = if linked || new.len() == 1 {
                format!("“{}” in {title}", shortened(&first.text, 60, 50))
            } else {
                format!("{} added in {title}", new.len())
            };
            Ok((added, what))
        })
    }

    /// Remembers highlights that were taken out, for `put_back_highlights`.
    pub(super) fn keep_removed(&self, source: &str, removed: Vec<Removed>) {
        let mut state = self.state();
        let kept = &mut state.removed_highlights;
        kept.extend(removed.into_iter().map(|r| (source.to_owned(), r)));
        while kept.len() > MAX_AT_ONCE {
            kept.pop_front();
        }
    }

    /// Puts highlights that were just removed back into `source`, as they
    /// were: ids, comments, cards, and where they stood. Never over one that
    /// is there.
    pub fn put_back_highlights(
        &self,
        actor: &Actor,
        source: &str,
        highlights: &[Highlight],
        now: Instant,
    ) -> Result<()> {
        person_only(actor, "Putting highlights back")?;
        if highlights.is_empty() {
            return check_source(&self.vault, source);
        }
        // The newest first: one that was taken out twice is as it was last.
        let removed: Vec<Removed> = self
            .state()
            .removed_highlights
            .iter()
            .rev()
            .filter(|(from, r)| from == source && highlights.iter().any(|h| h.id == r.id()))
            .map(|(_, r)| r.clone())
            .collect();
        self.edit_sidecar(actor, "put_back_highlights", source, now, |car, title| {
            car.put_back(highlights, &removed)?;
            Ok(((), format!("put back in {title}")))
        })
    }

    /// Takes over quotes read again from the PDF: only where nothing but
    /// spaces and hyphens differs, and the comment, the colour and every other
    /// key stay. A highlight's card follows while it still has the old quote
    /// as it was written. One commit, or none when nothing changes. Returns
    /// every highlight.
    pub fn reread_highlights(
        &self,
        actor: &Actor,
        source: &str,
        texts: &[ReadAgain],
        now: Instant,
    ) -> Result<Vec<Highlight>> {
        person_only(actor, "Reading highlights again")?;
        self.apply(actor, "reread_highlights", false, now.millis, |vault| {
            check_source(vault, source)?;
            let Some(mut car) = read_sidecar(vault, source)? else {
                return Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: Vec::new(),
                });
            };
            let before = car.clone();
            let changed = car.reread(texts);
            if changed.is_empty() {
                return Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: car.highlights(),
                });
            }
            let mut done = Rollback::default();
            match self.write_reread(vault, source, (&before, &car), &changed, &mut done) {
                Ok(paths) => Ok(Change {
                    message: format!(
                        "highlight: spaces corrected in {}",
                        car.title().unwrap_or_else(|| stem(source))
                    ),
                    paths,
                    value: car.highlights(),
                }),
                Err(err) => {
                    done.put_back();
                    Err(err)
                }
            }
        })
        .and_then(|highlights| self.with_cards(highlights))
    }

    /// Writes the highlights file and the cards that follow; the paths written.
    fn write_reread(
        &self,
        vault: &Vault,
        source: &str,
        (before, after): (&Sidecar, &Sidecar),
        changed: &[String],
        done: &mut Rollback,
    ) -> Result<Vec<String>> {
        let rel = sidecar_of(source)?;
        let file = vault.file_of(&rel, &[HIGHLIGHTS])?;
        done.write(&file, after.to_text().as_bytes(), Some(fs::read(&file)?))?;
        let mut paths = vec![rel];
        for now in crate::sources::passages(&after.highlights()) {
            if !now.ids.iter().any(|id| changed.contains(id)) {
                continue;
            }
            let Some(card_id) = &now.highlight.card_id else {
                continue;
            };
            let (Some(was), Some(card)) = (
                before.passage(&now.highlight.id),
                self.index().by_id(card_id)?,
            ) else {
                continue;
            };
            // A card that cannot be read keeps the quote it has.
            let Ok(note) = vault.read(&card) else {
                continue;
            };
            if let Some(text) = requoted(&note.text, &was.highlight.text, &now.highlight.text) {
                let file = vault.path_of(&card)?;
                done.write(&file, text.as_bytes(), Some(note.text.into_bytes()))?;
                paths.push(card);
            }
        }
        Ok(paths)
    }
}

#[cfg(test)]
mod tests {
    use super::requoted;

    #[test]
    fn only_the_quote_as_it_was_written_is_corrected() {
        let card = "---\ntitle: a\n---\n\n> One.Two\r\n\nMine: One.Two\n";
        assert_eq!(
            requoted(card, "One.Two", "One. Two").as_deref(),
            Some("---\ntitle: a\n---\n\n> One. Two\r\n\nMine: One.Two\n")
        );
        assert_eq!(requoted("> One.Two!\n", "One.Two", "One. Two"), None);
        assert_eq!(
            requoted("> One.Two\n\n> One.Two\n", "One.Two", "One. Two"),
            None
        );
    }
}
