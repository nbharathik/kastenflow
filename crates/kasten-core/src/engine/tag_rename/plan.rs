//! Working out what a tag's new name changes, and making the change.

use std::fs;

use serde_json::Value;

use super::super::Kasten;
use super::super::file_edits::FileEdits;
use super::super::saved_searches::{Followed, Search};
use super::super::tag_many::clean;
use super::super::tag_props::schema::{items, rewritten};
use super::schema::joined;
use super::text::{Moved, in_frontmatter, in_links, in_manifest, in_query, same};
use super::{FileStep, TagRename, Worked};
use crate::board::{boards_referencing, relink_boards_with};
use crate::error::{Error, Result};
use crate::frontmatter::{join, split, still_readable};
use crate::note::NoteMeta;
use crate::ops::eol_of;
use crate::rollback::Rollback;
use crate::slug::slugify;
use crate::studio::MANIFEST_FILE;
use crate::tag_yaml::set_value;
use crate::tags::{TagSchema, parse_schema};
use crate::time::Instant;
use crate::trash::free_stamp;
use crate::vault::Vault;

/// The tags the app itself files things under, and what they are for.
const KEPT: [(&str, &str); 3] = [
    ("task", "your to-dos"),
    ("skill", "your skills"),
    ("capture", "what you capture"),
];

fn carries(note: &NoteMeta, tag: &str) -> bool {
    note.tags.iter().any(|t| t.eq_ignore_ascii_case(tag))
}

/// A filter of a view or a search that asks for the tag, following it.
fn in_filters(search: &mut Value, from: &str, to: &str) -> bool {
    let mut changed = false;
    let filters = search.get_mut("filter").and_then(Value::as_array_mut);
    for filter in filters.into_iter().flatten() {
        let about = filter.get("key").and_then(Value::as_str) == Some("tags")
            && filter
                .get("value")
                .and_then(Value::as_str)
                .is_some_and(|v| same(v, from));
        if about {
            filter["value"] = Value::String(to.to_owned());
            changed = true;
        }
    }
    changed
}

fn in_search(kind: Search, search: &mut Value, from: &str, to: &str) -> bool {
    let key = match kind {
        Search::Collection => "query",
        Search::Smart => "tag",
        Search::Table => return in_filters(search, from, to),
    };
    let now = search
        .get(key)
        .and_then(Value::as_str)
        .and_then(|text| match kind {
            Search::Smart => same(text, from).then(|| to.to_owned()),
            _ => in_query(text, from, to),
        });
    let filtered = in_filters(search, from, to);
    let Some(now) = now else { return filtered };
    search[key] = Value::String(now);
    true
}

