//! Where a new smart page is shown: the embed `smart_create` puts into another
//! page when it is given one (`into`). The embed is a block of its own, put
//! under a heading, after a block the agent names by its text, or at the end.
//! It is worked out against the page as it is now, by the same byte edits as
//! `edit_page`, so every other block and the whole frontmatter keep their
//! bytes, and a page changed since the agent read it keeps what was written.

use super::Kasten;
use super::agent_refusals::locked_for_agents;
use crate::error::{Error, Result};
use crate::frontmatter::{join, read_map, split};
use crate::links::{Directory, Place};
use crate::note::{NoteFile, NoteMeta};
use crate::ops::eol_of;
use crate::pages::{self, Block, BlockRef, Kind, Page, PageStep};
use crate::rollback::Rollback;
use crate::smart::SMART_LAYOUT;
use crate::vault::Vault;

fn invalid(why: impl Into<String>) -> Error {
    Error::Invalid(why.into())
}

fn plain(text: &str) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// The one block `after` names: the heading with that text, else the block
/// that holds it. Several, or none, is refused: a guess could land anywhere.
fn block_named<'a>(body: &str, page: &'a Page, after: &str) -> Result<&'a Block> {
    let wanted = plain(after.trim().trim_start_matches('#'));
    if wanted.is_empty() {
        return Err(invalid(
            "after is empty: give a heading of the page or some of its text, or leave it out for the end of the page",
        ));
    }
    let headings: Vec<&Block> = page
        .blocks
        .iter()
        .filter(|b| b.kind == Kind::Heading && plain(b.text.trim_start_matches('#')) == wanted)
        .collect();
    let found = if headings.is_empty() {
        let text = plain(after);
        page.blocks
            .iter()
            .filter(|b| !matches!(b.kind, Kind::Toggle | Kind::Columns | Kind::Column))
            .filter(|b| {
                let (start, end) = page.range_of(b);
                plain(&body[start..end]).contains(&text)
            })
            .collect()
    } else {
        headings
    };
    match found.as_slice() {
        [one] => Ok(one),
        [] => Err(invalid(format!(
            "The page to put it in has no heading or text “{}”, so nothing was made. Read the page again, or leave after out to put it at the end",
            after.trim()
        ))),
        many => Err(invalid(format!(
            "“{}” is in the page to put it in {} times, so nothing was made. Give more of the text around the place",
            after.trim(),
            many.len()
        ))),
    }
}

/// The text of a whole page with `![[target]]` put on a line of its own: under
/// the heading or after the block `after` names, else at the end.
fn with_embed(text: &str, target: &str, after: Option<&str>) -> Result<String> {
    let parts = split(text);
    let page = Page::parse(parts.body);
    let place = match after {
        Some(after) => Some(block_named(parts.body, &page, after)?),
        None => page.blocks.iter().rfind(|b| b.depth == 0),
    };
    let Some(block) = place else {
        // Nothing written in the page yet: its blank lines stay above.
        let eol = eol_of(text);
        let gap = if parts.body.is_empty() || parts.body.ends_with('\n') {
            ""
        } else {
            eol
        };
        let body = format!("{}{gap}![[{target}]]{eol}", parts.body);
        return Ok(join(parts.prefix, &body, eol));
    };
    let step = PageStep::Embed {
        after: BlockRef {
            block: block.id.clone(),
            hash: block.hash.clone(),
        },
        target: target.to_owned(),
        view: None,
    };
    Ok(pages::edit_text(text, &[step])?.0)
}

/// Whether the page's text is not what is shown, so an embed in it is not seen.
fn is_smart(note: &NoteFile) -> bool {
    read_map(split(&note.text).prefix)
        .is_ok_and(|keys| keys.get("layout").and_then(|v| v.as_str()) == Some(SMART_LAYOUT))
}

