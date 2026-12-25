//! Two pages made one, and one page made several: the text moves with its
//! bytes as they were, every link to what moved goes along, and the whole is
//! one change that Undo takes back at once. If a step fails, the earlier ones
//! are put back.

use std::collections::{HashMap, HashSet};
use std::ops::Range;

use serde::Serialize;

use super::create::{finished_text, make_noted};
use super::edit::tags_text;
use super::execute::day_of;
use super::reshape_agent::{merge_kinds, merge_shape};
use super::trashing::with_companions;
use super::{Change, Kasten};
use crate::error::{Error, Result};
use crate::frontmatter::{join, read_map, split};
use crate::history::Actor;
use crate::links::redirect::{Goes, Sides, redirect};
use crate::links::{Directory, Place, labels, relative};
use crate::note::{NoteFile, NoteMeta};
use crate::ops::{Kind, NewNote, Saved, eol_of, save_body};
use crate::pages::{Cut, cuts, heading_key, headings_at, names_at, renamed, top_level};
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

/// What a merge did.
#[derive(Debug, Clone, Serialize)]
pub struct Merged {
    pub note: NoteFile,
    /// Where the merged pages are now, in the trash.
    pub trashed: Vec<String>,
    /// The notes whose links were moved along.
    pub relinked: Vec<String>,
    /// The one commit of the change; None when none was made.
    pub commit: Option<String>,
}

/// What a split did.
#[derive(Debug, Clone, Serialize)]
pub struct SplitUp {
    #[serde(skip)]
    pub note: NoteFile,
    /// The new pages, in the order of their headings.
    #[serde(skip)]
    pub pages: Vec<NoteMeta>,
    pub relinked: Vec<String>,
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
    /// them go to their section, their tags are added, boards that showed
    /// them show `into`.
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
        let titles: HashMap<&str, String> = sources
            .iter()
            .map(|s| (s.meta.path.as_str(), heading_words(&s.meta.title)))
            .collect();
        let own = split(&target.text).body;
        // Names of blocks that are on the page already get another one.
        let mut named = own.to_owned();
        let mut texts = Vec::with_capacity(sources.len());
        let mut names = HashMap::new();
        for source in &sources {
            let (text, now_named) = renamed(split(&source.text).body, &named);
            named = format!("{named}\n\n{text}");
            texts.push(text);
            names.insert(source.meta.path.as_str(), now_named);
        }
        let route = |note: &NoteMeta, heading: Option<&str>| {
            let title = titles.get(note.path.as_str())?;
            let new = heading.and_then(|h| {
                let name = h.trim().strip_prefix('^')?.to_ascii_lowercase();
                names[note.path.as_str()].get(&name)
            });
            let heading = match (new, heading) {
                (Some(new), _) => format!("^{new}"),
                (None, heading) => heading.map_or_else(|| title.clone(), str::to_owned),
            };
            Some((into.to_owned(), Some(heading)))
        };

