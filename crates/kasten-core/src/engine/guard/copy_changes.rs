//! What an agent changed in its copy: the files it has now against the ones it
//! was given. A file that went and one that came are one file that moved when
//! they hold the same bytes, are the same page, or have most lines in common.

use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use super::super::Kasten;
use super::copy::own_files;
use crate::error::Result;
use crate::frontmatter::{Front, split};
use crate::guard::{FileWhat, GuardSession};
use crate::history::{History, blob_id};
use crate::note_name::is_note;
use crate::vault::Vault;

/// Larger files are not read to see whether they are alike.
const ALIKE_BYTES: u64 = 1024 * 1024;
/// With more pairs than this only equal files and pages with an id are told as moved.
const ALIKE_PAIRS: usize = 10_000;
/// The share of their text two files have in common to be one that moved.
const ALIKE: f64 = 0.5;

/// A file the agent changed in its copy.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Found {
    pub path: String,
    pub what: FileWhat,
    /// Where a moved file was.
    pub from: Option<String>,
    /// The id of the bytes the agent was given.
    pub base: Option<String>,
    /// A link, or a file that cannot be read or named.
    pub odd: bool,
}

impl Found {
    /// Where the vault has the file the agent was given.
    pub(super) fn old_path(&self) -> &str {
        self.from.as_deref().unwrap_or(&self.path)
    }
}

/// A text to compare: its page's id and its lines.
struct Text {
    id: Option<String>,
    text: String,
}

impl Text {
    fn of(path: &str, bytes: Vec<u8>) -> Option<Text> {
        let text = String::from_utf8(bytes)
            .ok()
            .filter(|t| !t.contains('\0'))?;
        let id = is_note(path)
            .then(|| Front::text(&Front::read(split(&text).prefix).id))
            .flatten();
        Some(Text { id, text })
    }
}

/// How much of their text two files share, line by line, from 0 to 1.
fn shared(a: &str, b: &str) -> f64 {
    let mut lines: HashMap<&str, usize> = HashMap::new();
    for line in a.lines() {
        *lines.entry(line).or_default() += 1;
    }
    let mut same = 0;
    for line in b.lines() {
        if let Some(left) = lines.get_mut(line).filter(|left| **left > 0) {
            *left -= 1;
            same += line.len();
        }
    }
    let all = a.lines().chain(b.lines()).map(str::len).sum::<usize>();
    if all == 0 {
        return 0.0;
    }
    2.0 * same as f64 / all as f64
}

fn ending(path: &str) -> &str {
    if is_note(path) {
        return "md";
    }
    path.rsplit('/')
        .next()
        .and_then(|name| name.rsplit_once('.'))
        .map_or("", |(_, end)| end)
}

fn name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// Pairs the files of `gone` with the ones of `new` (path and id of the bytes):
/// where each file that moved is now, and where it was.
fn moved(
    gone: &BTreeMap<String, String>,
    new: &BTreeMap<String, String>,
    read: impl Fn(&str, bool) -> Option<Text>,
) -> BTreeMap<String, String> {
    let mut to_from: BTreeMap<String, String> = BTreeMap::new();
    let mut left: Vec<&String> = Vec::new();
    // Equal files first, one of the same name before any other.
    let mut same: HashMap<&str, Vec<&String>> = HashMap::new();
    for (path, id) in new {
        same.entry(id).or_default().push(path);
    }
    for (from, id) in gone {
        let equal = same.get_mut(id.as_str()).filter(|all| !all.is_empty());
        if let Some(all) = equal {
            let at = all.iter().position(|to| name(to) == name(from));
            to_from.insert(all.remove(at.unwrap_or(0)).clone(), from.clone());
        } else {
            left.push(from);
        }
    }
    let mut free: Vec<&String> = new.keys().filter(|p| !to_from.contains_key(*p)).collect();
    if left.is_empty() || free.is_empty() {
        return to_from;
    }
    let few = left.len() * free.len() <= ALIKE_PAIRS;
    let mut texts: HashMap<&String, Text> = HashMap::new();
    for path in free.iter().filter(|p| few || is_note(p)) {
        if let Some(text) = read(path, true) {
            texts.insert(path, text);
        }
    }
    for from in left {
        let Some(old) = (few || is_note(from)).then(|| read(from, false)).flatten() else {
            continue;
        };
        let page = free
            .iter()
            .position(|to| old.id.is_some() && texts.get(to).is_some_and(|text| text.id == old.id));
        let alike = || {
            let mut best: Option<(usize, f64)> = None;
            for (at, to) in free.iter().enumerate() {
                let Some(text) = texts.get(to).filter(|_| ending(to) == ending(from)) else {
                    continue;
                };
                // Two pages with ids of their own are two pages, however alike.
                if text.id.is_some() && old.id.is_some() {
                    continue;
                }
                let much = shared(&old.text, &text.text);
                if much >= ALIKE && best.is_none_or(|(_, most)| much > most) {
                    best = Some((at, much));
                }
            }
            best.map(|(at, _)| at)
        };
        if let Some(at) = page.or_else(|| few.then(alike).flatten()) {
            to_from.insert(free.remove(at).clone(), from.clone());
        }
    }
    to_from
}

