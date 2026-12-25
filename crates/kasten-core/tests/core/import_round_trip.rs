//! Every kind of import, there and out again: what a person wrote in the
//! source is in the project's Markdown export or in the journal, or the
//! import's report names it. Then the same folder again, a stop halfway, and
//! the undo.

use crate::common;

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::{Actor, History};
use kasten_core::import::{ImportKind, ImportOptions, ImportStage, Imported};

fn fixture(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../fixtures/import")
        .join(name)
}

fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn options() -> ImportOptions {
    ImportOptions {
        kind: None,
        project: Some("Brought in".into()),
        ..ImportOptions::default()
    }
}

fn bring(k: &Kasten, source: &Path) -> Imported {
    k.import(&Actor::Human, source, &options(), NOW).unwrap()
}

/// A folder beside the vault that is gone afterwards.
struct Beside(PathBuf);

impl Beside {
    fn new(t: &common::TempVault, name: &str) -> Beside {
        let parent = t.vault.root().parent().unwrap();
        let id = kasten_core::ulid_at(NOW.millis);
        Beside(parent.join(format!("kasten-{name}-{id}")))
    }

    fn copy_of(t: &common::TempVault, source: &Path) -> Beside {
        let to = Beside::new(t, "source");
        copy(source, &to.0);
        to
    }
}

impl Drop for Beside {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn copy(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let there = to.join(entry.file_name());
        if entry.path().is_dir() {
            copy(&entry.path(), &there);
        } else {
            fs::copy(entry.path(), there).unwrap();
        }
    }
}

/// Every file below `dir` that is text, with its path.
fn texts(dir: &Path, out: &mut Vec<(String, String)>) {
    let mut entries: Vec<PathBuf> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    entries.sort();
    for path in entries {
        let hidden = path
            .file_name()
            .is_some_and(|n| n.to_string_lossy().starts_with('.'));
        if hidden {
            continue;
        }
        if path.is_dir() {
            texts(&path, out);
        } else if let Ok(text) = String::from_utf8(fs::read(&path).unwrap()) {
            out.push((path.to_string_lossy().into_owned(), text));
        }
    }
}

/// Every picture and PDF under `dir`, with what it holds.
fn pictures(dir: &Path, out: &mut Vec<(PathBuf, Vec<u8>)>) {
    for path in fs::read_dir(dir).unwrap().map(|e| e.unwrap().path()) {
        if path.is_dir() {
            pictures(&path, out);
        } else if path
            .extension()
            .is_some_and(|e| e == "png" || e == "jpg" || e == "pdf")
        {
            out.push((path.clone(), fs::read(&path).unwrap()));
        }
    }
}

/// The text without what stands between `<` and `>`.
fn untagged(text: &str) -> String {
    let mut out = String::new();
    let mut inside = false;
    for c in text.chars() {
        match c {
            '<' => inside = true,
            '>' if inside => {
                inside = false;
                out.push(' ');
            }
            c if !inside => out.push(c),
            _ => {}
        }
    }
    out
}

/// The id Notion puts in a file's name.
fn notion_id(word: &str) -> bool {
    word.len() == 32 && word.chars().all(|c| c.is_ascii_hexdigit())
}

/// What a person wrote in a file of the source, without its format's own words.
fn written(path: &str, text: &str) -> String {
    fn strings(value: &serde_json::Value, out: &mut String) {
        match value {
            serde_json::Value::Array(all) => all.iter().for_each(|v| strings(v, out)),
            serde_json::Value::Object(map) => {
                for (key, value) in map {
                    match (key.as_str(), value.as_str()) {
                        ("title" | "string" | "text" | "url", Some(text)) => {
                            out.push_str(text);
                            out.push('\n');
                        }
                        _ => strings(value, out),
                    }
                }
            }
            _ => {}
        }
    }
    if path.ends_with(".json") || path.ends_with(".canvas") {
        let mut out = String::new();
        strings(&serde_json::from_str(text).unwrap(), &mut out);
        return out;
    }
    if path.ends_with(".enex") {
        let mut out = String::new();
        for note in text.split("<content><![CDATA[").skip(1) {
            out.push_str(&untagged(note.split("]]>").next().unwrap()));
        }
        for title in text.split("<title>").skip(1) {
            out.push_str(title.split("</title>").next().unwrap());
            out.push('\n');
        }
        return out;
    }
    // Logseq's own settings, which the import names.
    if path.replace('\\', "/").contains("/logseq/logseq/") {
        return String::new();
    }
    if path.ends_with(".html") {
        return untagged(text);
    }
    // The links in an export write a space as `%20`.
    text.replace("%20", " ")
}

/// The words of a text, and its long numbers: a phone number that loses its
/// first 0 is another one.
fn words(text: &str) -> BTreeSet<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| {
            w.chars().count()
                > if w.chars().any(char::is_alphabetic) {
                    2
                } else {
                    4
                }
        })
        .map(str::to_lowercase)
        .collect()
}

