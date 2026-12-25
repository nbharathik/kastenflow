//! Search in old versions: what was taken out of a note is found with its
//! day, who took it out and the commit; what is in the note is not.

use crate::common;

use std::fs;
use std::path::Path;

use common::{NOW, TempVault, dev_vault};
use kasten_core::history::{Actor, History};
use kasten_core::{Kasten, OldText};

const PAGE: &str = "library/harbour.md";
const FILE: &str = ".kasten/cache/old-text.sqlite";
const HOLIDAY: &str = "Anna keeps the harbour key under the blue flowerpot.";

struct Setting {
    t: TempVault,
    k: Kasten,
    h: History,
}

impl Setting {
    fn new() -> Setting {
        let t = dev_vault();
        let k = Kasten::open(t.vault.root()).unwrap();
        k.start_history().unwrap();
        let h = History::open(t.vault.root()).unwrap().unwrap();
        Setting { t, k, h }
    }

    fn root(&self) -> &Path {
        self.t.vault.root()
    }

    /// Writes the page and commits it.
    fn write(&self, path: &str, body: &str, by: &Actor) -> String {
        let text = format!("---\ntitle: Harbour\n---\n{body}\n");
        fs::write(self.root().join(path), text).unwrap();
        self.commit(&[path], by)
    }

    fn commit(&self, paths: &[&str], by: &Actor) -> String {
        let paths: Vec<String> = paths.iter().map(|p| (*p).to_owned()).collect();
        self.h.commit(&paths, "edit", by, "edit").unwrap().unwrap()
    }

    fn read(&self) {
        while self.k.read_old_text().unwrap() {}
    }

    fn find(&self, query: &str) -> Vec<OldText> {
        self.read();
        self.k.search_old_text(query, 20).unwrap()
    }
}

fn agent() -> Actor {
    Actor::Agent {
        client: "claude-code".into(),
        session: "S1".into(),
    }
}

#[test]
fn a_removed_sentence_is_found_with_its_day_who_and_commit() {
    let s = Setting::new();
    let rest = "The boats go out at dawn.";
    let had = s.write(PAGE, &format!("{rest} {HOLIDAY}"), &Actor::Human);
    let cut = s.write(PAGE, rest, &agent());
    s.write(
        PAGE,
        &format!("{rest}\n\nNew words since then."),
        &Actor::Human,
    );

    let found = s.find("flowerp HARBOUR");
    assert_eq!(found.len(), 1, "{found:?}");
    let hit = &found[0];
    assert_eq!(hit.text, HOLIDAY);
    assert_eq!((hit.path.as_str(), hit.title.as_str()), (PAGE, "Harbour"));
    assert_eq!((&hit.commit, &hit.before), (&cut, &had));
    assert_eq!(hit.by.as_deref(), Some("claude-code"));
    assert!(!hit.gone);
    let info = s.h.commit_info(&cut).unwrap();
    assert_eq!(hit.removed, info.time);
    let lit: Vec<&str> = hit
        .marks
        .iter()
        .map(|[a, b]| &hit.text[*a as usize..*b as usize])
        .collect();
    assert_eq!(lit, ["harbour", "flowerpot"]);

    let state = s.k.old_text_state().unwrap();
    assert!(state.on && state.ready);
    assert_eq!((state.read, state.total), (4, 4));
    // All words are asked for, and filters count.
    assert!(s.find("flowerpot submarine").is_empty());
    assert!(s.find("flowerpot before:2001-01-01").is_empty());
    assert_eq!(s.find("flowerpot after:2001-01-01 type:page").len(), 1);
}

#[test]
fn text_that_is_in_the_note_is_no_hit() {
    let s = Setting::new();
    s.write(
        PAGE,
        &format!("{HOLIDAY}\n\nThe boats go out."),
        &Actor::Human,
    );
    s.write(
        PAGE,
        &format!("The boats go out.\n\n- {HOLIDAY}"),
        &Actor::Human,
    );
    assert!(s.find("flowerpot").is_empty(), "moved");
    s.write(PAGE, "The boats go out.", &Actor::Human);
    assert_eq!(s.find("flowerpot").len(), 1);
    // Back in the file, committed or not.
    fs::write(s.root().join(PAGE), format!("## {HOLIDAY}\n")).unwrap();
    assert!(s.find("flowerpot").is_empty());
}

#[test]
fn typing_over_many_commits_leaves_little() {
    let s = Setting::new();
    let words: Vec<String> = (0..60).map(|n| format!("harpoon{n}")).collect();
    for n in 1..=words.len() {
        s.write(PAGE, &words[..n].join(" "), &Actor::Human);
    }
    assert!(s.find("harpoon1").is_empty());
    s.write(PAGE, "All of it went.", &Actor::Human);
    assert_eq!(s.find("harpoon1").len(), 1);
    // Taken out twice, it is one find: the last time.
    s.write(PAGE, &words.join(" "), &Actor::Human);
    let last = s.write(PAGE, "All of it went again.", &agent());
    let found = s.find("harpoon1");
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].commit, last);
}

#[test]
fn a_page_in_the_trash_is_found_as_gone_and_not_once_it_is_back() {
    let s = Setting::new();
    s.write(PAGE, HOLIDAY, &Actor::Human);
    let trashed = s.k.trash(&Actor::Human, PAGE, NOW).unwrap();
    let found = s.find("flowerpot");
    assert_eq!(found.len(), 1);
    assert!(found[0].gone);
    assert_eq!(found[0].title, "Harbour");
    let old = s.h.file_at(&found[0].before, &found[0].path).unwrap();
    assert!(old.unwrap().contains(HOLIDAY));
    s.k.restore_trashed(&Actor::Human, &trashed).unwrap();
    assert!(s.find("flowerpot").is_empty());
}