/// The changes in the copy at `folder` against the commit `base`, by path.
pub(super) fn changes_between(history: &History, base: &str, folder: &Path) -> Result<Vec<Found>> {
    let mut before = history.file_ids(base)?;
    let seen = history.seen_in(folder, &before)?;
    // The copy was given settings of its own.
    let mut held = BTreeMap::new();
    for (path, own) in own_files(history, base)? {
        let was = match own {
            Some(own) => before.insert(path.to_owned(), blob_id(&own)?),
            None => before.remove(path),
        };
        held.extend(was.map(|was| (path, was)));
    }
    let one = |path: &str, what: FileWhat, base: Option<&String>| Found {
        path: path.to_owned(),
        what,
        from: None,
        base: held.get(path).or(base).cloned(),
        odd: false,
    };
    let mut out = Vec::new();
    let (mut gone, mut new) = (BTreeMap::new(), BTreeMap::new());
    for (path, id) in &seen.files {
        match before.get(path) {
            Some(was) if was == id => {}
            Some(was) => out.push(one(path, FileWhat::Edited, Some(was))),
            None => {
                new.insert(path.clone(), id.clone());
            }
        }
    }
    for (path, id) in &before {
        if !seen.files.contains_key(path) && !seen.unknown(path) {
            gone.insert(path.clone(), id.clone());
        }
    }
    let copy = Vault::open(folder)?;
    let to_from = moved(&gone, &new, |path, is_new| {
        let bytes = if is_new {
            let file = copy.tracked_file(path).ok()?;
            let small = std::fs::metadata(&file).ok()?.len() <= ALIKE_BYTES;
            small.then(|| std::fs::read(file).ok()).flatten()?
        } else {
            history.bytes_of(gone.get(path)?).ok()?
        };
        Text::of(path, bytes)
    });
    for path in new.keys() {
        out.push(match to_from.get(path) {
            Some(from) => Found {
                from: Some(from.clone()),
                ..one(path, FileWhat::Moved, gone.get(from))
            },
            None => one(path, FileWhat::Added, None),
        });
    }
    let went: Vec<&String> = to_from.values().collect();
    for (path, id) in gone.iter().filter(|(path, _)| !went.contains(path)) {
        out.push(one(path, FileWhat::Deleted, Some(id)));
    }
    for path in &seen.odd {
        let was = before.get(path);
        let what = if was.is_some() {
            FileWhat::Edited
        } else {
            FileWhat::Added
        };
        out.push(Found {
            odd: true,
            ..one(path, what, was)
        });
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

impl Kasten {
    pub(super) fn changes_in_copy(
        &self,
        session: &GuardSession,
        folder: &Path,
    ) -> Result<Vec<Found>> {
        changes_between(self.history_or_err()?, &session.before, folder)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files(all: &[(&str, &str)]) -> BTreeMap<String, String> {
        all.iter()
            .map(|(path, id)| ((*path).to_owned(), (*id).to_owned()))
            .collect()
    }

    fn pairs(gone: &[(&str, &str)], new: &[(&str, &str)]) -> Vec<(String, String)> {
        // The "id" of a file is its text here.
        moved(&files(gone), &files(new), |path, is_new| {
            let all = if is_new { new } else { gone };
            let (_, text) = all.iter().find(|(p, _)| *p == path)?;
            Text::of(path, text.as_bytes().to_vec())
        })
        .into_iter()
        .map(|(to, from)| (from, to))
        .collect()
    }

    #[test]
    fn equal_files_pair_by_name_first() {
        assert_eq!(
            pairs(
                &[("a/x.md", "same"), ("a/y.md", "same")],
                &[("b/x.md", "same"), ("b/y.md", "same")]
            ),
            [
                ("a/x.md".into(), "b/x.md".into()),
                ("a/y.md".into(), "b/y.md".into())
            ]
        );
    }

    #[test]
    fn a_page_is_known_by_its_id_and_two_pages_are_never_one() {
        let old = "---\nid: one\n---\nsome words here\nand here\n";
        let new = "---\nid: one\n---\nnothing in common\n";
        let other = "---\nid: two\n---\nsome words here\nand here\n";
        assert_eq!(
            pairs(&[("a.md", old)], &[("b.md", other), ("c.md", new)]),
            [("a.md".into(), "c.md".into())]
        );
        assert_eq!(pairs(&[("a.md", old)], &[("b.md", other)]), []);
    }

    #[test]
    fn most_lines_in_common_is_a_move_only_with_the_same_ending() {
        let (old, new) = (
            "one line\ntwo lines\nthree lines\n",
            "one line\ntwo lines\nfour lines\n",
        );
        assert_eq!(
            pairs(&[("a.txt", old)], &[("b.txt", new)]),
            [("a.txt".into(), "b.txt".into())]
        );
        assert_eq!(pairs(&[("a.txt", old)], &[("b.bib", new)]), []);
        assert_eq!(pairs(&[("a.txt", old)], &[("b.txt", "else\n")]), []);
    }
}
