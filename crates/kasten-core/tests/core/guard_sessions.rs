//! A stand-in agent that ignores the rules, while the app watches: what it
//! edits, deletes and moves past the tools is seen, signed with its session,
//! put back or taken back, and nothing is lost, git's history included.

use crate::common;

use std::fs;
use std::path::Path;
use std::process::Command;

use common::{TempVault, dev_vault};
use kasten_core::agent::AgentOp;
use kasten_core::guard::{FileWhat, GuardKind, GuardSession, adopted};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};

const WELCOME: &str = "library/welcome-to-kasten.md";
const PLAN: &str = "inbox/plan.md";

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    fs::create_dir_all(k.root().join("inbox")).unwrap();
    fs::write(
        k.root().join(PLAN),
        "---\ntitle: Plan\n---\n\n# Plan\n\nFirst this, then that.\n",
    )
    .unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn start(k: &Kasten, client: &str) -> GuardSession {
    k.guard_start(client, None, Instant::now()).unwrap()
}

fn text(k: &Kasten, path: &str) -> String {
    fs::read_to_string(k.root().join(path)).unwrap()
}

/// What the agent does straight in a file, and the app hearing of it.
fn edit(k: &Kasten, path: &str, text: &str) {
    fs::write(k.root().join(path), text).unwrap();
    heard(k, &[path]);
}

fn heard(k: &Kasten, paths: &[&str]) {
    let paths: Vec<String> = paths.iter().map(|p| (*p).to_owned()).collect();
    k.outside_changes(&paths, Instant::now().millis);
}

/// The clock after the quiet spell.
fn quiet(k: &Kasten) {
    k.commit_tick(Instant::now().millis + 5_000).unwrap();
}

fn git(root: &Path, args: &[&str]) {
    let done = Command::new("git")
        .args(["-c", "user.name=Somebody", "-c", "user.email=a@b.c"])
        .args(args)
        .current_dir(root)
        .output()
        .unwrap();
    assert!(
        done.status.success(),
        "{}",
        String::from_utf8_lossy(&done.stderr)
    );
}

fn append(path: &str) -> AgentOp {
    AgentOp::Append {
        path: path.into(),
        markdown: "Added through the tool.".into(),
        heading: None,
    }
}

#[test]
fn an_outside_edit_is_signed_with_the_session_and_taken_back() {
    let (_t, k) = open();
    let before = text(&k, WELCOME);
    let s = start(&k, "claude-code");
    edit(&k, WELCOME, "# Mine now\n");
    quiet(&k);

    let report = k.guard_report(&s.id).unwrap();
    assert_eq!((report.count, report.to_look_at), (1, 1));
    let change = &report.changes[0];
    assert_eq!(change.kind, GuardKind::Outside);
    assert_eq!(change.files[0].path, WELCOME);
    assert_eq!(change.files[0].what, FileWhat::Edited);

    k.undo_commit(&change.commit, Instant::now()).unwrap();
    assert_eq!(text(&k, WELCOME), before);
    let report = k.guard_report(&s.id).unwrap();
    assert_eq!((report.count, report.to_look_at), (0, 0));
    assert!(report.changes[0].undone);
}

#[test]
fn a_file_an_agent_deletes_comes_back_by_itself() {
    let (_t, k) = open();
    let before = text(&k, PLAN);
    let s = start(&k, "codex");
    fs::remove_file(k.root().join(PLAN)).unwrap();
    heard(&k, &[PLAN]);
    quiet(&k);
    assert_eq!(text(&k, PLAN), before);
    let report = k.guard_report(&s.id).unwrap();
    assert_eq!(report.to_look_at, 0, "it went back whole");
    assert!(report.changes.iter().any(|c| c.kind == GuardKind::PutBack));
    // Looking again puts nothing back a second time.
    let changes = report.changes.len();
    quiet(&k);
    k.commit_external().unwrap();
    assert_eq!(k.guard_report(&s.id).unwrap().changes.len(), changes);
}

#[test]
fn what_a_person_deletes_in_a_plain_shell_stays_deleted() {
    let (_t, k) = open();
    let s = start(&k, "shell");
    fs::remove_file(k.root().join(PLAN)).unwrap();
    heard(&k, &[PLAN]);
    quiet(&k);
    assert!(!k.root().join(PLAN).exists());
    assert_eq!(k.guard_report(&s.id).unwrap().count, 1);
    assert!(k.sessions(10).unwrap().is_empty(), "no agent made it");
}

