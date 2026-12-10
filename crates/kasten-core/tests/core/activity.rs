//! The status bar's look at the vault: only what the bar shows (the backup,
//! copies a conflict left, proposals, files the index has not taken), without
//! the walks and counts of the full health report.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::agent::{AgentOp, Session};
use kasten_core::history::Actor;
use kasten_core::{Kasten, Outcome};

const PLAN: &str = "library/plan.md";

fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    k.memo_walks();
    (t, k)
}

/// A copy of a note a sync left, and a copy of a board.
fn leave_conflicts(t: &common::TempVault, k: &Kasten) -> Vec<String> {
    let made = [
        "library/plan (conflict 2026-10-06 09-30).md",
        "projects/photo-organiser/boards/made (conflict 2026-10-06 09-30).canvas",
    ];
    fs::write(t.vault.root().join(made[0]), "Copy\n").unwrap();
    fs::write(
        t.vault.root().join(made[1]),
        "{\"nodes\":[],\"edges\":[]}\n",
    )
    .unwrap();
    let paths: Vec<String> = made.iter().map(|p| (*p).to_owned()).collect();
    k.outside_changes(&paths, NOW.millis);
    paths
}

#[test]
fn says_what_the_bar_shows_as_the_full_report_does() {
    let (t, k) = open();
    let copies = leave_conflicts(&t, &k);
    let long: String = (0..30)
        .map(|n| format!("Line {n} of the plan with some words.\n"))
        .collect();
    fs::write(
        t.vault.path_of(PLAN).unwrap(),
        format!("---\ntitle: Plan\n---\n## Details\n\n{long}"),
    )
    .unwrap();
    k.reindex().unwrap();
    let session = Session::start("claude-code", NOW);
    let wipe = AgentOp::ReplaceSection {
        path: PLAN.into(),
        heading: "Details".into(),
        markdown: "Gone.".into(),
    };
    assert!(matches!(
        k.agent_run(&session, &wipe, NOW).unwrap(),
        Outcome::PendingReview { .. }
    ));

    let health = k.health(NOW.millis);
    let activity = k.activity(NOW.millis);
    assert_eq!(activity.backup, health.backup);
    assert_eq!(activity.backup_file, health.backup_file);
    assert_eq!(activity.proposals, health.proposals);
    assert_eq!(activity.proposals, 1);
    assert_eq!(activity.conflicts, health.conflicts);
    for copy in &copies {
        assert!(activity.conflicts.contains(copy), "{copy}");
    }
    assert_eq!(activity.index.unindexed, health.index.unindexed);

    let json = serde_json::to_value(&activity).unwrap();
    for key in ["backup", "backupFile", "proposals", "conflicts", "index"] {
        assert!(json.get(key).is_some(), "missing {key} in {json}");
    }
    assert_eq!(json["index"], serde_json::json!({ "unindexed": 0 }));
}

#[test]
fn makes_no_walk_once_the_lists_are_kept_and_one_after_a_board_changes() {
    let (_t, k) = open();
    // The first look fills the lists, as the first health report does.
    k.activity(NOW.millis);
    let walks = k.vault_walks();
    for _ in 0..5 {
        k.activity(NOW.millis);
    }
    assert_eq!(k.vault_walks(), walks);

    // A note saved while typing is in none of the lists.
    let path = "library/zettelkasten-method.md";
    let note = k.read(path).unwrap();
    k.save_body(&Actor::Human, path, "Typed.\n", &note.hash, NOW)
        .unwrap();
    k.activity(NOW.millis);
    assert_eq!(k.vault_walks(), walks, "a note save causes no walk");

    k.create_board(&Actor::Human, "Fresh board", None, NOW)
        .unwrap();
    k.activity(NOW.millis);
    assert_eq!(k.vault_walks(), walks + 1);
}

#[test]
fn counts_nothing_and_reads_only() {
    let (t, k) = open();
    let before = k.revision();
    let log = k.has_history();
    let a = k.activity(NOW.millis);
    let b = k.activity(NOW.millis);
    assert_eq!(a, b);
    assert_eq!(k.revision(), before);
    assert_eq!(k.has_history(), log);
    assert!(a.conflicts.is_empty() && a.proposals == 0 && a.index.unindexed == 0);
    drop(t);
}
