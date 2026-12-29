//! Notes the person's own `.gitignore` names: saving one, moving it to the
//! trash or restoring it never puts it into history, so never into a backup.

use std::fs;

use crate::common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::{Actor, History};

const DIARY: &str = "private/diary.md";

fn vault() -> (TempVault, Kasten) {
    let t = dev_vault();
    let root = t.vault.root();
    fs::create_dir_all(root.join("private")).unwrap();
    let k = Kasten::open(root).unwrap();
    k.start_history().unwrap();
    let list = root.join(".gitignore");
    let rules = fs::read_to_string(&list).unwrap_or_default();
    fs::write(&list, format!("{rules}\nprivate/\n")).unwrap();
    fs::write(root.join(DIARY), "---\ntitle: Diary\n---\nOnly for me.\n").unwrap();
    k.reindex().unwrap();
    k.commit_external().unwrap();
    (t, k)
}

/// Whether the newest entry holds any file with the diary's words.
fn in_history(t: &TempVault) -> bool {
    let root = t.vault.root();
    let history = History::open(root).unwrap().unwrap();
    let trashed = fs::read_dir(root.join(".trash"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|dir| format!(".trash/{}/{DIARY}", dir.file_name().to_string_lossy()));
    std::iter::once(DIARY.to_owned())
        .chain(trashed)
        .any(|path| history.blob_at("HEAD", &path).unwrap().is_some())
}

#[test]
fn a_note_an_ignore_list_names_stays_out_of_history_when_it_is_saved_and_trashed() {
    let (t, k) = vault();
    let file = t.vault.root().join(DIARY);
    let note = k.read(DIARY).unwrap();
    k.save_body(
        &Actor::Human,
        DIARY,
        "Only for me, still.\n",
        &note.hash,
        NOW,
    )
    .unwrap();
    k.commit_edits().unwrap();
    assert!(fs::read_to_string(&file).unwrap().contains("still"));
    assert!(!in_history(&t));
    assert_eq!(k.health(NOW.millis).kept_out, [DIARY]);

    let gone = k.trash(&Actor::Human, DIARY, NOW).unwrap();
    assert!(!file.exists());
    assert!(!in_history(&t), "nor from the trash");
    k.restore_trashed(&Actor::Human, &gone).unwrap();
    assert!(fs::read_to_string(&file).unwrap().contains("still"));
    assert!(!in_history(&t));
}

#[test]
fn a_note_history_has_goes_on_being_kept_after_a_rule_names_it() {
    let (t, k) = vault();
    let root = t.vault.root();
    let list = root.join(".gitignore");
    let rules = fs::read_to_string(&list).unwrap();
    fs::write(&list, format!("{rules}library/\n")).unwrap();
    let path = fs::read_dir(root.join("library"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .find(|name| name.ends_with(".md"))
        .map(|name| format!("library/{name}"))
        .unwrap();
    let note = k.read(&path).unwrap();
    k.save_body(&Actor::Human, &path, "New words.\n", &note.hash, NOW)
        .unwrap();
    k.commit_edits().unwrap();
    let history = History::open(root).unwrap().unwrap();
    let kept = history.blob_at("HEAD", &path).unwrap().unwrap();
    assert!(String::from_utf8_lossy(&kept).contains("New words."));
    assert_eq!(k.health(NOW.millis).kept_out, [DIARY]);
}

/// A project cloned into the vault brings its own ignore list along.
#[test]
fn notes_the_list_of_a_cloned_project_keeps_out_are_named() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let cloned = t.vault.root().join("projects/cloned");
    fs::create_dir_all(cloned.join("docs")).unwrap();
    fs::write(cloned.join(".gitignore"), "drafts.md\n").unwrap();
    for page in ["docs/drafts.md", "docs/guide.md"] {
        fs::write(cloned.join(page), "Words.\n").unwrap();
    }
    k.reindex().unwrap();
    k.commit_external().unwrap().expect("the others go in");
    assert_eq!(
        k.health(NOW.millis).kept_out,
        ["projects/cloned/docs/drafts.md"]
    );
}
