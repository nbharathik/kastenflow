//! Blocks of a page moved to a page of their own, or to the end of another:
//! the text moves with its bytes as they were, a link stands in its place,
//! and what points at it (links to a heading or a `^name`, comments on its
//! words) goes along. The whole is one change that Undo takes back at once;
//! if a step fails, the earlier ones are put back.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::annotations::read_sidecar;
use super::create::make_noted;
use super::execute::day_of;
use super::reshape::{all_or_nothing, ended_as, is_smart, put_body, relink, with_after};
use super::{Change, Kasten, base_hash};
use crate::comments::{self, Comments, Moved as MovedWords};
use crate::companions::COMMENTS;
use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::history::Actor;
use crate::links::redirect::{Sides, redirect};
use crate::links::{Directory, Place, relative};
use crate::note::{NoteFile, NoteMeta};
use crate::ops::{Kind, NewNote, eol_of};
use crate::pages::{
    BlockRef, CutOut, Page, along, heading_key, headings_at, kept_apart, names_at, renamed,
    starts_apart,
};
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

/// What of a page moves: neighbours in one place.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MoveWhat {
    /// Lines of the body (without frontmatter), from 0, both included.
    Lines { from: usize, to: usize },
    /// Blocks as they were read, by id and hash.
    Blocks(Vec<BlockRef>),
}

/// Where the blocks go.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(untagged)]
pub enum MoveTo {
    /// A new page: a sub-page of a page or a project, else one of its own.
    New { title: String },
    /// The end of the page at this path.
    Page { path: String },
}

/// What a move did.
#[derive(Debug, Clone, Serialize)]
pub struct MovedBlocks {
    /// The page the blocks left.
    pub note: NoteFile,
    /// The page they are in now.
    pub page: NoteMeta,
    /// Other notes whose links went along.
    pub relinked: Vec<String>,
    /// The one commit of the change; None when none was made.
    pub commit: Option<String>,
}

fn bad(message: String) -> Error {
    Error::Invalid(message)
}

/// Refuses a page whose text is not one to take from or add to.
fn open_page(note: &NoteFile) -> Result<()> {
    let title = &note.meta.title;
    if crate::vault::in_templates(&note.meta.path) {
        return Err(bad(format!(
            "“{title}” is a template, and blocks move between pages only"
        )));
    }
    if is_smart(note) {
        return Err(bad(format!(
            "“{title}” is a smart page, so blocks cannot be moved from it or to it"
        )));
    }
    Ok(())
}

/// The new page: inside a page or a project's page, and from anything else (a
/// journal day, a card) one of its own, in the note's project if it has one.
fn new_page(source: &NoteMeta, title: &str, now: Instant) -> Result<NewNote> {
    let title = title.trim();
    if title.is_empty() {
        return Err(bad("The new page needs a title".to_owned()));
    }
    let holds = matches!(source.kind.as_str(), "page" | "project");
    Ok(NewNote {
        kind: Kind::Page,
        title: title.to_owned(),
        date: day_of(now),
        project: source.project.clone().filter(|_| !holds),
        parent: holds.then(|| source.path.clone()),
        template: None,
        icon: None,
    })
}

fn cut_of(body: &str, eol: &'static str, what: &MoveWhat) -> Result<CutOut> {
    let page = Page::parse_as(body, eol);
    match what {
        MoveWhat::Lines { from, to } => page.cut_lines(*from, *to),
        MoveWhat::Blocks(refs) => page.cut_refs(refs),
    }
}

/// The headings and `^names` of `body` that stand in the cut, as links name
/// them. A link goes to the first of its name, so only that one counts.
fn moved_places(body: &str, cut: &CutOut) -> HashSet<String> {
    let names = names_at(body)
        .into_iter()
        .map(|(name, at)| (format!("^{}", name.to_lowercase()), at.start));
    let mut seen = HashSet::new();
    headings_at(body)
        .into_iter()
        .chain(names)
        .filter(|(key, _)| seen.insert(key.clone()))
        .filter(|(_, at)| (cut.start..cut.end).contains(at))
        .map(|(key, _)| key)
        .collect()
}

/// `link` between what stood before the cut and after it, with a blank line
/// round it, or as an item of the list the cut was in.
fn link_in_place(before: &str, after: &str, cut: &CutOut, link: &str, eol: &str) -> String {
    if let Some(marker) = &cut.marker {
        return format!("{before}{marker} {link}{after}");
    }
    let blank = |line: Option<&str>| line.is_none_or(|l| l.trim().is_empty());
    let above = if blank(before.lines().last()) {
        ""
    } else {
        eol
    };
    // `after` begins with the end of the cut's last line.
    let below = if blank(after.lines().nth(1)) { "" } else { eol };
    format!("{before}{above}{link}{below}{after}")
}