impl Kasten {
    pub(super) fn work_out_tag_rename(&self, from: &str, to: &str) -> Result<Worked> {
        let asked = from.trim().trim_start_matches('#').trim();
        let to = clean(to)?;
        let schemas = self.tag_schemas()?;
        let schema = |tag: &str| schemas.iter().find(|s| s.name.eq_ignore_ascii_case(tag));
        let everything = self.index().notes()?;
        let spelled = everything
            .iter()
            .flat_map(|n| &n.tags)
            .find(|t| t.eq_ignore_ascii_case(asked));
        let (gone, there) = (schema(asked), schema(&to));
        let Some(from) = spelled.or(gone.map(|s| &s.name)).cloned() else {
            return Err(Error::Invalid(format!("No page has the tag #{asked}")));
        };
        if from == to && gone.is_none_or(|s| s.name == to) {
            return Err(Error::Invalid(format!("The tag is called #{to} already")));
        }
        let respelled = from.eq_ignore_ascii_case(&to);
        let kept = KEPT.iter().find(|(tag, _)| tag.eq_ignore_ascii_case(&from));
        if let Some((tag, what)) = kept.filter(|_| !respelled) {
            return Err(Error::Invalid(format!(
                "The app keeps {what} under #{tag}, so it keeps its name. Another tag can be merged into it"
            )));
        }
        let mut report = TagRename {
            merging: !respelled && (there.is_some() || everything.iter().any(|n| carries(n, &to))),
            from: from.clone(),
            to: to.clone(),
            ..TagRename::default()
        };
        let mut edits = FileEdits::default();
        for note in everything.iter().filter(|n| carries(n, &from)) {
            // What it does follows below; tags of its own mean nothing.
            if note.kind == crate::note::AUTOMATION {
                continue;
            }
            let file = self.vault.path_of(&note.path)?;
            let Some(text) = edits.text(&note.path, &file) else {
                continue;
            };
            let parts = split(&text);
            let eol = eol_of(&text);
            let Some(prefix) = in_frontmatter(parts.prefix, &from, &to, eol) else {
                continue;
            };
            still_readable(parts.prefix, &prefix)?;
            if note.kind == "template" {
                report.templates += 1;
            } else {
                report.notes += 1;
            }
            edits.set(&note.path, file, join(&prefix, parts.body, eol));
        }

        let (step, views) = self.tag_file_step(&mut report, &mut edits, gone, there)?;
        let went = match (&step, gone) {
            (FileStep::Moves { from, to, .. }, _) => Some((from.clone(), to.clone())),
            (FileStep::Trashed(path), _) => there.map(|there| (path.clone(), there.path.clone())),
            _ => None,
        };
        // Links name the file, so they follow it; a new spelling of the name
        // alone leaves the file where it is.
        if let Some((old, new)) = &went {
            let moved = Moved {
                from: old,
                to: new,
                tag_from: &from,
                tag_to: &to,
                views: &views,
            };
            report.pages = self.relink_tag(&everything, &moved, &mut edits)?;
            report.boards = boards_referencing(&self.vault, old)?;
        }
        let followed = Followed::of(&self.vault, &everything, &mut edits, &mut |kind, search| {
            in_search(kind, search, &from, &to)
        })?;
        report.collections = followed.collections;
        report.projects = followed.projects;
        report.smart_pages = followed.smart;
        self.studio_queries(&everything, &mut report, &mut edits)?;
        // A tag's own view can ask for another tag's pages.
        for other in schemas
            .iter()
            .filter(|s| gone.is_none_or(|g| g.path != s.path))
        {
            let file = self.vault.file_of(&other.path, &[".yaml"])?;
            let Some(yaml) = edits.text(&other.path, &file) else {
                continue;
            };
            let was = items(&yaml, "views");
            let mut now = was.clone();
            let changed = now
                .iter_mut()
                .fold(false, |any, view| in_filters(view, &from, &to) | any);
            if changed {
                edits.set(&other.path, file, rewritten(&yaml, "views", &was, &now));
            }
        }
        let mut automations = Vec::new();
        for (followed, title, text) in self.automations_with_tag(&from, &to)? {
            let file = self.vault.path_of(&followed.path)?;
            edits.set(&followed.path, file, text);
            report.automations.push(title);
            automations.push(followed);
        }
        Ok(Worked {
            report,
            edits,
            step,
            followed: automations,
        })
    }

    /// What becomes of the tag's own file, with the views that get another
    /// name when it joins another tag's.
    fn tag_file_step(
        &self,
        report: &mut TagRename,
        edits: &mut FileEdits,
        gone: Option<&TagSchema>,
        there: Option<&TagSchema>,
    ) -> Result<(FileStep, Vec<(String, String)>)> {
        let Some(gone) = gone else {
            report.database = there.map(|s| s.path.clone());
            return Ok((FileStep::None, Vec::new()));
        };
        let file = self.vault.file_of(&gone.path, &[".yaml"])?;
        let before = fs::read_to_string(&file)?;
        if let Some(there) = there.filter(|t| t.path != gone.path) {
            let into_file = self.vault.file_of(&there.path, &[".yaml"])?;
            let into = fs::read_to_string(&into_file)?;
            let out = joined(&before, gone, &into, there);
            // A file that would no longer read is never written.
            parse_schema(&there.path, &out.yaml)?;
            edits.set(&there.path, into_file, out.yaml);
            report.database = Some(there.path.clone());
            report.properties = out.properties;
            report.views = out.views;
            report.differs = out.differs;
            return Ok((FileStep::Trashed(gone.path.clone()), out.renamed_views));
        }
        let name = Value::String(report.to.clone());
        let after = set_value(&before, "name", Some(&name));
        let wanted = format!("tags/{}.yaml", slugify(&report.to));
        if wanted == gone.path {
            edits.set(&gone.path, file, after);
            report.database = Some(gone.path.clone());
            return Ok((FileStep::None, Vec::new()));
        }
        // A file of that name may be another tag's.
        let to = std::iter::once(wanted.clone())
            .chain((2..).map(|n| wanted.replace(".yaml", &format!("-{n}.yaml"))))
            .find(|path| !self.vault.root().join(path).exists())
            .unwrap_or(wanted);
        report.database = Some(to.clone());
        let step = FileStep::Moves {
            from: gone.path.clone(),
            to,
            before,
            after,
        };
        Ok((step, Vec::new()))
    }