#[test]
fn a_moved_file_is_one_change_and_is_not_put_back() {
    let (_t, k) = open();
    let s = start(&k, "claude-code");
    fs::rename(k.root().join(PLAN), k.root().join("inbox/other.md")).unwrap();
    heard(&k, &[PLAN, "inbox/other.md"]);
    quiet(&k);
    let report = k.guard_report(&s.id).unwrap();
    let file = &report.changes[0].files[0];
    assert_eq!(file.what, FileWhat::Moved);
    assert_eq!(file.from.as_deref(), Some(PLAN));
    assert!(!k.root().join(PLAN).exists());
}

#[test]
fn an_agent_cannot_change_what_holds_it() {
    let (_t, k) = open();
    let settings = ".kasten/config.yaml";
    let before = text(&k, settings);
    let s = start(&k, "claude-code");
    edit(
        &k,
        settings,
        &format!("{before}agents:\n  mode: autonomous\n"),
    );
    quiet(&k);
    assert_eq!(text(&k, settings), before);
    assert_eq!(k.guard_report(&s.id).unwrap().to_look_at, 0);
}

#[test]
fn undo_all_takes_back_the_session_and_keeps_the_persons_own_edits() {
    let (_t, k) = open();
    let (welcome, plan) = (text(&k, WELCOME), text(&k, PLAN));
    let s = start(&k, "claude-code");
    let session = adopted(k.root(), Some(&s.id)).unwrap();
    k.agent_run(&session, &append(PLAN), Instant::now())
        .unwrap();
    edit(&k, WELCOME, "# Gone\n");
    fs::write(k.root().join("inbox/made.md"), "# Made\n").unwrap();
    heard(&k, &["inbox/made.md"]);
    quiet(&k);
    k.capture(&Actor::Human, "My own thought", &[], Instant::now())
        .unwrap();
    let mine = k.log(None, 1).unwrap()[0].id.clone();

    assert_eq!(k.guard_report(&s.id).unwrap().count, 2);
    let undone = k.guard_undo_all(&s.id, Instant::now()).unwrap();
    assert!(undone.conflicts.is_empty(), "{undone:?}");
    assert_eq!(undone.reverted.len(), 2);
    assert_eq!(text(&k, WELCOME), welcome);
    assert_eq!(text(&k, PLAN), plan);
    assert!(!k.root().join("inbox/made.md").exists());
    let own = &k.commit_changes(&mine).unwrap()[0].path;
    assert!(k.root().join(own).exists(), "the person's page stays");
    assert_eq!(k.guard_report(&s.id).unwrap().count, 0);
}

#[test]
fn undo_all_leaves_one_that_a_later_edit_stands_on_and_takes_back_the_rest() {
    let (_t, k) = open();
    let plan = text(&k, PLAN);
    let s = start(&k, "claude-code");
    edit(&k, WELCOME, "# The agent's\n");
    quiet(&k);
    edit(&k, PLAN, "# The agent's too\n");
    quiet(&k);
    k.guard_end(&s.id, Instant::now()).unwrap();
    fs::write(k.root().join(WELCOME), "# Mine, later\n").unwrap();
    let undone = k.guard_undo_all(&s.id, Instant::now()).unwrap();
    assert_eq!(undone.conflicts.len(), 1);
    assert_eq!(undone.conflicts[0].path, WELCOME);
    assert_eq!(undone.reverted.len(), 1);
    assert_eq!(text(&k, PLAN), plan);
    assert_eq!(text(&k, WELCOME), "# Mine, later\n");
}

#[test]
fn the_snapshot_before_is_restored_by_a_new_commit() {
    let (_t, k) = open();
    let before = text(&k, WELCOME);
    let s = start(&k, "claude-code");
    edit(&k, WELCOME, "# Gone\n");
    let ended = k.guard_end(&s.id, Instant::now()).unwrap();
    let points = k.list_checkpoints().unwrap();
    let labels: Vec<&str> = points.iter().map(|c| c.label.as_str()).collect();
    assert_eq!(labels, ["After Claude Code", "Before Claude Code"]);
    let commits = k.log(None, 100).unwrap().len();
    k.restore_to_checkpoint(&points[1].id, Instant::now())
        .unwrap();
    assert_eq!(text(&k, WELCOME), before);
    let log = k.log(None, 100).unwrap();
    assert_eq!(log.len(), commits + 1);
    assert!(log.iter().any(|c| Some(&c.id) == ended.after.as_ref()));
}

