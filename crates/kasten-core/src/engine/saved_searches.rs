//! The searches kept outside a tag's own file: collections, a project's
//! views and the queries of smart pages. When a tag, a property or an option
//! gets another name they are found and followed here, each file changed only
//! in the lines that name it.

use serde_json::{Map, Value};

use super::file_edits::FileEdits;
use crate::collections;
use crate::error::Result;
use crate::frontmatter::{join, split};
use crate::loose::Loose;
use crate::note::NoteMeta;
use crate::ops::eol_of;
use crate::props::set_props;
use crate::smart::{MANIFEST_FILE, SmartManifest, sidecar_dir};
use crate::vault::Vault;

/// What kind of search is looked at.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Search {
    /// `query`, `filter`, `sort` and `display`.
    Collection,
    /// A project's saved view: its `filter`, `sort` and `columns`, and the
    /// properties it groups and dates by. Over its tasks when `of` is `tasks`.
    Table,
    /// `tag`, `filter` and `sort`.
    Smart,
}

/// Where searches changed: `follow` is given each as a JSON mapping and says
/// whether it wrote in it.
#[derive(Debug, Default)]
pub(super) struct Followed {
    /// The names of the collections, the titles of the projects and of the
    /// smart pages among them.
    pub collections: Vec<String>,
    pub projects: Vec<String>,
    pub smart: Vec<String>,
}

type Follow<'a> = &'a mut dyn FnMut(Search, &mut Value) -> bool;

impl Followed {
    /// Looks at every search of the vault.
    pub fn of(
        vault: &Vault,
        notes: &[NoteMeta],
        edits: &mut FileEdits,
        follow: Follow,
    ) -> Result<Followed> {
        let mut out = Followed::default();
        out.collections(vault, edits, follow)?;
        for note in notes {
            if note.kind == "project" && note.props.get("overview").is_some_and(Value::is_array) {
                out.tables(vault, note, edits, follow)?;
            }
            if note.kind != "template" {
                out.smart(vault, note, edits, follow)?;
            }
        }
        Ok(out)
    }

    fn collections(&mut self, vault: &Vault, edits: &mut FileEdits, follow: Follow) -> Result<()> {
        for stat in vault.files_in(collections::DIR, ".yaml")? {
            if !collections::is_path(&stat.path) {
                continue;
            }
            let file = vault.file_of(&stat.path, &[".yaml"])?;
            let Some(before) = edits.text(&stat.path, &file) else {
                continue;
            };
            let found = collections::read(&stat.path, &before, stat.modified);
            let raw = serde_saphyr::from_str::<Loose>(before.trim_start_matches('\u{feff}'));
            let (false, Ok(Loose(Value::Object(old)))) = (found.read_only, raw) else {
                continue;
            };
            let mut new = Value::Object(old.clone());
            if !follow(Search::Collection, &mut new) {
                continue;
            }
            let keys: Map<String, Value> = ["query", "filter", "sort", "display"]
                .iter()
                .filter_map(|key| {
                    let now = new.get(*key)?;
                    (old.get(*key) != Some(now)).then(|| ((*key).to_owned(), now.clone()))
                })
                .collect();
            // One this version may not write as it would be is left alone.
            let Ok(after) = collections::edit_text(&before, &keys) else {
                continue;
            };
            self.collections.push(found.name);
            edits.set(&stat.path, file, after);
        }
        Ok(())
    }

    /// A project's saved views, each a line of JSON in the page's `overview`.
    fn tables(
        &mut self,
        vault: &Vault,
        page: &NoteMeta,
        edits: &mut FileEdits,
        follow: Follow,
    ) -> Result<()> {
        let Some(Value::Array(lines)) = page.props.get("overview") else {
            return Ok(());
        };
        let mut changed = false;
        let mut now = Vec::with_capacity(lines.len());
        for line in lines {
            let table = line
                .as_str()
                .and_then(|text| serde_json::from_str::<Value>(text).ok())
                .filter(Value::is_object);
            let Some(mut table) = table else {
                now.push(line.clone());
                continue;
            };
            if follow(Search::Table, &mut table) {
                changed = true;
                now.push(Value::String(table.to_string()));
            } else {
                now.push(line.clone());
            }
        }
        if !changed {
            return Ok(());
        }
        let file = vault.path_of(&page.path)?;
        let Some(before) = edits.text(&page.path, &file) else {
            return Ok(());
        };
        let parts = split(&before);
        let eol = eol_of(&before);
        let edit = Map::from_iter([("overview".to_owned(), Value::Array(now))]);
        let prefix = set_props(parts.prefix, &edit, eol)?;
        let after = join(&prefix, parts.body, eol);
        self.projects.push(page.title.clone());
        edits.set(&page.path, file, after);
        Ok(())
    }

    fn smart(
        &mut self,
        vault: &Vault,
        page: &NoteMeta,
        edits: &mut FileEdits,
        follow: Follow,
    ) -> Result<()> {
        let Some(dir) = sidecar_dir(&page.path) else {
            return Ok(());
        };
        let path = format!("{dir}/{MANIFEST_FILE}");
        if !vault.root().join(&path).is_file() {
            return Ok(());
        }
        let file = vault.tracked_file(&path)?;
        let Some(before) = edits.text(&path, &file) else {
            return Ok(());
        };
        let Ok(old) = crate::smart::parse_manifest(&before) else {
            return Ok(());
        };
        let Ok(mut new) = serde_json::to_value(&old) else {
            return Ok(());
        };
        let mut changed = false;
        if let Some(queries) = new.get_mut("queries").and_then(Value::as_object_mut) {
            for query in queries.values_mut() {
                changed |= follow(Search::Smart, query);
            }
        }
        if !changed {
            return Ok(());
        }
        let Some(after) = serde_json::from_value::<SmartManifest>(new)
            .ok()
            .and_then(|new| crate::smart::ops::manifest_text_after(&before, &new))
        else {
            return Ok(());
        };
        self.smart.push(page.title.clone());
        edits.set(&path, file, after);
        Ok(())
    }
}