impl Kasten {
    /// Moves `what` of the page at `path` to `to`. With `base_hash`, the page
    /// must be as it was then; blocks are held to their own hashes.
    pub fn move_blocks(
        &self,
        actor: &Actor,
        path: &str,
        base_hash: Option<&str>,
        what: &MoveWhat,
        to: &MoveTo,
        now: Instant,
    ) -> Result<MovedBlocks> {
        let ((mut moved, target), commit) =
            self.apply_committing(actor, "move_blocks", false, now.millis, &[], |vault| {
                base_hash::require(vault, path, base_hash)?;
                all_or_nothing(|done| self.move_steps(vault, path, (what, to), now, done))
            })?;
        moved.commit = commit;
        self.remember(&moved.note.hash, &moved.note.text);
        self.remember(&target.hash, &target.text);
        Ok(moved)
    }

    fn move_steps(
        &self,
        vault: &Vault,
        path: &str,
        (what, to): (&MoveWhat, &MoveTo),
        now: Instant,
        done: &mut Rollback,
    ) -> Result<Change<(MovedBlocks, NoteFile)>> {
        let source = vault.read(path)?;
        open_page(&source)?;
        let body = split(&source.text).body;
        let eol = eol_of(&source.text);
        let cut = cut_of(body, eol, what)?;
        let notes = self.index().notes()?;
        let (target, made) = match to {
            MoveTo::New { title } => {
                let new = new_page(&source.meta, title, now)?;
                // The first sub-page may give the page its id.
                done.replaced(&vault.path_of(path)?, source.text.clone().into_bytes());
                (make_noted(vault, &new, now, done)?, true)
            }
            MoveTo::Page { path: other } => (vault.read(other)?, false),
        };
        if target.meta.path == path {
            return Err(bad(
                "These blocks are on that page already. Choose another page".to_owned(),
            ));
        }
        open_page(&target)?;
        let after: Vec<NoteMeta> = notes
            .iter()
            .cloned()
            .chain(made.then(|| target.meta.clone()))
            .collect();
        let (was, is) = (Directory::new(&notes), Directory::new(&after));
        let sides = Sides {
            before: &was,
            after: &is,
        };

        let (before, behind) = (&body[..cut.start], &body[cut.end..]);
        let there = split(&target.text).body;
        let (text, now_named) = renamed(&cut.text(body), there);
        let places = moved_places(body, &cut);
        let route = |note: &NoteMeta, heading: Option<&str>| {
            let heading = heading.filter(|_| note.path == path)?;
            let key = heading_key(heading);
            let new = key.strip_prefix('^').and_then(|name| now_named.get(name));
            let heading = new.map_or_else(|| heading.to_owned(), |name| format!("^{name}"));
            places
                .contains(&key)
                .then(|| (target.meta.path.clone(), Some(heading)))
        };
        let (here, goal) = (Place::of(&source.meta), Place::of(&target.meta));
        let followed = |text: &str, was: Place, now: Place| {
            redirect(text, &sides, was, now, &route).unwrap_or_else(|| text.to_owned())
        };

        // Footnotes whose words stay behind come along.
        let taken = cut.start..cut.end;
        let stays = vec![0..cut.start, cut.end..body.len()];
        let pieces = [Vec::from([taken]), stays];
        let notes = along(body, &pieces).come;
        let text = match notes[0].as_str() {
            "" => text,
            notes => with_after(&text, &ended_as(notes, eol), eol),
        };
        let (text, _) = kept_apart(&followed(&text, here, goal), there);
        let text = relative::from_new_place(&text, path, &target.meta.path, &|file| {
            vault.root().join(file).exists()
        });
        let goal_eol = eol_of(&target.text);
        let mut text = ended_as(&text, goal_eol);
        if !text.ends_with('\n') {
            text.push_str(goal_eol);
        }
        let grown = with_after(&followed(there, goal, goal), &text, goal_eol);
        if !starts_apart(&grown, grown.len() - text.len()) {
            return Err(bad(format!(
                "“{}” ends in the middle of a block, such as code that is not closed, so nothing can go under it. Nothing was moved",
                target.meta.title
            )));
        }

        let (name, alias) = is.target_for(&target.meta, here);
        let alias = alias.map(|a| format!("|{a}")).unwrap_or_default();
        let mut left = link_in_place(
            &followed(before, here, here),
            &followed(behind, here, here),
            &cut,
            &format!("[[{name}{alias}]]"),
            eol,
        );
        // And those the page still needs stay there too.
        if !notes[1].is_empty() {
            let kept = ended_as(&notes[1], eol);
            left = with_after(&left, &followed(&kept, here, here), eol);
        }

        let target = put_body(vault, &target, &grown, now, done)?;
        let note = put_body(vault, &vault.read(path)?, &left, now, done)?;
        let mut paths = vec![path.to_owned(), target.meta.path.clone()];
        let words = MovedWords {
            before,
            text: &body[cut.start..cut.end],
            after: behind,
        };
        let ends = (path, target.meta.path.as_str());
        paths.extend(carry_comments(vault, ends, &words, there, done)?);

        let titles: Vec<&str> = made
            .then_some(target.meta.title.as_str())
            .into_iter()
            .collect();
        let linking = self.linking_any(&[&source.meta], &titles)?;
        let besides = HashSet::from([path, target.meta.path.as_str()]);
        let relinked = relink(vault, &sides, &linking, &besides, &route, done)?;
        paths.extend(relinked.iter().cloned());
        let moved = MovedBlocks {
            note,
            page: target.meta.clone(),
            relinked,
            commit: None,
        };
        Ok(Change {
            message: format!(
                "move text: {} to {}",
                moved.note.meta.title, target.meta.title
            ),
            paths,
            value: (moved, target),
        })
    }