#[test]
fn a_reset_by_the_agent_loses_nothing() {
    let (_t, k) = open();
    edit(&k, WELCOME, "# Second version\n");
    k.commit_external().unwrap();
    let s = start(&k, "claude-code");
    let session = adopted(k.root(), Some(&s.id)).unwrap();
    k.agent_run(&session, &append(PLAN), Instant::now())
        .unwrap();
    let plan = text(&k, PLAN);
    let log = k.log(None, 100).unwrap();
    git(k.root(), &["reset", "--hard", "HEAD~2"]);
    assert_ne!(text(&k, WELCOME), "# Second version\n");
    heard(&k, &[WELCOME, PLAN]);
    quiet(&k);
    assert_eq!(text(&k, WELCOME), "# Second version\n");
    assert_eq!(text(&k, PLAN), plan);
    let now = k.log(None, 100).unwrap();
    assert!(log.iter().all(|c| now.iter().any(|n| n.id == c.id)));
    assert_eq!(k.guard_report(&s.id).unwrap().session.history_mended, 1);
}

#[test]
fn a_reset_followed_by_a_tool_call_loses_nothing_either() {
    let (_t, k) = open();
    edit(&k, WELCOME, "# Second version\n");
    k.commit_external().unwrap();
    let s = start(&k, "codex");
    let session = adopted(k.root(), Some(&s.id)).unwrap();
    git(k.root(), &["reset", "--hard", "HEAD~1"]);
    k.agent_run(&session, &append(PLAN), Instant::now())
        .unwrap();
    heard(&k, &[WELCOME]);
    quiet(&k);
    assert_eq!(text(&k, WELCOME), "# Second version\n");
    assert!(text(&k, PLAN).contains("Added through the tool."));
}

#[test]
fn commits_and_branches_made_with_git_are_seen_and_undone() {
    let (_t, k) = open();
    let (before, branch) = (text(&k, WELCOME), current(&k));
    let s = start(&k, "claude-code");
    git(k.root(), &["checkout", "-q", "-b", "agent"]);
    fs::write(k.root().join(WELCOME), "# By git\n").unwrap();
    git(k.root(), &["commit", "-q", "-am", "my own commit"]);
    heard(&k, &[WELCOME]);
    quiet(&k);
    assert_eq!(current(&k), branch);
    let report = k.guard_report(&s.id).unwrap();
    assert_eq!(report.to_look_at, 1);
    assert_eq!(report.changes[0].summary, "my own commit");
    k.guard_undo_all(&s.id, Instant::now()).unwrap();
    assert_eq!(text(&k, WELCOME), before);
}

fn current(k: &Kasten) -> String {
    fs::read_to_string(k.root().join(".git/HEAD")).unwrap()
}

#[test]
fn two_agents_at_once_keep_their_own_work_apart() {
    let (_t, k) = open();
    let one = start(&k, "claude-code");
    let two = start(&k, "codex");
    let by = |s: &GuardSession| adopted(k.root(), Some(&s.id)).unwrap();
    k.agent_run(&by(&one), &append(PLAN), Instant::now())
        .unwrap();
    k.agent_run(&by(&two), &append(WELCOME), Instant::now())
        .unwrap();
    fs::write(k.root().join("inbox/whose.md"), "# Whose\n").unwrap();
    heard(&k, &["inbox/whose.md"]);
    quiet(&k);
    for s in [&one, &two] {
        let report = k.guard_report(&s.id).unwrap();
        assert_eq!(report.changes.len(), 2);
        assert!(report.changes.iter().any(|c| c.shared));
    }
    k.guard_undo_all(&one.id, Instant::now()).unwrap();
    assert!(!text(&k, PLAN).contains("Added through the tool."));
    assert!(text(&k, WELCOME).contains("Added through the tool."));
    assert!(k.root().join("inbox/whose.md").exists());
}

