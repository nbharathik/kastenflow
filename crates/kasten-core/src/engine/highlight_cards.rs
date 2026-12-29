//! Highlight cards: a card in the inbox with a
//! highlight's quote, its comment and a link back to the spot, made
//! together with its sidecar entry in one commit. The highlight is one in a
//! PDF, or one on a page kept from the web.

use super::annotations::highlights::read_highlights;
use super::create::make_noted;
use super::source_notes::plain;
use super::sources::{check_source, read_sidecar, stem, write_sidecar};
use super::{Change, Kasten};
use crate::atomic::write_atomic;
use crate::companions::{self, HIGHLIGHTS};
use crate::error::{Error, Result};
use crate::frontmatter::{join, set_key_raw, split, yaml_flow_scalar};
use crate::history::Actor;
use crate::import::link_path;
use crate::links::{Directory, Place};
use crate::note::{NoteFile, NoteMeta};
use crate::ops::{self, Kind, NewNote, eol_of};
use crate::rollback::Rollback;
use crate::sources::{Highlight, one_line, shortened};
use crate::text_highlights::{self, TextHighlight};
use crate::time::Instant;
use crate::vault::Vault;

/// A highlight card's title: the quote, shortened, without the characters
/// that would break a link to it.
fn card_title(text: &str) -> String {
    let title = shortened(&text.replace(['[', ']', '|', '#'], " "), 60, 50);
    if title.is_empty() {
        "Highlight".to_owned()
    } else {
        title
    }
}

/// The quote as cards were first written with it, before every mark in it was
/// escaped: a card made then is still found by this line.
pub(super) fn quoted_before(text: &str) -> String {
    let line = one_line(text).replace("[[", "\\[[");
    let starts_block = line.starts_with(['#', '>', '-', '+', '*', '='])
        || line.split_once(['.', ')']).is_some_and(|(n, _)| {
            !n.is_empty() && n.len() <= 9 && n.chars().all(|c| c.is_ascii_digit())
        });
    if starts_block {
        format!("\\{line}")
    } else {
        line
    }
}

/// The card's body: the quote, the comment, and a link back to the spot,
/// relative to the card's folder as links to files are.
fn card_body(h: &Highlight, title: &str, source: &str, card: &str, eol: &str) -> String {
    let mut parts = vec![format!("> {}", plain(&h.text))];
    if let Some(comment) = h
        .comment
        .as_deref()
        .map(str::trim)
        .filter(|c| !c.is_empty())
    {
        parts.push(comment.replace("\r\n", "\n").replace('\n', eol));
    }
    let up = "../".repeat(card.matches('/').count());
    let target = format!("{up}{}", link_path(source));
    let label = title.replace('[', "\\[").replace(']', "\\]");
    parts.push(format!(
        "[{label}, page {}]({target}#page={}&highlight={})",
        h.page, h.page, h.id
    ));
    format!("{}{eol}", parts.join(&format!("{eol}{eol}")))
}

/// A new card in the inbox for a highlight of `text`.
fn new_card(text: &str, date: &str) -> NewNote {
    NewNote {
        kind: Kind::Highlight,
        title: card_title(text),
        date: date.to_owned(),
        project: None,
        parent: None,
        template: None,
        icon: None,
    }
}

/// The body of a card for a highlight on a page: the quote, the comment, and
/// a link to the page (`[[target|shown]]`), which renames and moves keep.
fn text_card_body(h: &TextHighlight, link: &(String, Option<String>), eol: &str) -> String {
    let mut parts = vec![format!("> {}", plain(&h.anchor.quote))];
    if let Some(comment) = h
        .comment
        .as_deref()
        .map(str::trim)
        .filter(|c| !c.is_empty())
    {
        parts.push(comment.replace("\r\n", "\n").replace('\n', eol));
    }
    let (target, shown) = link;
    parts.push(match shown {
        Some(shown) => format!("From [[{target}|{shown}]]"),
        None => format!("From [[{target}]]"),
    });
    format!("{}{eol}", parts.join(&format!("{eol}{eol}")))
}

