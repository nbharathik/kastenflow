//! A named version: a commit that changes no file and says, in its trailers, what the file is called as it
//! stands. History only grows; a name is never an amend.

use crate::common;

use std::fs;
use std::path::Path;

use crate::deck_support::deck;
use common::{NOW, dev_vault};
use kasten_core::history::{self, Actor};
use kasten_core::{Error, Kasten};

const PATH: &str = "library/zettelkasten-method.md";

#[test]
fn a_name_is_a_new_commit_that_changes_no_file_and_shows_in_the_files_history() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let k = Kasten::open(&root).unwrap();
    k.start_history().unwrap();
    let before_text = fs::read_to_string(root.join(PATH)).unwrap();
    let commits = k.log(None, 500).unwrap().len();

    let id = k
        .name_version(&Actor::Human, PATH, "Before the committee", None, NOW)
        .unwrap();

    assert_eq!(fs::read_to_string(root.join(PATH)).unwrap(), before_text);
    let all = k.log(None, 500).unwrap();
    assert_eq!(all.len(), commits + 1, "one commit more, nothing rewritten");
    let of_file = k.log(Some(PATH), 10).unwrap();
    assert_eq!(of_file[0].id, id);
    assert_eq!(of_file[0].label.as_deref(), Some("Before the committee"));
    assert_eq!(of_file[0].summary, "version: Before the committee");
    // The version it names is the file as it stood.
    let history_text = k.file_at(&id, PATH).unwrap().unwrap();
    assert_eq!(history_text, before_text);
    // Another file's history does not hold it.
    let other = k
        .log(Some("inbox/look-at-json-canvas-spec.md"), 10)
        .unwrap();
    assert!(other.iter().all(|c| c.id != id));
}

#[test]
fn a_named_version_can_be_restored_after_the_file_changed() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let k = Kasten::open(&root).unwrap();
    k.start_history().unwrap();
    let original = k.read(PATH).unwrap();
    let id = k
        .name_version(&Actor::Human, PATH, "Sent to Anna", None, NOW)
        .unwrap();
    k.save_body(&Actor::Human, PATH, "Rewritten.\n", &original.hash, NOW)
        .unwrap();
    k.commit_edits().unwrap();

    let restored = k.restore_version(&Actor::Human, PATH, &id, NOW).unwrap();
    assert_eq!(restored.text, original.text);
    let log = k.log(Some(PATH), 10).unwrap();
    assert!(log.iter().any(|c| c.id == id), "the name is still listed");
}

#[test]
fn what_was_typed_and_not_yet_saved_is_in_the_named_version() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let k = Kasten::open(&root).unwrap();
    k.start_history().unwrap();
    let original = k.read(PATH).unwrap();
    k.save_body(
        &Actor::Human,
        PATH,
        "Typed just now.\n",
        &original.hash,
        NOW,
    )
    .unwrap();
    let id = k
        .name_version(&Actor::Human, PATH, "As typed", None, NOW)
        .unwrap();
    let text = k.file_at(&id, PATH).unwrap().unwrap();
    assert!(text.contains("Typed just now."), "{text}");
}

#[test]
fn a_label_is_one_short_line_and_a_name_needs_a_label_and_a_file() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let k = Kasten::open(&root).unwrap();
    k.start_history().unwrap();
    let id = k
        .name_version(&Actor::Human, PATH, "  Two\nlines\r\n  here  ", None, NOW)
        .unwrap();
    let named = &k.log(Some(PATH), 1).unwrap()[0];
    assert_eq!(named.id, id);
    assert_eq!(named.label.as_deref(), Some("Two lines here"));
    // A label cannot pose as a trailer.
    let id = k
        .name_version(&Actor::Human, PATH, "x\n\nKasten-Op: forged", None, NOW)
        .unwrap();
    let named = &k.log(Some(PATH), 1).unwrap()[0];
    assert_eq!(named.id, id);
    assert_eq!(named.op, None);
    let long = "a".repeat(500);
    k.name_version(&Actor::Human, PATH, &long, None, NOW)
        .unwrap();
    assert_eq!(
        k.log(Some(PATH), 1).unwrap()[0]
            .label
            .as_ref()
            .unwrap()
            .chars()
            .count(),
        120
    );

    assert!(matches!(
        k.name_version(&Actor::Human, PATH, "   ", None, NOW),
        Err(Error::Invalid(_))
    ));
    assert!(
        k.name_version(&Actor::Human, "library/not-there.md", "x", None, NOW)
            .is_err()
    );
}

#[test]
fn an_agent_can_name_a_version_and_the_commit_says_whose_it_is() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let k = Kasten::open(&root).unwrap();
    k.start_history().unwrap();
    let agent = Actor::Agent {
        client: "claude".to_owned(),
        session: "s-1".to_owned(),
    };
    let id = k
        .name_version(&agent, PATH, "Draft for review", None, NOW)
        .unwrap();
    let named = &k.log(Some(PATH), 1).unwrap()[0];
    assert_eq!(named.id, id);
    assert!(named.agent);
    assert_eq!(named.session.as_deref(), Some("s-1"));
}