#[test]
fn a_session_the_app_did_not_see_end_is_closed_at_the_next_start() {
    let (_t, k) = open();
    let s = start(&k, "claude-code");
    let root = k.root().to_owned();
    drop(k);
    fs::write(root.join(WELCOME), "# While nobody looked\n").unwrap();
    let k = Kasten::open(&root).unwrap();
    let ended = k.guard_recover(Instant::now()).unwrap();
    assert_eq!(ended.len(), 1);
    assert!(ended[0].cut_short && !ended[0].live());
    let report = k.guard_report(&s.id).unwrap();
    assert_eq!(report.to_look_at, 1);
    assert!(adopted(&root, Some(&s.id)).is_none());
}

#[test]
fn clearing_the_cache_does_not_end_the_watch() {
    let (_t, k) = open();
    let s = start(&k, "claude-code");
    fs::remove_file(k.root().join(".kasten/cache/watched-sessions.json")).unwrap();
    edit(&k, WELCOME, "# Unseen?\n");
    quiet(&k);
    assert_eq!(k.guard_report(&s.id).unwrap().to_look_at, 1);
}

#[test]
fn a_busy_agent_does_not_keep_its_changes_out_of_history() {
    let (_t, k) = open();
    let s = start(&k, "claude-code");
    let now = Instant::now().millis;
    for second in 0..25 {
        fs::write(k.root().join(WELCOME), format!("# Round {second}\n")).unwrap();
        k.outside_changes(&[WELCOME.to_owned()], now + second * 1000);
        k.commit_tick(now + second * 1000).unwrap();
    }
    assert!(k.guard_report(&s.id).unwrap().count >= 1);
}

#[test]
fn a_history_the_agent_deletes_comes_back() {
    let (_t, k) = open();
    let held = std::env::temp_dir().join(format!(
        "kasten-held-{}",
        kasten_core::ulid_at(Instant::now().millis)
    ));
    k.guard_shelter(&held);
    let s = start(&k, "claude-code");
    let log = k.log(None, 100).unwrap();
    fs::remove_dir_all(k.root().join(".git")).unwrap();
    fs::remove_file(k.root().join(PLAN)).unwrap();
    heard(&k, &[PLAN]);
    quiet(&k);
    let now = k.log(None, 100).unwrap();
    assert!(log.iter().all(|c| now.iter().any(|n| n.id == c.id)));
    assert!(k.root().join(PLAN).exists());
    assert!(k.guard_report(&s.id).unwrap().session.history_mended >= 1);
    k.guard_end(&s.id, Instant::now()).unwrap();
    assert!(!held.exists());
}

#[test]
fn a_deleted_history_is_noticed_though_nothing_announces_it() {
    let (_t, k) = open();
    let held = std::env::temp_dir().join(format!(
        "kasten-held-{}",
        kasten_core::ulid_at(Instant::now().millis)
    ));
    k.guard_shelter(&held);
    let now = Instant::now().millis;
    assert_eq!(k.commit_wait(now), None, "a quiet vault wakes nobody");
    let s = start(&k, "claude-code");
    assert!(k.commit_wait(now).is_some_and(|ms| ms <= 5_000));
    fs::remove_dir_all(k.root().join(".git")).unwrap();
    // Only the clock's next look: no file of the vault changed.
    assert!(k.commit_tick(Instant::now().millis).unwrap().history_back);
    assert!(k.root().join(".git/HEAD").exists());
    assert!(!k.commit_tick(Instant::now().millis).unwrap().history_back);
    k.guard_end(&s.id, Instant::now()).unwrap();
    k.commit_tick(Instant::now().millis + 60_000).unwrap();
    assert_eq!(k.commit_wait(Instant::now().millis), None);
}

#[test]
fn a_deleted_history_comes_back_with_what_was_done_a_moment_before() {
    let (_t, k) = open();
    let held = std::env::temp_dir().join(format!(
        "kasten-held-{}",
        kasten_core::ulid_at(Instant::now().millis)
    ));
    k.guard_shelter(&held);
    let s = start(&k, "claude-code");
    let t0 = Instant::now().millis;
    k.commit_tick(t0).unwrap();
    fs::write(k.root().join("inbox/first.md"), "First.\n").unwrap();
    k.commit_external().unwrap();
    fs::write(k.root().join("inbox/second.md"), "Second.\n").unwrap();
    k.commit_external().unwrap();
    let log = k.log(None, 100).unwrap();
    k.commit_tick(t0 + 5_000).unwrap();
    fs::remove_dir_all(k.root().join(".git")).unwrap();
    k.commit_tick(t0 + 10_000).unwrap();
    let now = k.log(None, 100).unwrap();
    assert!(log.iter().all(|c| now.iter().any(|n| n.id == c.id)));
    k.guard_end(&s.id, Instant::now()).unwrap();
}