#[test]
fn a_renamed_page_keeps_what_was_taken_out_of_it() {
    let s = Setting::new();
    let rest = "The boats go out at dawn.\n\nThey are back by noon.";
    s.write(PAGE, &format!("{rest}\n\n{HOLIDAY}"), &Actor::Human);
    s.write(PAGE, rest, &Actor::Human);
    let to = "library/port.md";
    fs::rename(s.root().join(PAGE), s.root().join(to)).unwrap();
    s.commit(&[PAGE, to], &Actor::Human);
    let found = s.find("flowerpot");
    assert_eq!(found.len(), 1);
    assert_eq!((found[0].path.as_str(), found[0].gone), (to, false));
}

#[test]
fn a_merge_does_not_take_out_again_what_one_side_did() {
    let s = Setting::new();
    let rest = "The boats go out at dawn.";
    s.write(PAGE, &format!("{rest}\n\n{HOLIDAY}"), &Actor::Human);
    let repo = git2::Repository::open(s.root()).unwrap();
    let base = repo.head().unwrap().peel_to_commit().unwrap();
    let cut = s.write(PAGE, rest, &agent());
    let ours = repo.head().unwrap().peel_to_commit().unwrap();
    // The other side touched something else.
    let who = git2::Signature::now("Someone", "s@localhost").unwrap();
    let theirs = repo
        .commit(None, &who, &who, "other", &base.tree().unwrap(), &[&base])
        .unwrap();
    let theirs = repo.find_commit(theirs).unwrap();
    let parents = [&ours, &theirs];
    repo.commit(
        Some("HEAD"),
        &who,
        &who,
        "join",
        &ours.tree().unwrap(),
        &parents,
    )
    .unwrap();
    let found = s.find("flowerpot");
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].commit, cut);
}

#[test]
fn a_file_that_is_deleted_or_damaged_is_made_again() {
    let s = Setting::new();
    s.write(PAGE, HOLIDAY, &Actor::Human);
    s.write(PAGE, "Nothing of it is left.", &Actor::Human);
    assert_eq!(s.find("flowerpot").len(), 1);
    let file = s.root().join(FILE);
    fs::remove_file(&file).unwrap();
    assert!(s.k.search_old_text("flowerpot", 5).unwrap().is_empty());
    assert!(!s.k.old_text_state().unwrap().ready);
    assert_eq!(s.find("flowerpot").len(), 1);

    fs::write(&file, vec![7u8; 40_000]).unwrap();
    assert!(s.k.search_old_text("flowerpot", 5).unwrap().is_empty());
    // Another run of the app reads it all again.
    let again = Kasten::open(s.root()).unwrap();
    while again.read_old_text().unwrap() {}
    assert_eq!(again.search_old_text("flowerpot", 5).unwrap().len(), 1);
}

#[test]
fn off_removes_the_file_and_changes_nothing_else() {
    let s = Setting::new();
    s.write(PAGE, HOLIDAY, &Actor::Human);
    s.write(PAGE, "Nothing of it is left.", &Actor::Human);
    s.read();
    let (head, file) = (s.h.head(), s.root().join(FILE));
    assert!(file.exists());
    assert!(!s.k.set_old_text(false).unwrap().on);
    assert!(!file.exists());
    assert!(s.find("flowerpot").is_empty());
    assert!(!file.exists());
    assert!(!Kasten::open(s.root()).unwrap().old_text_state().unwrap().on);
    assert!(s.k.set_old_text(true).unwrap().on);
    assert_eq!(s.find("flowerpot").len(), 1);
    assert_eq!(s.h.head(), head);
    assert!(s.h.dirty().unwrap().is_empty());
}

#[test]
fn a_vault_without_history_answers_empty() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert!(!k.read_old_text().unwrap());
    assert!(k.search_old_text("anything", 5).unwrap().is_empty());
    let state = k.old_text_state().unwrap();
    assert!(state.on && state.ready);
    assert!(!t.vault.root().join(FILE).exists());
}

/// Not a check but a measure: `cargo test --release -- --ignored --nocapture`.
#[test]
#[ignore = "a measure, to run by hand"]
fn measures_a_long_history() {
    let s = Setting::new();
    let line = |n: usize| {
        format!(
            "Sentence {n} speaks of topic{} and place{} at length, for the sake of its size.",
            n % 97,
            n % 389
        )
    };
    for n in 0..5_000usize {
        let body: Vec<String> = (n..n + 40).map(|i| line(i * 7)).collect();
        s.write(
            &format!("library/m{}.md", n % 50),
            &body.join("\n\n"),
            &Actor::Human,
        );
    }
    let (began, mut steps, mut longest) = (std::time::Instant::now(), 0, 0);
    loop {
        let step = std::time::Instant::now();
        let left = s.k.read_old_text().unwrap();
        longest = longest.max(step.elapsed().as_millis());
        steps += 1;
        if !left {
            break;
        }
    }
    println!(
        "read in {:?}, {steps} steps, longest {longest} ms",
        began.elapsed()
    );
    let size = fs::metadata(s.root().join(FILE)).unwrap().len();
    println!("file {} KB", size / 1024);
    let idle = std::time::Instant::now();
    s.k.read_old_text().unwrap();
    println!("nothing to read: {:?}", idle.elapsed());
    for query in ["s", "topic3 place38", "topic42", "nowhere"] {
        let asked = std::time::Instant::now();
        let hits = s.k.search_old_text(query, 30).unwrap().len();
        println!("{query:?}: {hits} in {:?}", asked.elapsed());
    }
}
