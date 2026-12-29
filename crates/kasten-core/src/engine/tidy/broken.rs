//! Links that lead nowhere, where one page of the vault clearly is the one
//! that was meant: the same words written another way, the file it named in
//! another folder, or a slip of a letter or two.

use std::collections::{HashMap, HashSet};

use super::Tidy;
use crate::dates::is_real_day;
use crate::error::Result;
use crate::extract::extract;
use crate::links::{Directory, Place, Resolution, title_key};
use crate::note::NoteMeta;
use crate::plan::What;

/// Letters and digits in lowercase: what two ways to write one title share.
fn bare(title: &str) -> String {
    title
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn digits(title: &str) -> String {
    title.chars().filter(char::is_ascii_digit).collect()
}

/// How many letters are wrong, missing, too many or in the wrong order, up
/// to `most`; none beyond it.
fn slips(a: &str, b: &str, most: usize) -> Option<usize> {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    if a.len().abs_diff(b.len()) > most {
        return None;
    }
    let mut before: Vec<usize> = Vec::new();
    let mut last: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut row = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            let other = usize::from(a[i - 1] != b[j - 1]);
            row[j] = (last[j - 1] + other).min(last[j] + 1).min(row[j - 1] + 1);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                row[j] = row[j].min(before[j - 2] + 1);
            }
        }
        before = std::mem::replace(&mut last, row);
    }
    Some(last[b.len()]).filter(|slips| *slips <= most)
}

/// The slips a title of this length may have and still be the one meant.
fn may_slip(letters: usize) -> usize {
    match letters {
        0..=5 => 0,
        6..=11 => 1,
        _ => 2,
    }
}

/// Whether the link names a file, not a page.
fn names_a_file(target: &str) -> bool {
    let name = target.rsplit('/').next().unwrap_or(target);
    crate::note_name::note_stem(name).is_none()
        && name.rsplit_once('.').is_some_and(|(_, ext)| {
            (2..=6).contains(&ext.len()) && ext.chars().all(|c| c.is_ascii_alphanumeric())
        })
}

/// The notes a link may have meant, by their titles' letters.
struct Meant<'a> {
    notes: Vec<(String, &'a NoteMeta)>,
}

impl<'a> Meant<'a> {
    /// The one note that clearly was meant by `target`.
    fn by(&self, target: &str) -> Option<&'a NoteMeta> {
        let only = |found: Vec<&'a NoteMeta>| match found.as_slice() {
            [one] => Some(*one),
            _ => None,
        };
        let name = target.rsplit('/').next().unwrap_or(target);
        let stem = crate::note_name::note_stem(name).unwrap_or(name);
        if target.contains('/') || name != stem {
            let file = stem.to_lowercase();
            let there = self.notes.iter().filter(|(_, note)| {
                crate::links::path_key(&note.path).rsplit('/').next() == Some(&file)
            });
            return only(there.map(|(_, note)| *note).collect());
        }
        let wanted = bare(target);
        if wanted.chars().count() < 3 {
            return None;
        }
        let same: Vec<&NoteMeta> = self
            .notes
            .iter()
            .filter(|(key, _)| *key == wanted)
            .map(|(_, note)| *note)
            .collect();
        if !same.is_empty() {
            return only(same);
        }
        // “Week 3” is no slip for “Week 4”.
        let numbers = digits(target);
        let most = may_slip(wanted.chars().count());
        let near = self.notes.iter().filter(|(key, note)| {
            slips(key, &wanted, most).is_some() && digits(&note.title) == numbers
        });
        only(near.map(|(_, note)| *note).collect())
    }
}

impl Tidy<'_> {
    pub(super) fn broken_links(&mut self) -> Result<()> {
        // A template's title still names something.
        let templates: HashSet<String> = self
            .k
            .vault
            .notes()?
            .into_iter()
            .filter(|n| crate::vault::in_templates(&n.path))
            .map(|n| title_key(&n.title))
            .collect();
        let directory = Directory::new(&self.all);
        let stays = |note: &&NoteMeta| {
            !self.gone.contains(&note.path)
                && matches!(note.kind.as_str(), "page" | "card" | "project")
        };
        let meant = Meant {
            notes: self
                .all
                .iter()
                .filter(stays)
                .map(|note| (bare(&note.title), note))
                .collect(),
        };
        let mut answers: HashMap<String, Option<&NoteMeta>> = HashMap::new();
        let mut found = Vec::new();
        for page in &self.pages {
            // What goes to the trash needs no repair; what is merged goes on
            // in its page, and is looked at there the next time.
            if self.gone.contains(&page.meta.path) || page.meta.kind == "chat" {
                continue;
            }
            let mut told = HashSet::new();
            for link in extract(&page.body).links {
                let target = link.target;
                let key = title_key(&target);
                if is_real_day(&target)
                    || names_a_file(&target)
                    || templates.contains(&key)
                    || !told.insert(key.clone())
                    || directory.resolve(&target, Place::of(&page.meta)) != Resolution::Missing
                {
                    continue;
                }
                let to = *answers.entry(key).or_insert_with(|| meant.by(&target));
                let Some(to) = to.filter(|to| to.path != page.meta.path) else {
                    continue;
                };
                let (path, to_path) = (page.meta.path.clone(), to.path.clone());
                found.push((
                    format!("“{target}” leads nowhere; “{}” fits", to.title),
                    What::FixLink {
                        path,
                        target,
                        to: to_path,
                    },
                ));
            }
        }
        for (why, what) in found {
            self.add(why, what);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slips_are_counted_and_stop_at_the_most() {
        assert_eq!(slips("harbour", "harbour", 2), Some(0));
        assert_eq!(slips("harbour", "harbor", 2), Some(1));
        assert_eq!(slips("ferry", "feryr", 1), Some(1));
        assert_eq!(slips("ferry", "train", 2), None);
        assert_eq!(slips("", "ab", 2), Some(2));
    }

    #[test]
    fn a_file_is_told_from_a_title_with_a_dot() {
        for file in [
            "plan.canvas",
            "a/b.png",
            "tags/x.yaml",
            "talk.deck",
            "p.pdf",
        ] {
            assert!(names_a_file(file), "{file}");
        }
        for title in ["Dr. Who", "notes/plan.md", "Version 1.2", "Plan"] {
            assert!(!names_a_file(title), "{title}");
        }
    }
}