struct Source {
    name: &'static str,
    /// What it is found to be.
    kind: ImportKind,
    /// The words of its format that are said in another way here.
    told_otherwise: &'static str,
}

impl Source {
    fn texts(&self) -> Vec<(String, String)> {
        let path = fixture(self.name);
        let mut out = Vec::new();
        if path.is_dir() {
            texts(&path, &mut out);
        } else {
            out.push((self.name.to_owned(), fs::read_to_string(&path).unwrap()));
        }
        out
    }
}

const fn source(name: &'static str, kind: ImportKind, told_otherwise: &'static str) -> Source {
    Source {
        name,
        kind,
        told_otherwise,
    }
}

const SOURCES: [Source; 11] = [
    source("obsidian", ImportKind::Obsidian, ""),
    // The name of a block, which links to it do without.
    source("obsidian-rich", ImportKind::Obsidian, "lime"),
    source(
        "notion",
        ImportKind::Notion,
        "aside csv pvs yes september august",
    ),
    source(
        "notion-rich",
        ImportKind::Notion,
        "aside csv may september october",
    ),
    source(
        "logseq",
        ImportKind::Logseq,
        "begin end quote tip later now canceled logseq order type number scheduled deadline \
         logbook clock height width annotation color hls embed 1st oct fri sat mon 66fb2c10 444455556666",
    ),
    source(
        "roam",
        ImportKind::Roam,
        "embed youtube 5th claimone1 claimtwo2 headarg01",
    ),
    source("evernote", ImportKind::Evernote, "amp u2vjcmv0"),
    source("evernote/Trips.enex", ImportKind::Evernote, "amp u2vjcmv0"),
    source("bear", ImportKind::Markdown, ""),
    source("apple-notes", ImportKind::Markdown, "amp"),
    source("heptabase", ImportKind::Heptabase, ""),
];

#[test]
fn every_source_goes_there_and_out_again_and_is_taken_back() {
    for source in &SOURCES {
        let (t, k) = open();
        let history = History::open(t.vault.root()).unwrap().unwrap();
        let before = history.tree_id("HEAD").unwrap();
        let theirs = source.texts();
        let done = nothing_is_lost(&t, &k, source, &theirs);
        nothing_comes_twice(&k, source, &done);

        let undone = k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
        let name = source.name;
        assert!(undone.conflict.is_none(), "{name}: {:?}", undone.conflict);
        assert_eq!(history.tree_id("HEAD").unwrap(), before, "{name}");
        // Taken back, it comes in as new again.
        let plan = k.plan_import(&fixture(name), &options(), NOW).unwrap();
        assert!(plan.before.is_none() && plan.notes > 0, "{name}");
        assert!(theirs == source.texts(), "{name} was touched");
    }
}

/// What was written in the source is in the project's Markdown export, in the
/// journal, or named by the import.
fn nothing_is_lost(
    t: &common::TempVault,
    k: &Kasten,
    source: &Source,
    theirs: &[(String, String)],
) -> Imported {
    let name = source.name;
    let mut before = Vec::new();
    texts(&t.vault.root().join("journal"), &mut before);
    let done = bring(k, &fixture(name));
    assert_eq!(done.summary.kind, source.kind, "{name}");

    let out = Beside::new(t, "export");
    k.export_project("brought-in", &out.0, NOW).unwrap();
    if fixture(name).is_dir() {
        let (mut theirs, mut ours) = (Vec::new(), Vec::new());
        pictures(&fixture(name), &mut theirs);
        pictures(&out.0, &mut ours);
        for (path, bytes) in theirs {
            let there = ours.iter().any(|(_, ours)| *ours == bytes);
            assert!(there, "{} is not in the export", path.display());
        }
    }
    let mut got = Vec::new();
    texts(&out.0, &mut got);
    texts(&t.vault.root().join("journal"), &mut got);
    got.retain(|file| !before.contains(file));
    let mut all: String = got
        .iter()
        .map(|(path, text)| format!("{path}\n{text}\n"))
        .collect();
    all.push_str(&done.summary.warnings.join("\n"));
    all.push_str(&done.summary.changes.join("\n"));
    if let Some(dir) = std::env::var_os("KASTEN_SHOW_IMPORT") {
        fs::write(Path::new(&dir).join(name.replace('/', "-")), &all).unwrap();
    }

    let there = words(&all);
    let mut known = words(source.told_otherwise);
    for (path, _) in theirs {
        // The folders files were in are not a person's words.
        let rel = path.strip_prefix(&*fixture(name).to_string_lossy());
        let rel = rel.unwrap_or_default().replace('\\', "/");
        known.extend(words(rel.rsplit_once('/').map_or("", |r| r.0)));
    }
    let mut missing = Vec::new();
    for (path, text) in theirs {
        let lost: Vec<String> = words(&written(path, text))
            .into_iter()
            .filter(|w| !there.contains(w) && !known.contains(w) && !notion_id(w))
            .collect();
        if !lost.is_empty() {
            missing.push(format!("{path} lost {lost:?}"));
        }
    }
    assert!(missing.is_empty(), "{}", missing.join("\n"));
    let problems = k.verify().unwrap().problems;
    let broken: Vec<_> = problems
        .iter()
        .filter(|p| {
            let path = p.path.as_deref().unwrap_or("");
            path.starts_with("projects/brought-in")
                && p.kind != "unresolved-link"
                && !p.detail.contains("Nowhere/Gone.md")
        })
        .collect();
    assert!(broken.is_empty(), "{name}: {broken:?}");
    done
}

