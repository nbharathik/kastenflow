//! Pages made one: the text moves with its bytes as they were, every link to
//! what moved goes along, and the whole is one change that Undo takes back at
//! once. If a step fails, the earlier ones are put back. (One page made
//! several is in split_up.rs.)

use std::collections::HashSet;

use serde::Serialize;

use super::edit::tags_text;
use super::merge_along::{Renamed, Sections, comments_along};
use super::trashing::with_companions;
use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::frontmatter::{join, split};
use crate::history::Actor;
use crate::links::redirect::{Goes, Sides, redirect};
use crate::links::{Directory, Place};
use crate::note::{NoteFile, NoteMeta};
use crate::ops::{eol_of, save_body};
use crate::pages::{kept_apart, top_level};
use crate::rollback::Rollback;
use crate::skills::{Skill, is_skill_tag};
use crate::time::Instant;
use crate::vault::Vault;

/// What a merge did.
#[derive(Debug, Clone, Serialize)]
pub struct Merged {
    #[serde(skip)]
    pub note: NoteFile,
    /// Where the merged pages are now, in the trash.
    pub trashed: Vec<String>,
    /// The notes whose links were moved along.
    pub relinked: Vec<String>,
    /// How many comments came along.
    pub comments: usize,
    /// What reads otherwise than before: links that go to a page's section
    /// and not to the heading they name, footnotes with another number.
    pub warnings: Vec<String>,
}

/// Runs the steps of an op; when one fails, those before it are put back.
pub(super) fn all_or_nothing<T>(steps: impl FnOnce(&mut Rollback) -> Result<T>) -> Result<T> {
    let mut done = Rollback::default();
    let result = steps(&mut done);
    if result.is_err() {
        done.put_back();
    }
    result
}

/// `text` with its lines ended as the page it goes into ends them.
pub(super) fn ended_as(text: &str, eol: &str) -> String {
    let plain = text.replace("\r\n", "\n");
    if eol == "\n" {
        plain
    } else {
        plain.replace('\n', eol)
    }
}

/// `body` and then `section`, a blank line between them.
pub(super) fn with_after(body: &str, section: &str, eol: &str) -> String {
    let kept = body.trim_end_matches(['\n', '\r']);
    if kept.is_empty() {
        section.to_owned()
    } else {
        format!("{kept}{eol}{eol}{section}")
    }
}