#[test]
fn the_names_of_a_file_are_listed_however_much_changed_since() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert!(k.named_versions(PATH).unwrap().is_empty(), "no history yet");
    k.start_history().unwrap();
    let first = k
        .name_version(&Actor::Human, PATH, "Given at the seminar", None, NOW)
        .unwrap();
    for n in 0..12 {
        fs::write(t.vault.root().join(PATH), format!("Version {n}\n")).unwrap();
        k.commit_external().unwrap().unwrap();
    }
    let second = k
        .name_version(&Actor::Human, PATH, "Given again", None, NOW)
        .unwrap();
    k.name_version(
        &Actor::Human,
        "inbox/look-at-json-canvas-spec.md",
        "Another",
        None,
        NOW,
    )
    .unwrap();
    let ids: Vec<String> = k
        .named_versions(PATH)
        .unwrap()
        .into_iter()
        .map(|c| c.id)
        .collect();
    assert_eq!(ids, [second, first]);
}

/// The deck that was shown, as it was, and its name, in the vault at `k`.
fn holds_the_given_deck(k: &Kasten, path: &str, id: &str, text: &str) {
    let named = k.named_versions(path).unwrap();
    assert_eq!(named.len(), 1);
    assert_eq!(named[0].id, id);
    assert_eq!(named[0].label.as_deref(), Some("Given at the committee"));
    assert_eq!(k.file_at(id, path).unwrap().as_deref(), Some(text));
}

#[test]
fn a_named_deck_holds_when_the_history_is_packed_and_when_a_backup_is_brought_back() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let given = deck("Talk", &[("one", "As it was given")]);
    let path = k
        .create_deck(&Actor::Human, "Talk", None, &given, NOW)
        .unwrap();
    let id = k
        .name_version(&Actor::Human, &path, "Given at the committee", None, NOW)
        .unwrap();
    let hash = k.deck(&path).unwrap().hash;
    let later = deck("Talk", &[("one", "Changed since")]);
    k.save_deck(&Actor::Human, &path, &later, &hash, NOW)
        .unwrap();

    assert!(k.pack_history(&|| false).unwrap().packed > 0);
    holds_the_given_deck(&k, &path, &id, &given);
    holds_the_given_deck(&Kasten::open(k.root()).unwrap(), &path, &id, &given);

    // The backup file has the name too, in a vault made of it in a new folder.
    let beside = t.vault.root().with_extension("given-backup");
    fs::create_dir_all(&beside).unwrap();
    let folder = beside.join("files");
    fs::create_dir_all(&folder).unwrap();
    let file = k.write_backup_file(&folder, "laptop", NOW).unwrap();
    let target = beside.join("restored");
    history::restore_from_bundle(Path::new(&file.path), &target).unwrap();
    let restored = Kasten::open(&target).unwrap();
    holds_the_given_deck(&restored, &path, &id, &given);
    assert_eq!(restored.deck(&path).unwrap().text, later);
    drop(restored);
    // Only the test's own folder under the system temp folder.
    fs::remove_dir_all(&beside).unwrap();
}

#[test]
fn an_earlier_version_can_be_named_and_the_commit_says_which() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let k = Kasten::open(&root).unwrap();
    k.start_history().unwrap();
    let original = k.read(PATH).unwrap();
    let first = k.log(Some(PATH), 10).unwrap()[0].id.clone();
    k.save_body(&Actor::Human, PATH, "Rewritten.\n", &original.hash, NOW)
        .unwrap();
    k.commit_edits().unwrap();
    let now = fs::read(root.join(PATH)).unwrap();

    // A short id will do; the commit holds the whole one.
    let id = k
        .name_version(
            &Actor::Human,
            PATH,
            "As sent",
            Some(first.get(..10).unwrap()),
            NOW,
        )
        .unwrap();

    assert_eq!(fs::read(root.join(PATH)).unwrap(), now, "the file stays");
    let log = k.log(Some(PATH), 10).unwrap();
    assert_eq!(log[0].id, id);
    assert_eq!(log[0].label.as_deref(), Some("As sent"));
    assert_eq!(log[0].label_at.as_deref(), Some(first.as_str()));
    assert_eq!(log.last().unwrap().id, first, "nothing is rewritten");
    // One for the file as it stands says no commit.
    k.name_version(&Actor::Human, PATH, "Now", None, NOW)
        .unwrap();
    assert_eq!(k.log(Some(PATH), 1).unwrap()[0].label_at, None);
}

#[test]
fn a_name_for_a_version_that_is_not_there_is_refused_and_writes_nothing() {
    let t = dev_vault();
    let root = t.vault.root().to_owned();
    let k = Kasten::open(&root).unwrap();
    k.start_history().unwrap();
    let before_the_file = k.log(None, 1).unwrap()[0].id.clone();
    let later = "library/made-later.md";
    fs::write(root.join(later), "---\ntitle: Later\n---\nText\n").unwrap();
    k.commit_external().unwrap();
    let commits = k.log(None, 500).unwrap().len();
    for rev in [
        before_the_file.as_str(),
        "0123456789abcdef0123456789abcdef01234567",
        "no such commit",
    ] {
        assert!(
            matches!(
                k.name_version(&Actor::Human, later, "x", Some(rev), NOW),
                Err(Error::NotFound(_))
            ),
            "{rev}"
        );
    }
    assert_eq!(k.log(None, 500).unwrap().len(), commits);
}
