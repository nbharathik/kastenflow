//! The highlights of every page in one list, and one that was taken off put
//! back as it was.

use super::highlights::read_highlights;
use crate::companions::{self, HIGHLIGHTS};
use crate::engine::Kasten;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::sources::shortened;
use crate::text_highlights::{PageHighlights, TextHighlight};
use crate::time::Instant;

impl Kasten {
    /// Every page that has highlights, by title, with the address it was kept
    /// from; one whose highlights file cannot be read says why. The vault is
    /// looked through for the files, so only pages that have one are read.
    /// Pages in the trash, templates and a PDF's own file are not among them.
    pub fn all_text_highlights(&self) -> Result<Vec<PageHighlights>> {
        let mut out = Vec::new();
        for file in self.vault.files_among(&[HIGHLIGHTS])? {
            let Some(path) = companions::note_of(&file.path) else {
                continue;
            };
            if crate::vault::in_templates(&path)
                || companions::pdf_owns_highlights(&self.vault, &path)
            {
                continue;
            }
            // A stray file: its page is gone, which the vault check tells.
            let Ok(page) = self.vault.read(&path) else {
                continue;
            };
            let (highlights, problem) = match read_highlights(&self.vault, &path) {
                Ok(kept) => (self.with_text_cards(kept.highlights())?, None),
                Err(err) => {
                    let why = err.to_string();
                    let why = why.trim_start_matches("Not a text highlights file: ");
                    let told = format!("The highlights file {} cannot be read: {why}", file.path);
                    (Vec::new(), Some(told))
                }
            };
            if highlights.is_empty() && problem.is_none() {
                continue;
            }
            let recorded = || Some(page.meta.props.get("url")?.as_str()?.trim().to_owned());
            out.push(PageHighlights {
                url: crate::clip::front_url(&page.text)
                    .or_else(recorded)
                    .filter(|url| !url.is_empty()),
                id: page.meta.id,
                title: page.meta.title,
                highlights,
                problem,
                path,
            });
        }
        out.sort_by_cached_key(|page| (page.title.to_lowercase(), page.path.clone()));
        Ok(out)
    }

    /// Puts back a highlight that was just taken off the page at `note`, with
    /// its id, comment and card. One that is there already stays as it is.
    pub fn put_back_text_highlight(
        &self,
        actor: &Actor,
        note: &str,
        highlight: &TextHighlight,
        now: Instant,
    ) -> Result<()> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Only a person puts back a highlight that was removed".to_owned(),
            ));
        }
        let op = "put_back_text_highlight";
        self.edit_highlights(actor, op, note, now, |file, title| {
            let quote = shortened(&highlight.anchor.quote, 60, 50);
            let message = file
                .put_back(highlight)?
                .then(|| format!("highlight: put back “{quote}” on {title}"));
            Ok(((), message))
        })
    }
}