/// A title as a heading: one line.
fn heading_words(title: &str) -> String {
    title.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Whether the text of `source` is, word for word, the text `own` of the page
/// at `here`, once its links lead from there to where they led.
fn says_the_same(sides: &Sides, own: &str, here: Place, source: &NoteFile) -> bool {
    let text = split(&source.text).body;
    let moved = redirect(text, sides, Place::of(&source.meta), here, &|_, _| None);
    let plain = |text: &str| ended_as(text, "\n").trim().to_owned();
    plain(moved.as_deref().unwrap_or(text)) == plain(own)
}

/// Saves `body` in the note, noting what the file held.
pub(super) fn put_body(
    vault: &Vault,
    note: &NoteFile,
    body: &str,
    now: Instant,
    done: &mut Rollback,
) -> Result<NoteFile> {
    let path = &note.meta.path;
    done.replaced(&vault.path_of(path)?, note.text.clone().into_bytes());
    Ok(save_body(vault, path, body, &note.hash, now)?
        .note()
        .clone())
}

/// Rewrites the links in the notes at `paths`, all but those in `besides`.
pub(super) fn relink(
    vault: &Vault,
    sides: &Sides,
    paths: &[String],
    besides: &HashSet<&str>,
    route: &dyn Fn(&NoteMeta, Option<&str>) -> Option<Goes>,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let mut written = Vec::new();
    for path in paths {
        if besides.contains(path.as_str()) || crate::vault::in_templates(path) {
            continue;
        }
        let note = vault.read(path)?;
        // An automation runs only as the person last looked at it.
        if note.meta.kind == crate::note::AUTOMATION {
            continue;
        }
        let parts = split(&note.text);
        let place = Place::of(&note.meta);
        if let Some(body) = redirect(parts.body, sides, place, place, route) {
            let text = join(parts.prefix, &body, eol_of(&note.text));
            done.write(
                &vault.path_of(path)?,
                text.as_bytes(),
                Some(note.text.clone().into_bytes()),
            )?;
            written.push(path.clone());
        }
    }
    Ok(written)
}

impl Kasten {
    /// Puts the text of the notes at `from` at the end of `into`, each under
    /// a heading with its title, and moves those notes to the trash. Links to
    /// them go to their section, their tags and comments are added, boards
    /// that showed them show `into`, and a footnote whose mark is taken gets
    /// another one.
    pub fn merge_notes(
        &self,
        actor: &Actor,
        into: &str,
        from: &[String],
        now: Instant,
    ) -> Result<Merged> {
        let merged = self.apply(actor, "merge_notes", false, now.millis, |vault| {
            all_or_nothing(|done| self.merge_steps(vault, into, from, now, done))
        })?;
        self.remember(&merged.note.hash, &merged.note.text);
        Ok(merged)
    }

    fn merge_steps(
        &self,
        vault: &Vault,
        into: &str,
        from: &[String],
        now: Instant,
        done: &mut Rollback,
    ) -> Result<Change<Merged>> {
        let target = vault.read(into)?;
        let sources = from
            .iter()
            .map(|path| vault.read(path))
            .collect::<Result<Vec<_>>>()?;
        let notes = self.index().notes()?;
        let after: Vec<NoteMeta> = notes
            .iter()
            .filter(|n| !from.contains(&n.path))
            .cloned()
            .collect();
        let (was, is) = (Directory::new(&notes), Directory::new(&after));
        let sides = Sides {
            before: &was,
            after: &is,
        };
        let own = split(&target.text).body;
        let here = Place::of(&target.meta);
        // A second copy of the page adds nothing: its text is not put in again.
        let (same, more): (Vec<&NoteFile>, Vec<&NoteFile>) = sources
            .iter()
            .partition(|s| says_the_same(&sides, own, here, s));
        let copies: HashSet<&str> = same.iter().map(|s| s.meta.path.as_str()).collect();
        let sections = Sections::new(
            into,
            own,
            more.iter().map(|s| {
                let title = heading_words(&s.meta.title);
                (s.meta.path.as_str(), title, split(&s.text).body)
            }),
        );
        let route = |note: &NoteMeta, heading: Option<&str>| {
            if copies.contains(note.path.as_str()) {
                return Some((into.to_owned(), heading.map(str::to_owned)));
            }
            sections.route(note, heading)
        };

        let eol = eol_of(&target.text);
        let mut body = redirect(own, &sides, here, here, &route).unwrap_or_else(|| own.to_owned());
        let tags: Vec<String> = sources.iter().flat_map(|s| tags_along(&s.meta)).collect();
        let mut renamed = Vec::with_capacity(sources.len());
        for copy in &same {
            let was = split(&copy.text).body;
            renamed.push((copy.meta.path.clone(), Renamed::new(was, &body)));
        }
        for source in &more {
            let was = split(&source.text).body;
            let text = redirect(was, &sides, Place::of(&source.meta), here, &route)
                .unwrap_or_else(|| was.to_owned());
            let (text, footnotes) = kept_apart(&text, &body);
            if !footnotes.is_empty() {
                sections.tell(new_marks(&source.meta.title, &footnotes));
            }
            // One above the source's own headings, so they stay under it.
            let level = top_level(&text).map_or(2, |top| top.saturating_sub(1).max(1));
            let marks = "#".repeat(usize::from(level));
            let path = &source.meta.path;
            let title = sections.heading(path);
            let text = ended_as(text.trim_start_matches(['\n', '\r']), eol);
            let section = format!("{marks} {title}{eol}{eol}{text}");
            body = with_after(&body, &section, eol);
            renamed.push((path.clone(), Renamed::new(was, &body)));
        }

        let file = vault.path_of(into)?;
        done.replaced(&file, target.text.clone().into_bytes());
        if let Some(tagged) = tags_text(&target.text, &tags, &[], now)? {
            crate::atomic::write_atomic(&file, tagged.as_bytes())?;
        }
        let note = put_body(vault, &vault.read(into)?, &body, now, done)?;

        let metas: Vec<&NoteMeta> = sources.iter().map(|s| &s.meta).collect();
        let linking = self.linking_any(&metas, &[])?;
        let mut besides: HashSet<&str> = from.iter().map(String::as_str).collect();
        besides.insert(into);
        let relinked = relink(vault, &sides, &linking, &besides, &route, done)?;
        let shown: Vec<(String, String)> = from
            .iter()
            .map(|path| (path.clone(), into.to_owned()))
            .collect();
        let mut paths = vec![into.to_owned()];
        paths.extend(relinked.iter().cloned());
        paths.extend(crate::board::relink_boards_with(vault, &shown, done)?);
        let comments = comments_along(vault, into, &renamed, now, done)?;
        if comments > 0 {
            paths.push(crate::comments::sidecar_of(into)?);
        }

        let (files, folders) = with_companions(vault, from);
        let stamp =
            crate::trash::trash_with_folders(vault, &files, &folders, now, &|_, _| Ok(()), done)?;
        paths.extend(files.iter().cloned());
        paths.extend(files.iter().map(|path| format!("{stamp}/{path}")));
        let what = match sources.as_slice() {
            [only] => only.meta.title.clone(),
            many => format!("{} pages", many.len()),
        };
        Ok(Change {
            message: format!("merge: {what} into {}", note.meta.title),
            paths,
            value: Merged {
                note,
                trashed: from.iter().map(|path| format!("{stamp}/{path}")).collect(),
                relinked,
                comments,
                warnings: sections.told(),
            },
        })
    }
}

/// The tags a page brings into the one it is merged into. A skill that is switched off leaves its tag behind: its
/// Status does not come along, so the tag alone would switch it on.
fn tags_along(source: &NoteMeta) -> Vec<String> {
    let off = !Skill::of(source).active;
    let comes = |tag: &&String| !(off && is_skill_tag(tag));
    source.tags.iter().filter(comes).cloned().collect()
}

/// Says that footnotes of a merged page have other marks now.
fn new_marks(title: &str, footnotes: &[(String, String)]) -> String {
    const SOME: usize = 10;
    let mut pairs: Vec<String> = footnotes
        .iter()
        .take(SOME)
        .map(|(was, is)| format!("[^{was}] is [^{is}]"))
        .collect();
    if footnotes.len() > SOME {
        pairs.push(format!("and {} more", footnotes.len() - SOME));
    }
    format!(
        "Footnotes of “{title}” have a new mark, as the page had one of the same name: {}",
        pairs.join(", ")
    )
}

/// Refuses a merge of nothing, of a page into itself, or of too many pages.
pub(super) fn merge_shape(into: &str, from: &[String]) -> Result<()> {
    const MOST: usize = 20;
    let bad = |message: String| Err(Error::Invalid(message));
    if from.is_empty() {
        return bad("Name at least one page to merge into this one".to_owned());
    }
    if from.len() > MOST {
        return bad(format!("One merge takes at most {MOST} pages"));
    }
    if from.iter().any(|path| path == into) {
        return bad("A page cannot be merged into itself".to_owned());
    }
    let mut seen = HashSet::new();
    match from.iter().find(|path| !seen.insert(path.as_str())) {
        Some(twice) => bad(format!("{twice} is named twice")),
        None => Ok(()),
    }
}