    /// The links to the tag's file in every page; returns how many pages.
    fn relink_tag(
        &self,
        notes: &[NoteMeta],
        moved: &Moved,
        edits: &mut FileEdits,
    ) -> Result<usize> {
        let needle = moved.from.trim_end_matches(".yaml").to_ascii_lowercase();
        let mut pages = 0;
        for note in notes {
            let file = self.vault.path_of(&note.path)?;
            let Some(text) = edits.text(&note.path, &file) else {
                continue;
            };
            if !text.to_ascii_lowercase().contains(&needle) {
                continue;
            }
            let parts = split(&text);
            if let Some(body) = in_links(parts.body, moved) {
                edits.set(&note.path, file, join(parts.prefix, &body, eol_of(&text)));
                pages += 1;
            }
        }
        Ok(pages)
    }

    /// What the page of each Studio may read.
    fn studio_queries(
        &self,
        notes: &[NoteMeta],
        report: &mut TagRename,
        edits: &mut FileEdits,
    ) -> Result<()> {
        for page in notes.iter().filter(|n| n.kind == "project") {
            let Some(folder) = page.path.strip_suffix("/_project.md") else {
                continue;
            };
            let path = format!("{folder}/{MANIFEST_FILE}");
            if !self.vault.root().join(&path).is_file() {
                continue;
            }
            let file = self.vault.tracked_file(&path)?;
            let Some(json) = edits.text(&path, &file) else {
                continue;
            };
            if let Some(after) = in_manifest(&json, &report.from, &report.to) {
                edits.set(&path, file, after);
                if !report.projects.contains(&page.title) {
                    report.projects.push(page.title.clone());
                }
            }
        }
        Ok(())
    }

    /// Makes the change; every step is noted in `done`. Returns the paths.
    pub(super) fn make_tag_rename(
        &self,
        vault: &Vault,
        worked: &Worked,
        now: Instant,
        done: &mut Rollback,
    ) -> Result<Vec<String>> {
        worked.edits.write(done)?;
        let mut paths = worked.edits.paths();
        let went = match &worked.step {
            FileStep::None => None,
            FileStep::Moves {
                from,
                to,
                before,
                after,
            } => {
                let (source, target) = (vault.root().join(from), vault.root().join(to));
                done.rename(&source, &target)?;
                done.write(&target, after.as_bytes(), Some(before.clone().into_bytes()))?;
                paths.extend([from.clone(), to.clone()]);
                Some((from.clone(), to.clone()))
            }
            FileStep::Trashed(path) => {
                let trashed = format!(".trash/{}/{path}", free_stamp(vault, now));
                done.rename(&vault.root().join(path), &vault.root().join(&trashed))?;
                paths.extend([path.clone(), trashed]);
                worked
                    .report
                    .database
                    .clone()
                    .map(|into| (path.clone(), into))
            }
        };
        if let Some(went) = went {
            paths.extend(relink_boards_with(vault, &[went], done)?);
        }
        Ok(paths)
    }

    /// What no mode or trust lifts for an agent: the names must do, and none
    /// of the notes may be locked.
    pub(in crate::engine) fn tag_rename_refusals(&self, from: &str, to: &str) -> Result<()> {
        let worked = self.work_out_tag_rename(from, to)?;
        // A template and an automation get nothing but the tag's new name, so
        // they do not stand in the way as they do for an agent's own words.
        let own = |p: &str| {
            crate::vault::in_templates(p)
                || p.strip_prefix(crate::automation::FOLDER)
                    .is_some_and(|rest| rest.starts_with('/'))
        };
        let note = |p: &&String| crate::note_name::is_note(p) && !own(p);
        for path in worked.edits.paths().iter().filter(note) {
            self.writable(path)?;
        }
        Ok(())
    }
}
