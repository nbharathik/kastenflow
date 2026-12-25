//! "Tidy this project": what rules alone find to put right in a project, as a
//! plan for a person to look through. It only reads. Each rule proposes what
//! is clearly right and nothing else: a finding that no change repairs for
//! certain (two pages with one title, a link that could mean two pages) is
//! left out, and no page is in two changes that contradict each other.
//!
//! The rules run in this order, and what one takes away the later ones leave
//! alone: copies (`twins`), empty pages, names that say nothing (`names`),
//! pages without a place (`places`), broken links (`broken`), very long pages
//! (`long`).

mod broken;
mod long;
mod names;
mod places;
mod twins;

use std::collections::{BTreeMap, HashSet};

use super::Kasten;
use super::agent_refusals::locked_for_agents;
use crate::error::{Error, Result};
use crate::frontmatter::{read_map, split};
use crate::note::NoteMeta;
use crate::plan::{MAX_CHANGES, Plan, PlanChange, What};

/// A page of the project that the rules may change.
struct Page {
    meta: NoteMeta,
    body: String,
}

/// The project as the rules see it, and what they found so far.
struct Tidy<'a> {
    k: &'a Kasten,
    /// Every note of the vault but templates.
    all: Vec<NoteMeta>,
    /// The project's notes that are open to a change.
    pages: Vec<Page>,
    /// The ids of the notes that hold sub-pages.
    holds: HashSet<String>,
    /// Pages a change takes away.
    gone: HashSet<String>,
    /// Pages that take another's text in, or stay for it.
    kept: HashSet<String>,
    /// What links other than `[[…]]` name, read once when it is asked for.
    named: Option<HashSet<String>>,
    changes: Vec<PlanChange>,
}

/// Whether the note is one the rules may merge, trash, rename or split: a
/// page or a card that is no instruction for assistants.
fn plain(meta: &NoteMeta) -> bool {
    matches!(meta.kind.as_str(), "page" | "card")
        && !meta
            .tags
            .iter()
            .any(|tag| tag.eq_ignore_ascii_case(crate::skills::TAG))
}

fn has_props(meta: &NoteMeta) -> bool {
    meta.props
        .as_object()
        .is_some_and(|props| !props.is_empty())
}

/// Whether every line of `body` holds nothing but the marks of an empty line,
/// heading, list or to-do.
fn says_nothing(body: &str) -> bool {
    body.lines().all(|line| {
        let line = line.trim();
        matches!(line, "<br />" | "<br/>" | "<br>")
            || line
                .strip_suffix("[ ]")
                .unwrap_or(line)
                .chars()
                .all(|c| matches!(c, '#' | '-' | '*' | '+' | '>' | ' '))
    })
}

