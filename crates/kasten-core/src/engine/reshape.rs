//! Pages made one: the text moves with its bytes as they were, every link to
//! what moved goes along, and the whole is one change that Undo takes back at
//! once. If a step fails, the earlier ones are put back. (One page made
//! several is in split_up.rs.)

use std::collections::{HashMap, HashSet};

use serde::Serialize;

use super::edit::tags_text;
use super::merge_along::{Renamed, Sections, comments_along};
use super::reshape_agent::{merge_kinds, merge_shape};
use super::trashing::with_companions;
use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::frontmatter::{join, read_map, split};
use crate::history::Actor;
use crate::links::redirect::{Goes, Sides, redirect};
use crate::links::{Directory, Place, relative};
use crate::note::{NoteFile, NoteMeta};
use crate::ops::{Saved, eol_of, save_body};
use crate::pages::{kept_apart, renamed as names_apart, top_level};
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
    /// The one commit of the change; None when none was made.
    pub commit: Option<String>,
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

/// Whether the page runs code of its own and is not kept as text.
pub(super) fn is_smart(note: &NoteFile) -> bool {
    read_map(split(&note.text).prefix).is_ok_and(|keys| {
        keys.get("layout").and_then(|v| v.as_str()) == Some(crate::smart::SMART_LAYOUT)
    })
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

/// Saves `body` in the note, noting what the file held. When another program
/// wrote the file since it was read, the op stops and the file is left to it.
pub(super) fn put_body(
    vault: &Vault,
    note: &NoteFile,
    body: &str,
    now: Instant,
    done: &mut Rollback,
) -> Result<NoteFile> {
    let path = &note.meta.path;
    let file = vault.path_of(path)?;
    let saved = save_body(vault, path, body, &note.hash, now)?;
    match &saved {
        Saved::Conflict { copy, .. } => {
            // The copy holds only what is on the pages already.
            done.made(&vault.path_of(copy)?);
            return Err(Error::Invalid(format!(
                "“{}” changed meanwhile, so nothing was changed. Try again",
                note.meta.title
            )));
        }
        _ => done.replaced(&file, note.text.clone().into_bytes()),
    }
    Ok(saved.note().clone())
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
        let (mut merged, commit) =
            self.apply_committing(actor, "merge_notes", false, now.millis, &[], |vault| {
                all_or_nothing(|done| self.merge_steps(vault, into, from, now, done))
            })?;
        merged.commit = commit;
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
        merge_shape(into, from)?;
        let target = vault.read(into)?;
        let sources = from
            .iter()
            .map(|path| vault.read(path))
            .collect::<Result<Vec<_>>>()?;
        let notes = self.index().notes()?;
        merge_kinds(&notes, &target, &sources)?;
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
        // Names of blocks that are on the page already get another one.
        let mut named = own.to_owned();
        let mut texts = Vec::with_capacity(more.len());
        let mut names = HashMap::new();
        for source in &more {
            let (text, now_named) = names_apart(split(&source.text).body, &named);
            named = format!("{named}\n\n{text}");
            texts.push(text);
            names.insert(source.meta.path.as_str(), now_named);
        }
        let sections = Sections::new(
            into,
            own,
            more.iter().zip(&texts).map(|(s, text)| {
                let title = heading_words(&s.meta.title);
                (s.meta.path.as_str(), title, text.as_str())
            }),
        );
        let route = |note: &NoteMeta, heading: Option<&str>| {
            if copies.contains(note.path.as_str()) {
                return Some((into.to_owned(), heading.map(str::to_owned)));
            }
            let block = heading.and_then(|h| h.trim().strip_prefix('^'));
            let (Some(name), Some(new)) = (block, names.get(note.path.as_str())) else {
                return sections.route(note, heading);
            };
            let name = new
                .get(&name.to_ascii_lowercase())
                .map_or(name, String::as_str);
            Some((into.to_owned(), Some(format!("^{name}"))))
        };

        let eol = eol_of(&target.text);
        let mut body = redirect(own, &sides, here, here, &route).unwrap_or_else(|| own.to_owned());
        let tags: Vec<String> = sources.iter().flat_map(|s| tags_along(&s.meta)).collect();
        let mut renamed = Vec::with_capacity(sources.len());
        for copy in &same {
            let was = split(&copy.text).body;
            renamed.push((copy.meta.path.clone(), Renamed::new(was, &body)));
        }
        for (source, was) in more.iter().zip(&texts) {
            let text = redirect(was, &sides, Place::of(&source.meta), here, &route)
                .unwrap_or_else(|| was.to_owned());
            let (text, footnotes) = kept_apart(&text, &body);
            if !footnotes.is_empty() {
                sections.tell(new_marks(&source.meta.title, &footnotes));
            }
            // Its files are its own, on the new page too.
            let text = relative::from_new_place(&text, &source.meta.path, into, &|file| {
                vault.root().join(file).exists()
            });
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
                commit: None,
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
