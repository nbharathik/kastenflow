//! One page made several: a section becomes a sub-page, with its bytes as they
//! were, and links and footnotes go along. One change, which Undo takes back
//! at once.

use std::collections::{HashMap, HashSet};
use std::ops::Range;

use serde::Serialize;

use super::create::{finished_text, make_noted};
use super::execute::day_of;
use super::reshape::{all_or_nothing, ended_as, put_body, relink, with_after};
use super::{Change, Kasten};
use crate::error::Result;
use crate::frontmatter::split;
use crate::history::Actor;
use crate::links::redirect::{Sides, redirect};
use crate::links::{Directory, Place};
use crate::note::{NoteFile, NoteMeta};
use crate::ops::{Kind, NewNote, eol_of};
use crate::pages::{Cut, along, cuts, heading_key, headings_at, names_at};
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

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

impl Kasten {
    /// Makes a sub-page of each section of the page (those under `headings`,
    /// or every one at `level`); the page keeps a link in each one's place,
    /// links to those headings go to the new pages, and footnotes go along
    /// with their marks.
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
        let followed =
            |text: String, now: Place| redirect(&text, &sides, here, now, &route).unwrap_or(text);
        // A footnote's text, or a link's address, goes where its marks are.
        let mut pieces: Vec<Vec<Range<usize>>> =
            cuts.iter().map(|cut| vec![cut.under.clone()]).collect();
        pieces.push(between(body.len(), &cuts));
        let along = along(body, &pieces);
        let kept = |range: Range<usize>| without(body, range, &along.gone);
        let with_notes = |text: String, piece: usize| match along.come[piece].as_str() {
            "" => text,
            notes => with_after(&text, &ended_as(notes, eol), eol),
        };

        let mut left = String::with_capacity(body.len());
        let mut at = 0;
        for (piece, (cut, new)) in cuts.iter().zip(&made).enumerate() {
            left.push_str(&followed(kept(at..cut.whole.start), here));
            let (target, alias) = is.target_for(&new.meta, here);
            let alias = alias.map(|a| format!("|{a}")).unwrap_or_default();
            left.push_str(&format!("[[{target}{alias}]]{eol}"));
            if cut.whole.end < body.len() {
                left.push_str(eol);
            }
            at = cut.whole.end;

            let text = with_notes(kept(cut.under.clone()), piece);
            let text = followed(text, Place::of(&new.meta));
            let text = text.trim_start_matches(['\n', '\r']);
            let whole = finished_text(&new.text, text, &[], None)?;
            crate::atomic::write_atomic(&vault.path_of(&new.meta.path)?, whole.as_bytes())?;
        }
        left.push_str(&followed(kept(at..body.len()), here));
        let left = with_notes(left, cuts.len());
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

/// The stretches of a body of `len` bytes that are in no cut: what stays on the page.
fn between(len: usize, cuts: &[Cut]) -> Vec<Range<usize>> {
    let starts = std::iter::once(0).chain(cuts.iter().map(|c| c.whole.end));
    let ends = cuts.iter().map(|c| c.whole.start).chain([len]);
    starts.zip(ends).map(|(from, to)| from..to).collect()
}

/// The bytes of `range`, all but those of the stretches in `gone` (which are in order).
fn without(body: &str, range: Range<usize>, gone: &[Range<usize>]) -> String {
    let mut out = String::with_capacity(range.len());
    let mut at = range.start;
    for skip in gone.iter().filter(|g| range.contains(&g.start)) {
        out.push_str(&body[at..skip.start]);
        at = skip.end.min(range.end);
    }
    out.push_str(&body[at..range.end]);
    out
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
