//! A failed batch never removes a file it did not create. A note the vault's
//! ignore list keeps out of History has no commit to go back to, so a batch
//! that would rewrite one (a rename relinking it, say) is refused up front, and
//! what a batch really made is still taken away when it fails.

use std::fs;

use kasten_core::Kasten;
use kasten_core::agent::{AgentOp, Session};
use kasten_core::history::History;

use crate::batch_person::{commits, person};
use crate::change_sets::{append, create, open, snapshot};
use crate::common::{NOW, TempVault};

const ALPHA: &str = "inbox/alpha.md";
const KEPT: &str = "private/s.md";
const KEPT_TEXT: &str = "---\ntitle: Secret\ntype: page\n---\nMine, and it links [[Alpha]].\n";

fn batch(ops: Vec<AgentOp>) -> AgentOp {
    AgentOp::Batch {
        ops,
        reason: Some("test".into()),
    }
}

fn rename_alpha() -> AgentOp {
    AgentOp::Rename {
        path: ALPHA.into(),
        title: "Beta".into(),
    }
}

/// The dev vault, plus a note `Alpha` and `private/s.md`, which links to it and
/// which the vault's `.gitignore` keeps out of History.
fn with_kept_out_note() -> (TempVault, Kasten, Session) {
    let (t, k, s) = open();
    let root = t.vault.root();
    let ignore = root.join(".gitignore");
    let mut list = fs::read_to_string(&ignore).unwrap_or_default();
    list.push_str("\nprivate/\n");
    fs::write(&ignore, list).unwrap();
    fs::write(
        root.join(ALPHA),
        "---\ntitle: Alpha\ntype: page\n---\nAlpha.\n",
    )
    .unwrap();
    fs::create_dir_all(root.join("private")).unwrap();
    fs::write(root.join(KEPT), KEPT_TEXT).unwrap();
    k.reindex().unwrap();
    k.commit_external().unwrap();
    let h = History::open(root).unwrap().unwrap();
    assert!(h.blob_at("HEAD", KEPT).unwrap().is_none(), "kept out");
    assert!(h.blob_at("HEAD", ALPHA).unwrap().is_some(), "alpha is held");
    (t, k, s)
}

fn kept_as_it_was(t: &TempVault) {
    assert_eq!(
        fs::read_to_string(t.vault.root().join(KEPT)).unwrap(),
        KEPT_TEXT,
        "the kept-out note is as it was"
    );
}

#[test]
fn a_rename_that_relinks_a_kept_out_note_is_refused_and_the_note_stays_when_a_later_change_fails() {
    let (t, k, s) = with_kept_out_note();
    let files = snapshot(t.vault.root());
    let before = commits(&k);
    k.fail_batch_after(1);
    let ops = vec![rename_alpha(), create("Second", "Body.")];
    let err = k.agent_run(&s, &batch(ops), NOW).unwrap_err().to_string();
    kept_as_it_was(&t);
    assert_eq!(snapshot(t.vault.root()), files, "every byte as it was");
    assert_eq!(commits(&k), before);
    assert!(err.contains("not in History"), "{err}");
    assert!(err.contains("Nothing in the batch was changed"), "{err}");
}

#[test]
fn the_same_when_the_commit_fails() {
    let (t, k, s) = with_kept_out_note();
    let files = snapshot(t.vault.root());
    // A name git will not sign a commit with: the changes are made, then the commit fails.
    let unsignable = Session {
        client: "bad<name>".into(),
        ..s.clone()
    };
    let ops = vec![rename_alpha(), append(ALPHA, "More.")];
    let err = k.agent_run(&unsignable, &batch(ops), NOW);
    assert!(err.is_err());
    kept_as_it_was(&t);
    assert_eq!(snapshot(t.vault.root()), files, "every byte as it was");
}

#[test]
fn the_same_for_a_batch_a_person_runs() {
    let (t, k, _) = with_kept_out_note();
    let files = snapshot(t.vault.root());
    k.fail_batch_after(1);
    let err = person(&k, vec![rename_alpha(), create("Second", "")])
        .unwrap_err()
        .to_string();
    kept_as_it_was(&t);
    assert_eq!(snapshot(t.vault.root()), files, "every byte as it was");
    assert!(err.contains("not in History"), "{err}");
}

#[test]
fn a_file_the_batch_really_made_is_still_taken_away_when_it_fails() {
    let (t, k, s) = with_kept_out_note();
    let files = snapshot(t.vault.root());
    k.fail_batch_after(2);
    let ops = vec![
        create("Made one", "Body one."),
        append(ALPHA, "Appended."),
        create("Made two", "Body two."),
    ];
    let err = k.agent_run(&s, &batch(ops), NOW).unwrap_err().to_string();
    assert!(err.contains("Change 3 of 3"), "{err}");
    assert_eq!(snapshot(t.vault.root()), files, "what it made is gone");
    kept_as_it_was(&t);
    assert!(
        k.list()
            .unwrap()
            .iter()
            .all(|n| !n.title.starts_with("Made"))
    );
}

#[test]
fn a_batch_that_leaves_the_kept_out_note_alone_still_goes_through() {
    let (t, k, s) = with_kept_out_note();
    let ops = vec![append(ALPHA, "Appended."), create("Fine", "Body.")];
    k.agent_run(&s, &batch(ops), NOW).unwrap();
    kept_as_it_was(&t);
}
