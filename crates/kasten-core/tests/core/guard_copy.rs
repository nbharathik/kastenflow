//! Safe mode: an agent works in a copy of the vault, and what it did comes
//! back in one commit, or not at all.

mod limits;

use crate::common;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use common::{NOW, TempVault, dev_vault};
use kasten_core::guard::{CopyChange, CopyPick, FileWhat, GuardSession};
use kasten_core::{Instant, Kasten, ulid_at};

const WELCOME: &str = "library/welcome-to-kasten.md";
const CARD: &str = "projects/photo-organiser/cards/duplicate-score-for-photos.md";
const PAGE: &str = "library/lines.md";
const LINES: &str = "---\nid: lines-1\ntitle: Lines\n---\none\n\ntwo\n\nthree\n";

/// A folder for a copy, which goes when the test is over.
struct Away(PathBuf);

impl Drop for Away {
    fn drop(&mut self) {
        // Only the test's own folder under the system's temporary one.
        let _ = fs::remove_dir_all(&self.0);
    }
}

struct Safe {
    k: Kasten,
    session: GuardSession,
    copy: PathBuf,
    _t: TempVault,
    _away: Away,
}

fn away() -> Away {
    let name = format!("kasten-copy-{}", ulid_at(Instant::now().millis));
    Away(std::env::temp_dir().join(name))
}

/// The dev vault with `more` files in it, and an agent in a copy of it.
fn safe_with(more: &[(&str, &[u8])]) -> Safe {
    let t = dev_vault();
    for (path, bytes) in more {
        put(t.vault.root(), path, bytes);
    }
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let away = away();
    let copy = away.0.join("copy");
    let session = k.guard_start("claude-code", Some(&copy), NOW).unwrap();
    Safe {
        k,
        session,
        copy,
        _t: t,
        _away: away,
    }
}

fn safe() -> Safe {
    safe_with(&[(PAGE, LINES.as_bytes())])
}

fn put(root: &Path, path: &str, bytes: impl AsRef<[u8]>) {
    let file = root.join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, bytes).unwrap();
}