fn nothing_comes_twice(k: &Kasten, source: &Source, first: &Imported) {
    let name = source.name;
    let commits = k.log(None, 500).unwrap().len();
    let again = bring(k, &fixture(name));
    let s = again.summary;
    assert_eq!(
        (s.notes, s.days, s.days_appended, s.boards, s.files, s.tags),
        (0, 0, 0, 0, 0, 0),
        "{name}"
    );
    assert_eq!(s.project_path, first.summary.project_path, "{name}");
    assert!(s.before.is_some_and(|b| b.same > 0), "{name}");
    assert_eq!(again.commit, None, "{name}");
    assert_eq!(k.log(None, 500).unwrap().len(), commits, "{name}");
}

#[test]
fn a_later_import_brings_what_is_new_and_keeps_what_was_written_here() {
    let (t, k) = open();
    let source = Beside::copy_of(&t, &fixture("obsidian"));
    let first = bring(&k, &source.0).summary;
    let root = t.vault.root().to_path_buf();
    let page = |rel: &str| root.join("projects/brought-in/pages").join(rel);

    // One edited here, one put in the trash here, one edited there and one new there.
    let mine = k
        .read("projects/brought-in/pages/travel/packing-list.md")
        .unwrap();
    fs::write(
        page("travel/packing-list.md"),
        format!("{}Mine.\n", mine.text),
    )
    .unwrap();
    k.commit_external().unwrap();
    k.trash(
        &Actor::Human,
        "projects/brought-in/pages/travel/index-travel.md",
        NOW,
    )
    .unwrap();
    for (rel, text) in [
        ("Travel/Packing list.md", "Theirs.\n"),
        ("Travel/Index.md", "Changed there.\n"),
        ("Welcome.md", "Changed there, see [[Fresh]].\n"),
        ("Fresh.md", "New, from [[Welcome]].\n"),
    ] {
        fs::write(source.0.join(rel), text).unwrap();
    }
    let second = bring(&k, &source.0);
    let s = &second.summary;
    assert_eq!(
        (s.notes, s.files, s.boards, &s.project_path),
        (2, 0, 0, &first.project_path)
    );
    assert_eq!(s.before.as_ref().unwrap().updated, 1);
    assert!(
        fs::read_to_string(page("welcome.md"))
            .unwrap()
            .ends_with("---\nChanged there, see [[Fresh]].\n")
    );
    assert!(
        fs::read_to_string(page("fresh.md"))
            .unwrap()
            .ends_with("---\nNew, from [[Welcome]].\n")
    );
    let kept = fs::read_to_string(page("travel/packing-list.md")).unwrap();
    assert!(
        kept.ends_with("Mine.\n") && !kept.contains("Theirs"),
        "{kept}"
    );
    assert!(
        !page("travel/index-travel.md").exists(),
        "the trash is respected"
    );
    let told = s.warnings.join("\n");
    assert!(
        told.contains("Packing list") && told.contains("Index (Travel)"),
        "{told}"
    );

    // Undone, the vault is as the first import and the edits left it, so
    // bringing the folder in once more finds the same things new.
    k.undo_commit(&second.commit.unwrap(), NOW).unwrap();
    assert!(!page("fresh.md").exists());
    let third = k.plan_import(&source.0, &options(), NOW).unwrap();
    assert_eq!(third.notes, 2);
}

#[test]
fn a_stop_leaves_nothing_behind_at_any_stage() {
    for stage in [
        ImportStage::Reading,
        ImportStage::Preparing,
        ImportStage::Writing,
    ] {
        let (t, k) = open();
        let history = History::open(t.vault.root()).unwrap().unwrap();
        let mut before = Vec::new();
        texts(t.vault.root(), &mut before);
        let head = history.tree_id("HEAD").unwrap();
        let stopped =
            k.import_watched(&Actor::Human, &fixture("obsidian"), &options(), NOW, &|p| {
                !(p.stage == stage && p.done > 0)
            });
        let told = stopped.unwrap_err().to_string();
        assert!(told.contains("nothing was changed"), "{told}");
        let mut after = Vec::new();
        texts(t.vault.root(), &mut after);
        assert!(before == after, "{stage:?} left files behind");
        assert_eq!(history.tree_id("HEAD").unwrap(), head);
        assert!(!t.vault.root().join(".kasten/imports").exists());
        // And it can start again.
        assert!(bring(&k, &fixture("obsidian")).commit.is_some());
    }
}
