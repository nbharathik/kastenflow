//! What an import wrote is remembered in `.kasten/imports/<project>.json`,
//! in the import's own commit: for each thing in the folder, what it held and
//! what became of it here. The next time the same folder comes, only what is
//! new comes in, into the same project:
//!
//! - what is as it was then stays out, whatever was done with it here;
//! - what changed in the folder is written anew if nobody touched it here,
//!   and is only named if somebody did;
//! - what was removed here stays removed.
//!
//! A folder is the same when at least half of what came in then is in it
//! under the same names, and at least one thing is exactly as it was, or is
//! known by an id of Notion's (a column more changes every row). Undoing
//! an import takes the memory of it back too.

use std::collections::{BTreeMap, HashMap};
use std::fs;

use serde::{Deserialize, Serialize};

use super::ImportKind;
use super::compose::composed;
use super::plan::{Day, Plan, Written, file_hash};
use crate::engine::Kasten;
use crate::error::Result;
use crate::note::content_hash;

pub(crate) const FOLDER: &str = ".kasten/imports";

/// One thing of the folder, and what became of it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Entry {
    /// What it held in the folder; empty for a picture or file.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub hash: String,
    /// Where it went.
    pub path: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub id: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub title: String,
    /// The hash of the file as the import wrote it; empty when it was added
    /// to a day already there.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub written: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct Ledger {
    format: u32,
    kind: ImportKind,
    /// The folder's name, for people reading this file.
    folder: String,
    /// The id of the project's page.
    project: String,
    /// The day of the last import.
    day: String,
    entries: BTreeMap<String, Entry>,
}

/// How something in the folder stands to the earlier import.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Standing {
    New,
    /// Here already and as it was then.
    Same(Entry),
    /// It changed in the folder and is untouched here: written anew.
    Changed(Entry),
    /// It changed on both sides: what is here stays.
    Edited(Entry),
    /// Removed here.
    Gone(Entry),
}

impl Standing {
    /// What became of it, for anything that came in before.
    pub fn entry(&self) -> Option<&Entry> {
        match self {
            Standing::New => None,
            Standing::Same(e) | Standing::Changed(e) | Standing::Edited(e) | Standing::Gone(e) => {
                Some(e)
            }
        }
    }
}

/// The earlier import of the same folder, against the vault as it is now.
#[derive(Debug)]
pub(crate) struct Again {
    /// The project it made, by its title and folder now.
    pub project: String,
    pub folder: String,
    pub project_id: String,
    pub day: String,
    /// The ledger's path in the vault.
    pub file: String,
    standing: HashMap<String, Standing>,
    /// Everything it knew, with paths and titles as they are now.
    entries: BTreeMap<String, Entry>,
}

impl Again {
    pub fn standing(&self, key: &str) -> Standing {
        self.standing.get(key).cloned().unwrap_or(Standing::New)
    }
}

/// How `key` stands, in a first import always new.
pub(crate) fn standing(before: Option<&Again>, key: &str) -> Standing {
    before.map_or(Standing::New, |again| again.standing(key))
}

fn ledgers(kasten: &Kasten, kind: ImportKind) -> Vec<(String, Ledger)> {
    let mut out: Vec<(String, Ledger)> = fs::read_dir(kasten.root().join(FOLDER))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            // One that cannot be read only means that everything is new.
            let mut ledger: Ledger = serde_json::from_slice(&fs::read(entry.path()).ok()?).ok()?;
            // Names were once kept with a Mac's accents, on their own.
            ledger.entries = std::mem::take(&mut ledger.entries)
                .into_iter()
                .map(|(key, entry)| (composed(&key).into_owned(), entry))
                .collect();
            (name.ends_with(".json") && ledger.format == 1 && ledger.kind == kind)
                .then(|| (format!("{FOLDER}/{name}"), ledger))
        })
        .collect();
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

/// Whether a thing is known by the id Notion gave it, which no other has.
fn is_notion_id(key: &str) -> bool {
    key.len() == 32 && key.bytes().all(|b| b.is_ascii_hexdigit())
}