/// Every file of a vault but git's and the cache, with its bytes.
fn all_of(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn below(root: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            let rel = path.strip_prefix(root).unwrap().to_string_lossy();
            let rel = rel.replace('\\', "/");
            if matches!(
                rel.as_str(),
                ".git" | ".kasten/cache" | ".kasten/write.lock"
            ) {
                continue;
            }
            if entry.file_type().unwrap().is_dir() {
                below(root, &path, out);
            } else {
                out.insert(rel, fs::read(path).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    below(root, root, &mut out);
    out
}

impl Safe {
    fn agent(&self, path: &str, bytes: impl AsRef<[u8]>) {
        put(&self.copy, path, bytes);
    }

    fn mine(&self, path: &str, bytes: impl AsRef<[u8]>) {
        put(self.k.root(), path, bytes);
    }

    fn vault(&self, path: &str) -> Vec<u8> {
        fs::read(self.k.root().join(path)).unwrap()
    }

    fn there(&self, path: &str) -> bool {
        self.k.root().join(path).exists()
    }

    fn changes(&self) -> Vec<CopyChange> {
        self.k.copy_report(&self.session.id).unwrap().changes
    }

    fn change(&self, path: &str) -> CopyChange {
        let all = self.changes();
        let found = all.iter().find(|c| c.path == path);
        found.unwrap_or_else(|| panic!("{path} in {all:?}")).clone()
    }

    fn apply(&self) -> Option<String> {
        self.apply_with(&[]).unwrap()
    }

    fn apply_with(&self, picks: &[(&str, CopyPick)]) -> kasten_core::Result<Option<String>> {
        let picks = picks.iter().map(|(p, pick)| ((*p).to_owned(), *pick));
        self.k.apply_copy(&self.session.id, &picks.collect(), NOW)
    }

    fn head(&self) -> String {
        self.k.log(None, 1).unwrap()[0].id.clone()
    }

    fn settled(&self) -> bool {
        let all = self.k.guard_sessions();
        all.iter()
            .find(|s| s.id == self.session.id)
            .unwrap()
            .copy_settled
    }

    /// Applying is refused, and the vault and its history stay as they are.
    fn refused(&self, picks: &[(&str, CopyPick)]) -> String {
        self.k.commit_external().unwrap();
        let (before, head) = (all_of(self.k.root()), self.head());
        let err = self.apply_with(picks).unwrap_err().to_string();
        assert_eq!(all_of(self.k.root()), before, "{err}");
        assert_eq!(self.head(), head);
        assert!(!self.settled() && self.copy.exists());
        err
    }
}

#[test]
fn everything_comes_back_in_one_commit_that_one_undo_takes_back() {
    let picture: Vec<u8> = (0..=255).cycle().take(5000).collect();
    let s = safe_with(&[(PAGE, LINES.as_bytes()), ("assets/a.png", &picture)]);
    let before = all_of(s.k.root());

    let edited = LINES.replace("two", "TWO");
    s.agent(PAGE, &edited);
    s.agent("library/new page.md", "---\ntitle: Brand new\n---\nhello\n");
    s.agent("assets/b.png", [0u8, 159, 146, 150]);
    fs::remove_file(s.copy.join(WELCOME)).unwrap();
    let card = fs::read_to_string(s.copy.join(CARD)).unwrap();
    fs::remove_file(s.copy.join(CARD)).unwrap();
    s.agent("inbox/score.md", format!("{card}\nMoved.\n"));
    fs::rename(s.copy.join("assets/a.png"), s.copy.join("assets/c.png")).unwrap();

    let changes = s.changes();
    let what: Vec<_> = changes
        .iter()
        .map(|c| (c.path.as_str(), c.what, c.conflict || c.refused))
        .collect();
    assert_eq!(
        what,
        [
            ("assets/b.png", FileWhat::Added, false),
            ("assets/c.png", FileWhat::Moved, false),
            ("inbox/score.md", FileWhat::Moved, false),
            (PAGE, FileWhat::Edited, false),
            ("library/new page.md", FileWhat::Added, false),
            (WELCOME, FileWhat::Deleted, false),
        ]
    );
    let page = s.change(PAGE);
    assert_eq!(page.title, "Lines");
    assert_eq!(page.before.as_deref(), Some(LINES));
    assert_eq!(page.after.as_deref(), Some(edited.as_str()));
    assert_eq!(s.change("library/new page.md").title, "Brand new");
    assert_eq!(s.change("assets/b.png").after, None);
    assert_eq!(all_of(s.k.root()), before, "looking changes nothing");

    let commits = s.k.log(None, 100).unwrap().len();
    let commit = s.apply().unwrap();
    let log = s.k.log(None, 100).unwrap();
    assert_eq!(log.len(), commits + 1);
    assert_eq!(log[0].id, commit);
    assert!(log[0].agent);
    assert_eq!(log[0].author, "agent:claude-code");
    assert_eq!(log[0].session.as_deref(), Some(s.session.id.as_str()));

    assert_eq!(s.vault(PAGE), edited.as_bytes());
    assert_eq!(s.vault("assets/b.png"), [0, 159, 146, 150]);
    assert_eq!(s.vault("assets/c.png"), picture);
    assert_eq!(
        s.vault("inbox/score.md"),
        format!("{card}\nMoved.\n").as_bytes()
    );
    for gone in [WELCOME, CARD, "assets/a.png"] {
        assert!(!s.there(gone), "{gone}");
    }
    let trashed = s.k.list_trash().unwrap();
    assert!(trashed.iter().any(|t| t.original == WELCOME), "{trashed:?}");
    assert!(s.settled() && !s.copy.exists());
    assert_eq!(s.k.commit_external().unwrap(), None, "nothing is left over");

    let undone = s.k.undo_commit(&commit, NOW).unwrap();
    assert_eq!(undone.conflict, None);
    assert_eq!(all_of(s.k.root()), before);
}

#[test]
fn a_failure_half_way_leaves_the_vault_as_it_was() {
    let s = safe();
    s.agent(PAGE, LINES.replace("two", "TWO"));
    fs::remove_file(s.copy.join(WELCOME)).unwrap();
    fs::rename(s.copy.join(CARD), s.copy.join("inbox/score.md")).unwrap();
    s.agent("zz/last.md", "last\n");
    // A file stands where the folder of the last one has to go.
    s.mine("zz", "a file of mine");
    s.refused(&[]);

    fs::remove_file(s.k.root().join("zz")).unwrap();
    assert!(s.apply().is_some());
    assert_eq!(s.vault("zz/last.md"), b"last\n");
}

#[test]
fn edits_on_other_lines_are_kept_with_the_agents() {
    let s = safe();
    s.agent(PAGE, LINES.replace("three", "THREE"));
    // Not in history yet: it goes in first, as the person's own.
    s.mine(PAGE, LINES.replace("one", "ONE"));
    assert!(!s.change(PAGE).conflict);
    let commit = s.apply().unwrap();
    let both = LINES.replace("three", "THREE").replace("one", "ONE");
    assert_eq!(s.vault(PAGE), both.as_bytes());
    s.k.undo_commit(&commit, NOW).unwrap();
    assert_eq!(s.vault(PAGE), LINES.replace("one", "ONE").as_bytes());
}

#[test]
fn edits_on_the_same_lines_wait_for_a_pick() {
    for pick in [CopyPick::Mine, CopyPick::Agent] {
        let s = safe();
        let (mine, theirs) = (LINES.replace("two", "mine"), LINES.replace("two", "theirs"));
        s.agent(PAGE, &theirs);
        s.agent("inbox/other.md", "other\n");
        s.mine(PAGE, &mine);
        assert!(s.change(PAGE).conflict);
        assert!(!s.change("inbox/other.md").conflict);
        let said = s.refused(&[]);
        assert!(said.contains(PAGE), "{said}");

        let commit = s.apply_with(&[(PAGE, pick)]).unwrap().unwrap();
        let expected = if pick == CopyPick::Mine {
            &mine
        } else {
            &theirs
        };
        assert_eq!(s.vault(PAGE), expected.as_bytes());
        assert_eq!(s.vault("inbox/other.md"), b"other\n");
        s.k.undo_commit(&commit, NOW).unwrap();
        assert_eq!(s.vault(PAGE), mine.as_bytes());
    }
}

#[test]
fn a_page_one_side_deleted_and_the_other_edited_is_a_conflict() {
    let s = safe();
    fs::remove_file(s.copy.join(PAGE)).unwrap();
    s.mine(PAGE, LINES.replace("two", "mine"));
    s.agent(WELCOME, "the agent's\n");
    fs::remove_file(s.k.root().join(WELCOME)).unwrap();
    assert!(s.change(PAGE).conflict && s.change(WELCOME).conflict);
    s.refused(&[(PAGE, CopyPick::Agent)]);
    s.apply_with(&[(PAGE, CopyPick::Agent), (WELCOME, CopyPick::Agent)])
        .unwrap();
    assert!(!s.there(PAGE));
    assert_eq!(s.vault(WELCOME), b"the agent's\n");
    // What the person wrote is in the trash.
    let trashed = s.k.list_trash().unwrap();
    let page = trashed.iter().find(|t| t.original == PAGE).unwrap();
    let text = s.k.read_trashed(&page.trashed).unwrap();
    assert!(text.contains("mine"), "{text}");
}

#[test]
fn a_name_taken_meanwhile_is_a_conflict() {
    let s = safe();
    s.agent("inbox/new.md", "the agent's\n");
    s.mine("inbox/new.md", "mine\n");
    fs::rename(s.copy.join(PAGE), s.copy.join("inbox/lines.md")).unwrap();
    s.mine("inbox/lines.md", "in the way\n");
    assert!(s.change("inbox/new.md").conflict && s.change("inbox/lines.md").conflict);
    s.refused(&[]);
    let picks = [
        ("inbox/new.md", CopyPick::Mine),
        ("inbox/lines.md", CopyPick::Agent),
    ];
    let commit = s.apply_with(&picks).unwrap().unwrap();
    assert_eq!(s.vault("inbox/new.md"), b"mine\n");
    assert_eq!(s.vault("inbox/lines.md"), LINES.as_bytes());
    assert!(!s.there(PAGE));
    s.k.undo_commit(&commit, NOW).unwrap();
    assert_eq!(s.vault("inbox/lines.md"), b"in the way\n");
    assert_eq!(s.vault(PAGE), LINES.as_bytes());
}

#[test]
fn a_moved_page_brings_the_edits_made_to_it_meanwhile() {
    let s = safe();
    fs::remove_file(s.copy.join(PAGE)).unwrap();
    s.agent("inbox/lines.md", LINES.replace("three", "THREE"));
    s.mine(PAGE, LINES.replace("one", "ONE"));
    let change = s.change("inbox/lines.md");
    assert_eq!((change.what, change.conflict), (FileWhat::Moved, false));
    s.apply().unwrap();
    let both = LINES.replace("three", "THREE").replace("one", "ONE");
    assert_eq!(s.vault("inbox/lines.md"), both.as_bytes());
    assert!(!s.there(PAGE));
}

#[test]
fn odd_names_and_line_endings_come_back_byte_for_byte() {
    let crlf = "---\r\ntitle: Zeilen\r\n---\r\neins\r\n\r\nzwei\r\n\r\ndrei";
    let odd = "library/Übung (1) & 日本 [x]'s.md";
    let s = safe_with(&[(odd, crlf.as_bytes())]);
    assert_eq!(fs::read(s.copy.join(odd)).unwrap(), crlf.as_bytes());
    s.agent(odd, crlf.replace("drei", "DREI"));
    s.agent("inbox/-n  two  spaces 🎈.md", "a\r\nb\n");
    s.mine(odd, crlf.replace("eins", "EINS"));
    s.apply().unwrap();
    let both = crlf.replace("drei", "DREI").replace("eins", "EINS");
    assert_eq!(s.vault(odd), both.as_bytes());
    assert_eq!(s.vault("inbox/-n  two  spaces 🎈.md"), b"a\r\nb\n");
}

#[test]
fn attributes_and_large_files_change_nothing_on_the_way() {
    let big = "a line of a long file\n".repeat(60_000);
    let s = safe_with(&[
        (".gitattributes", b"*.txt eol=crlf\n"),
        ("sources/a.txt", b"one\ntwo\n"),
    ]);
    assert_eq!(
        fs::read(s.copy.join("sources/a.txt")).unwrap(),
        b"one\ntwo\n"
    );
    assert_eq!(s.changes(), []);
    s.agent("sources/big.txt", &big);
    assert_eq!(s.change("sources/big.txt").after, None, "too long to show");
    s.apply().unwrap();
    assert_eq!(s.vault("sources/big.txt"), big.as_bytes());
}

#[test]
fn a_deck_that_cannot_be_used_is_not_taken_over_unseen() {
    let deck = r#"{"title":"Talk","slides":[{"id":"s-1"},{"id":"s-2"}]}"#;
    let s = safe_with(&[
        ("decks/talk.deck", deck.as_bytes()),
        ("inbox/b.canvas", b"{\"nodes\":[],\"edges\":[]}"),
    ]);
    assert_eq!(s.changes(), []);
    s.agent("decks/talk.deck", deck.replace("s-2", "s-1"));
    s.agent("inbox/b.canvas", "{\"nodes\":");
    assert!(s.change("decks/talk.deck").conflict && s.change("inbox/b.canvas").conflict);
    assert_eq!(s.change("decks/talk.deck").title, "Talk");
    let agents = [
        ("decks/talk.deck", CopyPick::Agent),
        ("inbox/b.canvas", CopyPick::Agent),
    ];
    let said = s.refused(&agents);
    assert!(
        said.contains("decks/talk.deck") || said.contains("b.canvas"),
        "{said}"
    );
    s.agent("decks/talk.deck", deck.replace("Talk", "Better"));
    s.apply_with(&[("inbox/b.canvas", CopyPick::Mine)]).unwrap();
    assert_eq!(
        s.vault("decks/talk.deck"),
        deck.replace("Talk", "Better").as_bytes()
    );
}

#[test]
fn a_copy_is_taken_over_once() {
    let s = safe();
    s.agent("inbox/new.md", "new\n");
    s.apply().unwrap();
    let head = s.head();
    assert!(s.apply_with(&[]).is_err());
    assert!(s.k.copy_report(&s.session.id).is_err());
    assert!(s.k.discard_copy(&s.session.id, NOW).unwrap().copy_settled);
    assert_eq!(s.head(), head);
    assert_eq!(s.vault("inbox/new.md"), b"new\n");
}

#[test]
fn two_copies_come_back_one_after_the_other() {
    let s = safe();
    let other = away();
    let second = s.k.guard_start("codex", Some(&other.0), NOW).unwrap();
    s.agent(PAGE, LINES.replace("one", "ONE"));
    put(&other.0, PAGE, LINES.replace("three", "THREE"));
    s.apply().unwrap();
    s.k.apply_copy(&second.id, &BTreeMap::new(), NOW)
        .unwrap()
        .unwrap();
    let both = LINES.replace("three", "THREE").replace("one", "ONE");
    assert_eq!(s.vault(PAGE), both.as_bytes());
}

#[test]
fn nothing_changed_is_no_commit() {
    let s = safe();
    let head = s.head();
    // The person made the same change meanwhile.
    s.agent(PAGE, LINES.replace("two", "TWO"));
    s.mine(PAGE, LINES.replace("two", "TWO"));
    s.k.commit_external().unwrap();
    assert_ne!(s.head(), head);
    assert_eq!(s.apply(), None);
    assert!(s.settled() && !s.copy.exists());
}

#[test]
fn a_vault_on_review_still_gets_the_agents_work_back() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let review = Some(kasten_core::config_keys::AgentMode::Review);
    k.update_config(|c| {
        c.agents.get_or_insert_default().mode = review;
        Ok(())
    })
    .unwrap();
    k.commit_external().unwrap();
    let away = away();
    let copy = away.0.join("copy");
    let session = k.guard_start("codex", Some(&copy), NOW).unwrap();
    let inside = Kasten::open(&copy).unwrap();
    let edit = kasten_core::agent::AgentOp::Append {
        path: "library/welcome-to-kasten.md".into(),
        markdown: "Written in the copy.".into(),
        heading: None,
    };
    let done = inside.agent_run(&session.as_session(), &edit, NOW).unwrap();
    assert!(matches!(done, kasten_core::Outcome::Done { .. }));
    let changes = k.copy_report(&session.id).unwrap().changes;
    assert_eq!(changes.len(), 1);
    // The vault itself still asks first.
    assert_eq!(k.config().agents.as_ref().unwrap().mode, review);
}

#[test]
fn the_rules_in_a_copy_let_the_agent_edit_there() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    k.write_guard_files(NOW).unwrap();
    let away = away();
    let copy = away.0.join("copy");
    let session = k.guard_start("claude-code", Some(&copy), NOW).unwrap();
    for path in [".claude/settings.json", ".codex/config.toml"] {
        let of = |root: &Path| fs::read_to_string(root.join(path)).unwrap();
        assert_ne!(of(k.root()), of(&copy), "{path}");
    }
    let settings = fs::read_to_string(copy.join(".claude/settings.json")).unwrap();
    assert!(!settings.contains("Edit(/**)"), "{settings}");
    assert_eq!(k.copy_report(&session.id).unwrap().changes, []);
}