/// Refuses a page no embed may go into: locked for agents, a smart page
/// itself, or a file that is not a page of its own.
fn check_target(note: &NoteFile) -> Result<()> {
    if locked_for_agents(note) {
        return Err(invalid(format!(
            "“{}” is locked (or its header cannot be read), so nothing can be put in it. Ask the owner to unlock it, or make the smart page without into",
            note.meta.title
        )));
    }
    if is_smart(note) {
        return Err(invalid(format!(
            "“{}” is a smart page itself: its code is shown in place of its text, so a block put in its text would not be seen",
            note.meta.title
        )));
    }
    Ok(())
}

impl Kasten {
    /// What no mode lifts for the page a new smart page is shown in: it must
    /// be a page agents may write, and have the place `after` names.
    pub(super) fn show_refusals(&self, into: &str, after: Option<&str>) -> Result<()> {
        if !crate::note_name::is_note(into) {
            return Err(invalid(format!(
                "{into} is not a page or card, so a smart page cannot be shown in it"
            )));
        }
        // Hidden folders and templates are refused by the form of the path,
        // before anything is read.
        self.writable(into)?;
        if crate::companions::in_folder(into) {
            return Err(invalid(format!(
                "{into} is inside a smart page's folder, so nothing can be put in it"
            )));
        }
        let note = self.vault.read(into)?;
        check_target(&note)?;
        with_embed(&note.text, "page", after).map(|_| ())
    }

    /// Puts the embed of `made` into the page at `into` and notes it in
    /// `done`. The page is read here, under the write lock.
    pub(super) fn show_in(
        &self,
        vault: &Vault,
        made: &NoteMeta,
        (into, after): (&str, Option<&str>),
        done: &mut Rollback,
    ) -> Result<()> {
        let file = vault.path_of(into)?;
        let before = std::fs::read(&file)?;
        let note = vault.read(into)?;
        check_target(&note)?;
        let notes = self.index().notes()?;
        let directory = Directory::new(
            notes
                .iter()
                .filter(|n| n.path != made.path)
                .chain(std::iter::once(made)),
        );
        // Its title when that finds it, else its path: never another page of
        // the same name.
        let (target, _) = directory.target_for(made, Place::of(&note.meta));
        let text = with_embed(&note.text, &target, after)?;
        done.write(&file, text.as_bytes(), Some(before))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_embed_has_a_line_of_its_own_and_every_other_byte_stays() {
        let text =
            "---\ntitle: Trip\nodd:   kept\n---\n# Trip\nplain\n\n## Plan\n\n- a\n- b\n\nEnd";
        assert_eq!(
            with_embed(text, "New", None).unwrap(),
            format!("{text}\n\n![[New]]")
        );
        assert_eq!(
            with_embed(text, "New", Some("## plan")).unwrap(),
            text.replace("## Plan\n\n", "## Plan\n\n![[New]]\n\n")
        );
        assert_eq!(
            with_embed(text, "New", Some("- b")).unwrap(),
            text.replace("- b\n\n", "- b\n\n![[New]]\n\n")
        );
        // A block that touches the next one gets a blank line on both sides.
        assert_eq!(
            with_embed(text, "New", Some("Trip")).unwrap(),
            text.replace("# Trip\n", "# Trip\n\n![[New]]\n\n")
        );
    }

    #[test]
    fn line_ends_are_the_pages_own_and_an_empty_page_works() {
        assert_eq!(
            with_embed("A\r\n\r\nB\r\n", "New", Some("A")).unwrap(),
            "A\r\n\r\n![[New]]\r\n\r\nB\r\n"
        );
        assert_eq!(with_embed("", "New", None).unwrap(), "![[New]]\n");
        assert_eq!(
            with_embed("---\ntitle: T\n---", "New", None).unwrap(),
            "---\ntitle: T\n---\n![[New]]\n"
        );
    }

    #[test]
    fn a_place_that_is_not_there_once_is_refused() {
        let text = "One\n\nOne more\n\n```\nopen\n";
        for after in ["Two", "one", " ", "#"] {
            assert!(with_embed(text, "New", Some(after)).is_err(), "{after}");
        }
        // Text after a fence that stays open would be code, not a block.
        assert!(with_embed(text, "New", None).is_err());
    }
}