/// The earlier import of the folder that holds `seen` (each thing with its
/// hash), if its project is still here. A project asked for by another name
/// is a new import.
pub(crate) fn find(
    kasten: &Kasten,
    kind: ImportKind,
    seen: &[(String, String)],
    given: Option<&str>,
) -> Result<Option<Again>> {
    let now: HashMap<&str, &str> = seen.iter().map(|(k, h)| (k.as_str(), h.as_str())).collect();
    let index = kasten.index();
    let mut best: Option<(usize, String, Ledger, String, String)> = None;
    for (file, ledger) in ledgers(kasten, kind) {
        let here = ledger
            .entries
            .keys()
            .filter(|key| now.contains_key(key.as_str()))
            .count();
        let exact = ledger
            .entries
            .iter()
            .filter(|(_, e)| !e.hash.is_empty())
            .any(|(key, e)| {
                let hash = now.get(key.as_str());
                hash == Some(&e.hash.as_str()) || hash.is_some() && is_notion_id(key)
            });
        if here * 2 < ledger.entries.len() || !exact {
            continue;
        }
        let Some(page) = index
            .by_id(&ledger.project)?
            .map(|path| index.note(&path))
            .transpose()?
            .flatten()
        else {
            continue;
        };
        let Some(folder) = page.path.strip_suffix("/_project.md") else {
            continue;
        };
        if given.is_some_and(|name| !name.eq_ignore_ascii_case(&page.title)) {
            continue;
        }
        if best.as_ref().is_none_or(|(most, ..)| here > *most) {
            let folder = folder.to_owned();
            best = Some((here, file, ledger, page.title, folder));
        }
    }
    let Some((_, file, ledger, project, folder)) = best else {
        return Ok(None);
    };
    let mut entries = ledger.entries;
    let mut standing = HashMap::new();
    for (key, entry) in &mut entries {
        // A note is found by its id, wherever it was moved and whatever it is called now.
        let mut here = kasten.vault().named_file(&entry.path).is_some();
        if !entry.id.is_empty() {
            let note = index
                .by_id(&entry.id)?
                .map(|path| index.note(&path))
                .transpose()?
                .flatten();
            here = note.is_some();
            if let Some(note) = note {
                entry.path = note.path;
                entry.title = note.title;
            }
        }
        let how = if !here {
            Standing::Gone
        } else if now
            .get(key.as_str())
            .is_none_or(|hash| *hash == entry.hash.as_str())
        {
            Standing::Same
        } else if !entry.written.is_empty()
            && file_hash(kasten.vault(), &entry.path).as_deref() == Some(&entry.written)
        {
            Standing::Changed
        } else {
            Standing::Edited
        };
        standing.insert(key.clone(), how(entry.clone()));
    }
    Ok(Some(Again {
        project,
        folder,
        project_id: ledger.project,
        day: ledger.day,
        file,
        standing,
        entries,
    }))
}

/// The ledger after `plan` was written: what was known before, and what came now.
pub(crate) fn ledger_text(plan: &Plan) -> String {
    let mut entries = plan.known.clone();
    let note = |w: &Written| Entry {
        hash: w.hash.clone(),
        path: w.path.clone(),
        id: w.id.clone(),
        title: w.title.clone(),
        written: content_hash(&w.text),
    };
    for w in plan.notes.iter().chain(&plan.boards) {
        if !w.key.is_empty() {
            entries.insert(w.key.clone(), note(w));
        }
    }
    let day = |d: &Day, hash: &str| Entry {
        hash: hash.to_owned(),
        path: crate::journal_path::day_file(None, &d.date),
        id: String::new(),
        title: d.date.clone(),
        written: if d.exists || d.sources.len() != 1 {
            String::new()
        } else {
            content_hash(&d.text)
        },
    };
    for d in &plan.days {
        for (key, hash) in &d.sources {
            entries.insert(key.clone(), day(d, hash));
        }
    }
    let files = plan.copies.iter().map(|c| (&c.key, &c.path));
    let pdfs = plan.pdfs.iter().map(|p| (&p.key, &p.path));
    for (key, path) in files.chain(pdfs) {
        entries.insert(
            key.clone(),
            Entry {
                path: path.clone(),
                ..Entry::default()
            },
        );
    }
    let Some(head) = &plan.head else {
        return String::new();
    };
    // One entry a line, so history keeps only what changed.
    let quoted = |text: &str| serde_json::Value::from(text).to_string();
    let lines: Vec<String> = entries
        .iter()
        .filter_map(|(key, entry)| {
            let entry = serde_json::to_string(entry).ok()?;
            Some(format!("{}: {entry}", quoted(key)))
        })
        .collect();
    format!(
        "{{\"format\": 1, \"kind\": {}, \"folder\": {}, \"project\": {}, \"day\": {},\n\"entries\": {{\n{}\n}}}}\n",
        serde_json::to_string(&head.kind).unwrap_or_default(),
        quoted(&head.name),
        quoted(&head.project_id),
        quoted(&head.day),
        lines.join(",\n"),
    )
}

impl Again {
    /// What was known, to add to.
    pub fn entries(&self) -> &BTreeMap<String, Entry> {
        &self.entries
    }

    /// How many things of the folder are here and stay as they are; the pages
    /// made for folders are not counted.
    pub fn same(&self) -> usize {
        self.standing
            .iter()
            .filter(|(key, how)| matches!(how, Standing::Same(_)) && !key.ends_with('/'))
            .count()
    }
}