impl Kasten {
    /// The card of highlight `id` on the page at `note`, as `highlight_card`
    /// makes one: the quote, the comment and a link to the page, with
    /// `source: {file, highlight, note}` in its frontmatter, where `note` is
    /// the page's id, which finds it after a rename or a move. A card already
    /// made is returned as it is; the page itself is never changed.
    pub fn text_highlight_card(
        &self,
        actor: &Actor,
        note: &str,
        id: &str,
        date: &str,
        now: Instant,
    ) -> Result<NoteFile> {
        self.apply(actor, "text_highlight_card", false, now.millis, |vault| {
            let page = self.annotated(actor, note)?;
            let missing = || Error::Invalid(format!("No highlight {id} on this page"));
            if companions::pdf_owns_highlights(vault, note) {
                return Err(missing());
            }
            let mut file = read_highlights(vault, note)?;
            let h = file
                .highlights()
                .into_iter()
                .find(|h| h.id == id)
                .ok_or_else(missing)?;
            if let Some(card) = match &h.card_id {
                Some(card_id) => self.index().by_id(card_id)?,
                None => None,
            } {
                return Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: vault.read(&card)?,
                });
            }
            let mut done = Rollback::default();
            let made = (|| {
                let (card, mut paths) =
                    self.write_text_card(vault, &page, &h, date, now, &mut done)?;
                let card_id = card
                    .meta
                    .id
                    .as_deref()
                    .ok_or_else(|| Error::Invalid("The new card has no id".into()))?;
                file.set_card(id, card_id)?;
                let rel = text_highlights::sidecar_of(note)?;
                let sidecar = vault.file_of(&rel, &[HIGHLIGHTS])?;
                let before = std::fs::read(&sidecar)?;
                done.write(&sidecar, file.to_text().as_bytes(), Some(before))?;
                paths.push(rel);
                Ok(Change {
                    message: format!("create: {}", card.meta.title),
                    paths,
                    value: card,
                })
            })();
            if made.is_err() {
                done.put_back();
            }
            made
        })
    }

    /// Writes the card of `h`, and gives it with every path that changed.
    fn write_text_card(
        &self,
        vault: &Vault,
        page: &NoteFile,
        h: &TextHighlight,
        date: &str,
        now: Instant,
        done: &mut Rollback,
    ) -> Result<(NoteFile, Vec<String>)> {
        let blank = make_noted(vault, &new_card(&h.anchor.quote, date), now, done)?;
        let path = blank.meta.path.clone();
        let eol = eol_of(&blank.text);
        let mut from = format!(
            "{{file: {}, highlight: {}",
            yaml_flow_scalar(&page.meta.path),
            h.id
        );
        if let Some(id) = &page.meta.id {
            from.push_str(&format!(", note: {}", yaml_flow_scalar(id)));
        }
        from.push('}');
        let prefix = set_key_raw(split(&blank.text).prefix, "source", Some(&from), eol);
        // The page by its title, or by its path where another has the title.
        let mut notes: Vec<NoteMeta> = self.index().notes()?;
        notes.push(blank.meta.clone());
        let link = Directory::new(&notes).target_for(&page.meta, Place::of(&blank.meta));
        let body = text_card_body(h, &link, eol);
        let before = Some(blank.text.into_bytes());
        let text = join(&prefix, &body, eol);
        done.write(&vault.path_of(&path)?, text.as_bytes(), before)?;
        let card = vault.read(&path)?;
        let mut paths = vec![path];
        paths.extend(self.keep_for_new_with(vault, &card.meta, done)?);
        Ok((card, paths))
    }

    /// The highlight card of highlight `id`: a card of `type: highlight` in
    /// the inbox with the quote, the comment and a link back, and
    /// `source: {file, page, highlight}` in its frontmatter, made with its
    /// sidecar entry in one commit. A card already made is returned as it is.
    pub fn highlight_card(
        &self,
        actor: &Actor,
        source: &str,
        id: &str,
        date: &str,
        now: Instant,
    ) -> Result<NoteFile> {
        self.apply(actor, "highlight_card", false, now.millis, |vault| {
            check_source(vault, source)?;
            let missing = || Error::Invalid(format!("No highlight {id} in this source"));
            let mut sidecar = read_sidecar(vault, source)?.ok_or_else(missing)?;
            // One over several pages gives one card, with all its words and
            // the way back to where it starts.
            let h = sidecar.passage(id).ok_or_else(missing)?.highlight;
            if let Some(card) = match &h.card_id {
                Some(card_id) => self.index().by_id(card_id)?,
                None => None,
            } {
                return Ok(Change {
                    message: String::new(),
                    paths: vec![],
                    value: vault.read(&card)?,
                });
            }
            let created = ops::create_note(vault, &new_card(&h.text, date), now)?;
            let path = created.meta.path.clone();
            let parts = split(&created.text);
            let eol = eol_of(&created.text);
            let from = format!(
                "{{file: {}, page: {}, highlight: {}}}",
                yaml_flow_scalar(source),
                h.page,
                h.id
            );
            let prefix = set_key_raw(parts.prefix, "source", Some(&from), eol);
            let title = sidecar.title().unwrap_or_else(|| stem(source)).to_owned();
            let body = card_body(&h, &title, source, &path, eol);
            write_atomic(&vault.path_of(&path)?, join(&prefix, &body, eol).as_bytes())?;
            let note = vault.read(&path)?;
            let card_id = note
                .meta
                .id
                .clone()
                .ok_or_else(|| Error::Invalid("The new card has no id".into()))?;
            sidecar.set_card(id, &card_id)?;
            let car = write_sidecar(vault, source, &sidecar)?;
            Ok(Change {
                message: format!("create: {}", note.meta.title),
                paths: vec![path, car],
                value: note,
            })
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_quote_reads_on_its_card_as_it_was_printed() {
        assert_eq!(plain("1. First"), "1\\. First");
        assert_eq!(plain("p* < 0.05 and q*"), "p\\* \\< 0.05 and q\\*");
        assert_eq!(
            plain("$x_1$ ~~or~~ #one"),
            "\\$x\\_1\\$ \\~\\~or\\~\\~ \\#one"
        );
    }

    #[test]
    fn titles_leave_out_link_characters() {
        assert_eq!(
            card_title("[1] Vaswani | et al. #ml"),
            "1 Vaswani et al. ml"
        );
        assert_eq!(card_title("[]|#"), "Highlight");
    }
}