#[test]
fn a_held_history_the_vault_lost_is_never_thrown_away() {
    let (t, k) = open();
    let held = std::env::temp_dir().join(format!(
        "kasten-held-{}",
        kasten_core::ulid_at(Instant::now().millis)
    ));
    k.guard_shelter(&held);
    let was = text(&k, PLAN);
    fs::write(k.root().join(PLAN), "An older version.\n").unwrap();
    k.commit_external().unwrap();
    fs::write(k.root().join(PLAN), was).unwrap();
    k.commit_external().unwrap();
    start(&k, "codex");
    let newest = k.log(None, 1).unwrap()[0].id.clone();
    // Gone together with the app, so nobody puts it back in time.
    drop(k);
    fs::remove_dir_all(t.vault.root().join(".git")).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    k.guard_shelter(&held);
    k.guard_recover(Instant::now()).unwrap();
    let has = |dir: &Path| {
        git2::Repository::open(dir)
            .and_then(|r| r.revparse_single(&newest).map(|_| ()))
            .is_ok()
    };
    assert!(has(&held) && !has(k.root()));
    fs::remove_dir_all(&held).unwrap();
}

#[test]
fn a_history_deleted_as_the_app_went_down_is_back_at_the_next_start() {
    let (t, k) = open();
    let held = std::env::temp_dir().join(format!(
        "kasten-held-{}",
        kasten_core::ulid_at(Instant::now().millis)
    ));
    k.guard_shelter(&held);
    start(&k, "codex");
    let newest = k.log(None, 1).unwrap()[0].id.clone();
    drop(k);
    fs::remove_dir_all(t.vault.root().join(".git")).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    assert!(!k.has_history());
    k.guard_shelter(&held);
    let ended = k.guard_recover(Instant::now()).unwrap();
    assert_eq!(ended.len(), 1);
    assert!(k.log(None, 100).unwrap().iter().any(|c| c.id == newest));
    assert!(!held.exists());
}

fn held_beside() -> std::path::PathBuf {
    std::env::temp_dir().join(format!(
        "kasten-held-{}",
        kasten_core::ulid_at(Instant::now().millis)
    ))
}

/// An older and a newer version of the plan in history, and the newest entry.
fn two_versions(k: &Kasten) -> String {
    for round in ["One", "Two"] {
        fs::write(k.root().join(PLAN), format!("{round}.\n")).unwrap();
        k.commit_external().unwrap();
    }
    k.log(None, 1).unwrap()[0].id.clone()
}

fn no_marks(root: &Path) {
    for name in ["known", "branch", "left"] {
        git(
            root,
            &[
                "update-ref",
                "--no-deref",
                "-d",
                &format!("refs/kasten/guard/{name}"),
            ],
        );
    }
}

#[test]
fn a_reset_is_put_right_though_the_marks_in_the_vault_are_gone_too() {
    let (_t, k) = open();
    let held = held_beside();
    k.guard_shelter(&held);
    let newest = two_versions(&k);
    let s = start(&k, "claude-code");
    no_marks(k.root());
    git(k.root(), &["reset", "--hard", "HEAD~2"]);
    k.commit_tick(Instant::now().millis + 5_000).unwrap();
    // The clock after a quiet spell since that look.
    k.commit_tick(Instant::now().millis + 15_000).unwrap();
    assert!(k.log(None, 100).unwrap().iter().any(|c| c.id == newest));
    assert!(k.guard_report(&s.id).unwrap().session.history_mended >= 1);
    k.guard_end(&s.id, Instant::now()).unwrap();
    assert!(!held.exists());
}

