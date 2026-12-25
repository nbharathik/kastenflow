//! How many notes link to each of many notes, for a database whose rows count
//! them. `backlinks` answers for one note with two queries; asked for three
//! thousand rows that is most of what opening the database costs, so here all
//! links are read once.

use std::collections::{HashMap, HashSet};

use rusqlite::Row;

use super::Index;
use crate::error::Result;
use crate::links::{Directory, Place, Resolution, path_key, title_key};
use crate::note::NoteMeta;

/// For fewer notes than this, asking about each is quicker than reading every link.
const ONE_BY_ONE: usize = 64;

/// A link by a title that more notes have, to be worked out once all are read.
struct Unsure {
    note: usize,
    from: i64,
    path: String,
    project: Option<String>,
}

impl Index {
    /// For each of `notes` by path, how many notes `backlinks` finds.
    pub fn backlink_counts(&self, notes: &[NoteMeta]) -> Result<HashMap<String, usize>> {
        if notes.len() < ONE_BY_ONE {
            return notes
                .iter()
                .map(|n| Ok((n.path.clone(), self.backlinks(&n.path)?.len())))
                .collect();
        }
        self.backlink_counts_at_once(notes)
    }

    fn backlink_counts_at_once(&self, notes: &[NoteMeta]) -> Result<HashMap<String, usize>> {
        let mut by_title: HashMap<String, Vec<usize>> = HashMap::new();
        let mut by_path: HashMap<String, Vec<usize>> = HashMap::new();
        for (at, note) in notes.iter().enumerate() {
            by_title.entry(title_key(&note.title)).or_default().push(at);
            let key = path_key(&note.path);
            let mut names = vec![format!("{key}.md"), format!("{key}.markdown"), key];
            if !names.contains(&note.path) {
                names.push(note.path.clone());
            }
            for name in names {
                by_path.entry(name).or_default().push(at);
            }
        }
        let shared = self.shared_titles()?;
        let mut from: Vec<HashSet<i64>> = vec![HashSet::new(); notes.len()];
        let mut unsure: HashMap<String, Vec<Unsure>> = HashMap::new();
        let mut stmt = self.conn.prepare_cached(
            "SELECT l.target, l.num, n.path, n.project FROM links l JOIN notes n ON n.num = l.num
             WHERE n.kind NOT IN ('template', 'ai-action')",
        )?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let target = row.get_ref(0)?.as_str().unwrap_or_default();
            let named = by_title.get(target);
            let placed = by_path.get(target);
            if named.is_none() && placed.is_none() {
                continue;
            }
            let num: i64 = row.get(1)?;
            let path = row.get_ref(2)?.as_str().unwrap_or_default();
            for &at in named.into_iter().flatten() {
                if notes[at].path == path {
                    continue;
                }
                if shared.contains(target) {
                    let link = unsure_link(at, num, row)?;
                    unsure.entry(target.to_owned()).or_default().push(link);
                } else {
                    from[at].insert(num);
                }
            }
            for &at in placed.into_iter().flatten() {
                // A target that is the note's title too was looked at as one.
                if notes[at].path != path && title_key(&notes[at].title) != target {
                    from[at].insert(num);
                }
            }
        }
        for (target, links) in unsure {
            let namesakes = self.titled(&target)?;
            let directory = Directory::new(&namesakes);
            for link in links {
                let place = Place {
                    path: &link.path,
                    project: link.project.as_deref(),
                };
                let wanted = &notes[link.note].path;
                let reaches = match directory.resolve(&target, place) {
                    Resolution::Note(found) => found.path == *wanted,
                    Resolution::Ambiguous(among) => among.iter().any(|n| n.path == *wanted),
                    Resolution::Missing => false,
                };
                if reaches {
                    from[link.note].insert(link.from);
                }
            }
        }
        Ok(notes
            .iter()
            .zip(from)
            .map(|(note, from)| (note.path.clone(), from.len()))
            .collect())
    }

    /// The titles more than one note has, as links write them.
    fn shared_titles(&self) -> Result<HashSet<String>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT title_key FROM notes WHERE kind NOT IN ('template', 'ai-action')
             GROUP BY title_key HAVING count(*) > 1",
        )?;
        let titles = stmt.query_map([], |r| r.get(0))?;
        Ok(titles.collect::<std::result::Result<_, _>>()?)
    }
}

fn unsure_link(note: usize, from: i64, row: &Row) -> Result<Unsure> {
    Ok(Unsure {
        note,
        from,
        path: row.get(2)?,
        project: row.get(3)?,
    })
}

#[cfg(test)]
mod tests {
    use crate::{Instant, Kasten, ulid_at};

    fn temp(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("kasten-{name}-{}", ulid_at(Instant::now().millis)))
    }

    #[test]
    fn counts_are_what_backlinks_finds_for_each_note() {
        let dir = temp("link-counts");
        crate::generate::generate_vault(&dir, 400, 1, 7).unwrap();
        crate::generate::generate_database(&dir, 400, 150, 4, 7).unwrap();
        let page = |path: &str, title: &str, body: &str| {
            let path = dir.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, format!("---\ntitle: {title}\n---\n{body}\n")).unwrap();
        };
        // Two pages with one title in two projects, and links that mean one, the other, or either.
        page("projects/one/pages/plan.md", "Plan", "Mine: [[Plan]].");
        page(
            "projects/two/pages/plan.md",
            "Plan",
            "The other: [[projects/one/pages/plan]].",
        );
        page(
            "projects/one/pages/near.md",
            "Near",
            "[[Plan]] and [[plan]] again, and [[projects/one/pages/plan.md]].",
        );
        page(
            "projects/two/pages/far.md",
            "Far",
            "[[Plan]], [[Near|that one]] and [[Nowhere]].",
        );
        page(
            "library/loose.md",
            "Loose",
            "[[Plan]], [[library/plan]] and [[Library/Plan.md]].",
        );
        // A title that is another page's path, and one with capitals in its path.
        page("library/odd.md", "library/plan", "[[Loose]] [[Loose]]");
        page("library/Plan.md", "Third", "[[odd]] and [[library/odd]].");
        page("templates/form.md", "Form", "[[Plan]] and [[Loose]].");
        let kasten = Kasten::open(&dir).unwrap();
        let notes = kasten.list().unwrap();
        let counts = kasten
            .with_index(|index| index.backlink_counts_at_once(&notes))
            .unwrap();
        for note in &notes {
            let found = kasten.backlinks(&note.path).unwrap().len();
            assert_eq!(counts[&note.path], found, "{}", note.path);
        }
        assert!(counts["projects/one/pages/plan.md"] >= 2);
        assert!(counts.values().filter(|n| **n > 0).count() > 50);
        drop(kasten);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