    /// Refuses when the page no longer has the blocks `refs` name, next to
    /// each other.
    pub(super) fn blocks_there(&self, path: &str, refs: &[BlockRef]) -> Result<()> {
        let note = self.vault.read(path)?;
        let what = MoveWhat::Blocks(refs.to_vec());
        cut_of(split(&note.text).body, eol_of(&note.text), &what).map(|_| ())
    }
}

/// Hands the comments on the moved words over to the other page's file; the
/// files written. When one of the two cannot be read, both stay as they are.
fn carry_comments(
    vault: &Vault,
    (from, to): (&str, &str),
    words: &MovedWords,
    there: &str,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let (from, to) = (comments::sidecar_of(from)?, comments::sidecar_of(to)?);
    let Some(held) = read_sidecar(vault, &from, COMMENTS)? else {
        return Ok(Vec::new());
    };
    let other = read_sidecar(vault, &to, COMMENTS)?;
    let theirs = other
        .as_deref()
        .map_or_else(|| Ok(Comments::new()), Comments::parse);
    let (Ok(mut ours), Ok(mut theirs)) = (Comments::parse(&held), theirs) else {
        return Ok(Vec::new());
    };
    let had = theirs.clone();
    if !ours.hand_over(&mut theirs, words, there) {
        return Ok(Vec::new());
    }
    let mut written = Vec::new();
    if theirs != had {
        let file = vault.file_of(&to, &[COMMENTS])?;
        let was = other.map(String::into_bytes);
        done.write(&file, theirs.to_text().as_bytes(), was)?;
        written.push(to);
    }
    let file = vault.file_of(&from, &[COMMENTS])?;
    done.write(&file, ours.to_text().as_bytes(), Some(held.into_bytes()))?;
    written.push(from);
    Ok(written)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_link_stands_alone_or_as_an_item() {
        let put = |body: &str, from: usize, to: usize| {
            let cut = Page::parse(body).cut_lines(from, to).unwrap();
            link_in_place(&body[..cut.start], &body[cut.end..], &cut, "[[P]]", "\n")
        };
        assert_eq!(put("a\n\nb\n\nc\n", 2, 2), "a\n\n[[P]]\n\nc\n");
        assert_eq!(put("a\n# H\nb\n", 1, 1), "a\n\n[[P]]\n\nb\n");
        assert_eq!(put("a", 0, 0), "[[P]]");
        assert_eq!(
            put("- a\n  1. b\n  2. c\n", 1, 1),
            "- a\n  1. [[P]]\n  2. c\n"
        );
    }

    #[test]
    fn only_the_first_place_of_a_name_moves_its_links() {
        let body = "# One\n\nx ^a\n\n# Two\n\n# One\n\ny ^a\n\nz ^b\n";
        let cut = Page::parse(body).cut_lines(4, 10).unwrap();
        let mut found: Vec<String> = moved_places(body, &cut).into_iter().collect();
        found.sort();
        assert_eq!(found, ["^b", "two"]);
    }
}