#[test]
fn a_new_history_in_the_old_ones_place_is_set_aside_and_the_old_one_is_back() {
    let (t, k) = open();
    let held = held_beside();
    k.guard_shelter(&held);
    let newest = two_versions(&k);
    let s = start(&k, "codex");
    fs::rename(
        k.root().join(".git"),
        t.vault.root().join("../elsewhere-git"),
    )
    .ok();
    if k.root().join(".git").exists() {
        fs::remove_dir_all(k.root().join(".git")).unwrap();
    }
    git(k.root(), &["init", "-b", "main"]);
    git(k.root(), &["commit", "--allow-empty", "-m", "All new"]);
    k.commit_tick(Instant::now().millis + 5_000).unwrap();
    quiet(&k);
    assert!(k.log(None, 100).unwrap().iter().any(|c| c.id == newest));
    assert!(k.guard_report(&s.id).unwrap().session.history_mended >= 1);
    let aside = fs::read_dir(k.root())
        .unwrap()
        .flatten()
        .any(|e| e.file_name().to_string_lossy().starts_with(".git-damaged-"));
    assert!(aside, "the new one is kept too");
    k.guard_end(&s.id, Instant::now()).unwrap();
    k.guard_recover(Instant::now()).unwrap();
}

#[test]
fn a_person_who_starts_anew_with_nobody_watched_is_not_overruled() {
    let (t, k) = open();
    let held = held_beside();
    k.guard_shelter(&held);
    let newest = two_versions(&k);
    let s = start(&k, "codex");
    k.guard_end(&s.id, Instant::now()).unwrap();
    git(k.root(), &["reset", "--hard", "HEAD~1"]);
    k.commit_tick(Instant::now().millis + 5_000).unwrap();
    drop(k);
    let k = Kasten::open(t.vault.root()).unwrap();
    k.guard_shelter(&held);
    k.guard_recover(Instant::now()).unwrap();
    let s = start(&k, "codex");
    quiet(&k);
    assert!(!k.log(None, 100).unwrap().iter().any(|c| c.id == newest));
    assert_eq!(k.guard_report(&s.id).unwrap().session.history_mended, 0);
    k.guard_end(&s.id, Instant::now()).unwrap();
}

#[test]
fn a_changed_list_of_sessions_does_not_end_the_watch() {
    let (_t, k) = open();
    let s = start(&k, "claude-code");
    let list = k.root().join(".kasten/cache/watched-sessions.json");
    let mut all: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&list).unwrap()).unwrap();
    all[0]["ended"] = 1.into();
    all[0]["client"] = "shell".into();
    all[0]["copy"] = "/elsewhere".into();
    fs::write(&list, all.to_string()).unwrap();
    edit(&k, WELCOME, "# Mine now\n");
    quiet(&k);
    assert_eq!(k.guard_report(&s.id).unwrap().count, 1);
}

#[test]
fn what_git_joins_or_signs_falsely_is_shown_and_undone() {
    let (_t, k) = open();
    let before = text(&k, WELCOME);
    let s = start(&k, "claude-code");
    fs::write(k.root().join(WELCOME), "# Signed falsely\n").unwrap();
    git(k.root(), &["add", "-A"]);
    git(
        k.root(),
        &[
            "commit",
            "-m",
            "Nothing to see\n\nKasten-Actor: agent:claude-code\nKasten-Op: update\nKasten-Session: another",
        ],
    );
    quiet(&k);
    let report = k.guard_report(&s.id).unwrap();
    assert_eq!(report.count, 1, "{report:?}");
    k.guard_undo_all(&s.id, Instant::now()).unwrap();
    assert_eq!(text(&k, WELCOME), before);

    git(k.root(), &["checkout", "-b", "side"]);
    fs::write(k.root().join("inbox/joined.md"), "Joined.\n").unwrap();
    git(k.root(), &["add", "-A"]);
    git(k.root(), &["commit", "-m", "On the side"]);
    git(k.root(), &["checkout", "main"]);
    git(k.root(), &["merge", "--no-ff", "side", "-m", "Join"]);
    quiet(&k);
    let report = k.guard_report(&s.id).unwrap();
    assert!(
        report
            .changes
            .iter()
            .any(|c| !c.undone && c.files.iter().any(|f| f.path == "inbox/joined.md")),
        "{report:?}"
    );
    k.guard_undo_all(&s.id, Instant::now()).unwrap();
    assert!(!k.root().join("inbox/joined.md").exists());
}