        let eol = eol_of(&target.text);
        let here = Place::of(&target.meta);
        let mut body = redirect(own, &sides, here, here, &route).unwrap_or_else(|| own.to_owned());
        let mut tags = Vec::new();
        for (source, text) in sources.iter().zip(&texts) {
            let text = redirect(text, &sides, Place::of(&source.meta), here, &route)
                .unwrap_or_else(|| text.to_owned());
            // Footnotes and files are the source's own, on the new page too.
            let text = labels::apart(&text, &body);
            let text = relative::from_new_place(&text, &source.meta.path, into, &|file| {
                vault.root().join(file).exists()
            });
            // One above the source's own headings, so they stay under it.
            let level = top_level(&text).map_or(2, |top| top.saturating_sub(1).max(1));
            let marks = "#".repeat(usize::from(level));
            let title = &titles[source.meta.path.as_str()];
            let text = ended_as(text.trim_start_matches(['\n', '\r']), eol);
            let section = format!("{marks} {title}{eol}{eol}{text}");
            body = with_after(&body, &section, eol);
            tags.extend(source.meta.tags.iter().cloned());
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
                commit: None,
            },
        })
    }

    /// Makes a sub-page of each section of the page (those under `headings`,
    /// or every one at `level`); the page keeps a link in each one's place,
    /// and links to those headings go to the new pages.
    pub fn split_page(
        &self,
        actor: &Actor,
        path: &str,
        headings: &[String],
        level: Option<u8>,
        now: Instant,
    ) -> Result<SplitUp> {
        let done = self.apply(actor, "split_page", false, now.millis, |vault| {
            all_or_nothing(|done| self.split_steps(vault, path, (headings, level), now, done))
        })?;
        self.remember(&done.note.hash, &done.note.text);
        Ok(done)
    }

    fn split_steps(
        &self,
        vault: &Vault,
        path: &str,
        (headings, level): (&[String], Option<u8>),
        now: Instant,
        done: &mut Rollback,
    ) -> Result<Change<SplitUp>> {
        let page = vault.read(path)?;
        let body = split(&page.text).body;
        let eol = eol_of(&page.text);
        let cuts = cuts(body, headings, level)?;
        let notes = self.index().notes()?;
        // The first sub-page may give the page its id.
        done.replaced(&vault.path_of(path)?, page.text.clone().into_bytes());
        let mut made = Vec::with_capacity(cuts.len());
        for cut in &cuts {
            made.push(make_noted(vault, &under(path, cut, now), now, done)?);
        }
        let after: Vec<NoteMeta> = notes
            .iter()
            .cloned()
            .chain(made.iter().map(|n| n.meta.clone()))
            .collect();
        let (was, is) = (Directory::new(&notes), Directory::new(&after));
        let sides = Sides {
            before: &was,
            after: &is,
        };
        let moved = moved_headings(body, &cuts);
        let route = |note: &NoteMeta, heading: Option<&str>| {
            if note.path != path {
                return None;
            }
            let heading = heading?;
            let index = *moved.get(&heading_key(heading))?;
            let itself = heading_key(&cuts[index].heading) == heading_key(heading);
            Some((
                made[index].meta.path.clone(),
                (!itself).then(|| heading.to_owned()),
            ))
        };
        let here = Place::of(&page.meta);
        let followed = |text: &str, now: Place| {
            redirect(text, &sides, here, now, &route).unwrap_or_else(|| text.to_owned())
        };
        let without = |whole: &Range<usize>| [&body[..whole.start], &body[whole.end..]].concat();

        let mut left = String::with_capacity(body.len());
        let mut at = 0;
        for (cut, new) in cuts.iter().zip(&made) {
            left.push_str(&followed(&body[at..cut.whole.start], here));
            let (target, alias) = is.target_for(&new.meta, here);
            let alias = alias.map(|a| format!("|{a}")).unwrap_or_default();
            left.push_str(&format!("[[{target}{alias}]]{eol}"));
            if cut.whole.end < body.len() {
                left.push_str(eol);
            }
            at = cut.whole.end;

            // A footnote whose words stand in another section comes along.
            let text = labels::with_missing(&body[cut.under.clone()], &without(&cut.whole), eol);
            let text = followed(&text, Place::of(&new.meta));
            let text = text.trim_start_matches(['\n', '\r']);
            let whole = finished_text(&new.text, text, &[], None)?;
            crate::atomic::write_atomic(&vault.path_of(&new.meta.path)?, whole.as_bytes())?;
        }
        left.push_str(&followed(&body[at..], here));
        let gone: Vec<&str> = cuts.iter().map(|c| &body[c.under.clone()]).collect();
        let stay = cuts.iter().rev().fold(body.to_owned(), |mut text, cut| {
            text.replace_range(cut.whole.clone(), "");
            text
        });
        let kept = labels::missing(&stay, &gone.concat(), eol);
        if !kept.is_empty() {
            left = with_after(&left, &followed(&kept, here), eol);
        }
        let note = put_body(vault, &vault.read(path)?, &left, now, done)?;

        let titles: Vec<&str> = cuts.iter().map(|c| c.title.as_str()).collect();
        let linking = self.linking_any(&[&page.meta], &titles)?;
        let besides: HashSet<&str> = HashSet::from([path]);
        let relinked = relink(vault, &sides, &linking, &besides, &route, done)?;
        let pages: Vec<NoteMeta> = made
            .iter()
            .map(|new| vault.read(&new.meta.path).map(|n| n.meta))
            .collect::<Result<_>>()?;
        let mut paths = vec![path.to_owned()];
        paths.extend(pages.iter().map(|p| p.path.clone()));
        paths.extend(relinked.iter().cloned());
        Ok(Change {
            message: format!("split: {} into {} pages", note.meta.title, pages.len()),
            paths,
            value: SplitUp {
                note,
                pages,
                relinked,
            },
        })
    }

    /// The sections a split of the page would make pages of.
    pub fn split_sections(
        &self,
        path: &str,
        headings: &[String],
        level: Option<u8>,
    ) -> Result<Vec<Cut>> {
        cuts(split(&self.vault.read(path)?.text).body, headings, level)
    }
}

/// The new page a section becomes.
fn under(path: &str, cut: &Cut, now: Instant) -> NewNote {
    NewNote {
        kind: Kind::Page,
        title: cut.title.clone(),
        date: day_of(now),
        project: None,
        parent: Some(path.to_owned()),
        template: None,
        icon: None,
    }
}

/// Which cut each heading and `^name` of `body` goes with, for those that move. A link
/// goes to the first heading with its words, so only the first counts.
fn moved_headings(body: &str, cuts: &[Cut]) -> HashMap<String, usize> {
    let mut seen = HashSet::new();
    let mut out = HashMap::new();
    let names = names_at(body)
        .into_iter()
        .map(|(name, at)| (format!("^{}", name.to_lowercase()), at.start));
    for (key, start) in headings_at(body).into_iter().chain(names) {
        if !seen.insert(key.clone()) {
            continue;
        }
        if let Some(index) = cuts.iter().position(|c| c.whole.contains(&start)) {
            out.insert(key, index);
        }
    }
    out
}