impl<'a> Tidy<'a> {
    fn new(k: &'a Kasten, folder: &str) -> Result<Tidy<'a>> {
        let all: Vec<NoteMeta> = k
            .list()?
            .into_iter()
            .filter(|n| n.kind != "template")
            .collect();
        let holds = all.iter().filter_map(|n| n.parent.clone()).collect();
        let mut pages = Vec::new();
        for meta in all.iter().filter(|n| n.project.as_deref() == Some(folder)) {
            // One that cannot be read now (moved a moment ago) is left out.
            let Ok(note) = k.vault.read(&meta.path) else {
                continue;
            };
            let parts = split(&note.text);
            // A smart page is a program: its text is not a page's own.
            let smart = read_map(parts.prefix).is_ok_and(|keys| {
                keys.get("layout").and_then(|v| v.as_str()) == Some(crate::smart::SMART_LAYOUT)
            });
            if !smart && !locked_for_agents(&note) {
                let body = parts.body.to_owned();
                pages.push(Page {
                    meta: note.meta,
                    body,
                });
            }
        }
        // The same project gives the same plan.
        pages.sort_by(|a, b| a.meta.path.cmp(&b.meta.path));
        Ok(Tidy {
            k,
            all,
            pages,
            holds,
            gone: HashSet::new(),
            kept: HashSet::new(),
            named: None,
            changes: Vec::new(),
        })
    }

    fn add(&mut self, why: impl Into<String>, what: What) {
        self.changes.push(PlanChange {
            id: format!("c{}", self.changes.len() + 1),
            why: why.into(),
            needs: Vec::new(),
            what,
        });
    }

    /// The pages the rules may merge, trash, rename or split, and that stay.
    fn plain_pages(&self) -> impl Iterator<Item = &Page> {
        self.pages
            .iter()
            .filter(|p| plain(&p.meta) && !self.gone.contains(&p.meta.path))
    }

    fn has_sub_pages(&self, meta: &NoteMeta) -> bool {
        meta.id.as_ref().is_some_and(|id| self.holds.contains(id))
    }

    /// Whether a locked note links to this one, whose links could not follow.
    fn held_by_a_lock(&self, meta: &NoteMeta) -> bool {
        self.k
            .no_locked_links(&meta.title, &meta.path, "change it")
            .is_err()
    }

    /// Whether anything in the vault leads to the note: a link by its title,
    /// path or id, a card on a whiteboard, a comment beside it.
    fn is_used(&mut self, meta: &NoteMeta) -> Result<bool> {
        if !self.k.backlinks(&meta.path)?.is_empty()
            || !self.k.boards_with(&meta.path)?.is_empty()
            || !crate::companions::existing(&self.k.vault, &meta.path).is_empty()
        {
            return Ok(true);
        }
        let stem = crate::links::path_key(&meta.path);
        let file = stem.rsplit('/').next().unwrap_or(&stem);
        let id = meta.id.as_deref().unwrap_or_default().to_lowercase();
        let named = match self.named.take() {
            Some(named) => named,
            None => self.names_in_text()?,
        };
        let used = named.contains(&id) || named.contains(file);
        self.named = Some(named);
        Ok(used)
    }

    /// What `kasten:` links and Markdown links to files name, in the whole
    /// vault: ids, and file names without their folder and ending.
    fn names_in_text(&self) -> Result<HashSet<String>> {
        let mut out = HashSet::new();
        for file in self.k.vault.files(".md")? {
            let Ok(text) = crate::note_text::read(&self.k.vault.root().join(&file.path)) else {
                continue;
            };
            let ids = super::link_checks::note_ids_in(&text).into_iter();
            out.extend(ids.filter(|id| !id.is_empty()).map(|id| id.to_lowercase()));
            for part in text.split("](").skip(1) {
                let to = part.split([')', '#', '?']).next().unwrap_or(part);
                let to = to.trim_matches(['<', '>']);
                let name = to.rsplit('/').next().unwrap_or(to);
                if let Some(stem) = crate::note_name::note_stem(name) {
                    out.insert(stem.replace("%20", " ").to_lowercase());
                }
            }
        }
        Ok(out)
    }

    /// Pages with nothing in them that nothing leads to. A tag, a property or
    /// a sub-page is something; so is the title of a card.
    fn empty_pages(&mut self) -> Result<()> {
        let empty: Vec<NoteMeta> = self
            .plain_pages()
            .filter(|p| says_nothing(&p.body) && p.meta.tags.is_empty() && !has_props(&p.meta))
            .filter(|p| p.meta.kind == "page" || names::says_nothing(&p.meta.title))
            .filter(|p| p.meta.cover.is_none() && !self.has_sub_pages(&p.meta))
            .map(|p| p.meta.clone())
            .collect();
        for meta in empty {
            if !self.is_used(&meta)? {
                self.gone.insert(meta.path.clone());
                let path = meta.path;
                self.add("Empty, and nothing links to it", What::Trash { path });
            }
        }
        Ok(())
    }
}

/// The pages a change names, for `Plan::seen`.
fn pages_of(what: &What) -> Vec<&String> {
    match what {
        What::Rename { path, .. } | What::Trash { path } | What::Split { path, .. } => vec![path],
        What::Nest { path, parent } => std::iter::once(path).chain(parent).collect(),
        What::Merge { into, from } => std::iter::once(into).chain(from).collect(),
        What::FixLink { path, to, .. } => vec![path, to],
        // No rule makes the others.
        _ => Vec::new(),
    }
}

impl Kasten {
    /// What the rules find to tidy in `project` (its folder name), as a plan.
    /// Reads only; no agent has a part in it. Locked pages are never in it.
    pub fn tidy_project(&self, project: &str) -> Result<Plan> {
        if project.contains(['/', '\\'])
            || !self
                .vault
                .exists(&format!("projects/{project}/_project.md"))
        {
            return Err(Error::Invalid(format!("There is no project “{project}”")));
        }
        let mut tidy = Tidy::new(self, project)?;
        tidy.twins()?;
        tidy.empty_pages()?;
        tidy.poor_names()?;
        tidy.places();
        tidy.broken_links()?;
        tidy.long_pages();
        let mut changes = tidy.changes;
        changes.truncate(MAX_CHANGES);
        let mut seen = BTreeMap::new();
        for path in changes.iter().flat_map(|change| pages_of(&change.what)) {
            if !seen.contains_key(path) {
                seen.insert(path.clone(), self.vault.read(path)?.hash);
            }
        }
        Ok(Plan {
            project: project.to_owned(),
            note: None,
            changes,
            seen,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::says_nothing;

    #[test]
    fn a_page_of_empty_lines_and_marks_says_nothing() {
        for empty in ["", "\n\n", "<br />\n", "# \n\n- \n- [ ]\n> \n"] {
            assert!(says_nothing(empty), "{empty:?}");
        }
        for full in ["a", "![[x]]", "- [x]", "| |", "```\n```", "1."] {
            assert!(!says_nothing(full), "{full:?}");
        }
    }
}
