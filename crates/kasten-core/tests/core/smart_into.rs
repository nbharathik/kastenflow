//! `into`: a new smart page shown in another page by the same change. One
//! commit, one undo that puts the other page back byte for byte, one proposal
//! in Review, and nothing made at all where the other page may not be written
//! or has no such place.

use crate::common::{self, NOW};
use crate::smart_support::{all_files, done, make_page, open, session, set_mode, smart};

use std::fs;

use kasten_core::agent::{AgentOp, SmartNewFile};
use kasten_core::config_keys::AgentMode;
use kasten_core::frontmatter::split;
use kasten_core::history::Actor;
use kasten_core::{Kasten, Outcome};

/// Odd keys, odd spacing, Windows line ends and no line end at the last line.
const TEXT: &str = "---\r\ntitle: Trip plan\r\nid: 01HZZZZZZZZZZZZZZZZZZZZZZZ\r\nodd:   \"kept\"   # why\r\n---\r\n# Trip plan\r\n\r\nWe leave in May.\r\n\r\n## Money\r\nSaved so far.\r\n\r\n<x-odd>stays</x-odd>";
const TRIP: &str = "library/trip-plan.md";

fn create(title: &str, into: Option<&str>, after: Option<&str>) -> AgentOp {
    AgentOp::SmartCreate {
        title: title.into(),
        project: None,
        parent: None,
        files: vec![SmartNewFile {
            path: "index.html".into(),
            content: "<h1>Hi</h1>".into(),
        }],
        into: into.map(str::to_owned),
        after: after.map(str::to_owned),
        reason: None,
    }
}

fn put(t: &common::TempVault, rel: &str, text: &str) {
    let file = t.vault.root().join(rel);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

fn text(t: &common::TempVault, rel: &str) -> String {
    fs::read_to_string(t.vault.root().join(rel)).unwrap()
}

fn trip() -> (common::TempVault, Kasten) {
    let (t, k) = open();
    put(&t, TRIP, TEXT);
    k.commit_external().unwrap();
    (t, k)
}

fn commits(k: &Kasten) -> usize {
    k.log(None, 500).unwrap().len()
}

#[test]
fn one_commit_makes_both_and_one_undo_puts_the_page_back_byte_for_byte() {
    let (t, k) = trip();
    let (before, commits_before) = (all_files(&t), commits(&k));
    let s = session();
    let op = create("Budget", Some(TRIP), Some("Money"));
    let made = done(k.agent_run(&s, &op, NOW).unwrap());
    assert_eq!(made["into"], TRIP);
    assert_eq!(commits(&k), commits_before + 1);
    let now = text(&t, TRIP);
    assert_eq!(split(&now).prefix, split(TEXT).prefix, "the header stays");
    assert_eq!(
        now,
        TEXT.replace("## Money\r\n", "## Money\r\n\r\n![[Budget]]\r\n\r\n")
    );
    let commit = k.log(None, 1).unwrap()[0].id.clone();
    assert_eq!(k.undo_commit(&commit, NOW).unwrap().conflict, None);
    let mut after = all_files(&t);
    after.retain(|path, _| !path.starts_with(".trash/"));
    assert_eq!(after, before);
}

#[test]
fn without_a_place_it_goes_to_the_end_and_is_filed_in_that_pages_project() {
    let (t, k) = open();
    let page = make_page(&k, "Notes", Some("photo-organiser"), None);
    let made = done(
        k.agent_run(
            &session(),
            &create("Shots", Some(&page.meta.path), None),
            NOW,
        )
        .unwrap(),
    );
    assert!(text(&t, &page.meta.path).ends_with("![[Shots]]\n"));
    let path = made["page"].as_str().unwrap();
    assert!(path.starts_with("projects/photo-organiser/"), "{path}");
}

#[test]
fn a_title_that_is_taken_is_embedded_by_its_path() {
    let (t, k) = trip();
    make_page(&k, "Budget", None, None);
    let made = done(
        k.agent_run(&session(), &create("Budget", Some(TRIP), None), NOW)
            .unwrap(),
    );
    let path = made["page"].as_str().unwrap().trim_end_matches(".md");
    assert!(
        text(&t, TRIP).ends_with(&format!("\r\n\r\n![[{path}]]")),
        "{}",
        text(&t, TRIP)
    );
}

#[test]
fn review_holds_one_proposal_and_keeps_what_was_written_meanwhile() {
    let (t, k) = trip();
    set_mode(&k, AgentMode::Review, &[]);
    let before = all_files(&t);
    let op = create("Budget", Some(TRIP), Some("Money"));
    let held = k.agent_run(&session(), &op, NOW).unwrap();
    assert!(matches!(held, Outcome::PendingReview { .. }), "{held:?}");
    assert_eq!(all_files(&t), before);
    let proposals = k.proposals().unwrap();
    assert_eq!(proposals.len(), 1);
    assert_eq!(proposals[0].target.as_ref().unwrap().path, TRIP);
    assert!(
        proposals[0]
            .diff
            .contains("shown in “Trip plan” after “Money”"),
        "{}",
        proposals[0].diff
    );

    // The place is gone: nothing is made and the proposal still waits.
    let gone = TEXT.replace("## Money", "## Costs");
    put(&t, TRIP, &gone);
    let before = all_files(&t);
    assert!(k.accept_proposal(&proposals[0].id, "me", NOW).is_err());
    assert_eq!(all_files(&t), before);
    assert_eq!(k.proposals().unwrap().len(), 1);

    // The page changed elsewhere: both are there afterwards.
    let changed = TEXT.replace("We leave in May.", "We leave in June, by train.");
    put(&t, TRIP, &changed);
    k.accept_proposal(&proposals[0].id, "me", NOW).unwrap();
    assert_eq!(
        text(&t, TRIP),
        changed.replace("## Money\r\n", "## Money\r\n\r\n![[Budget]]\r\n\r\n")
    );
}

#[test]
fn a_page_agents_may_not_write_stops_the_whole_change() {
    let (t, k) = trip();
    let tracker = smart(&t, &k);
    let locked = make_page(&k, "Ledger", None, None).meta.path;
    k.set_meta(&Actor::Human, &locked, "locked", Some("true"), NOW)
        .unwrap();
    put(&t, "library/broken.md", "---\ntitle: [oops\n---\ntext\n");
    put(&t, "templates/secret-plan.md", "---\ntitle: S\n---\ntext\n");
    put(
        &t,
        ".trash/old-diary.md",
        "---\ntitle: Old diary\n---\ntext\n",
    );
    k.commit_external().unwrap();
    let (before, commits_before) = (all_files(&t), commits(&k));
    for mode in [AgentMode::Review, AgentMode::Balanced] {
        set_mode(&k, mode, &[]);
        for into in [
            locked.as_str(),
            "library/broken.md",
            "templates/secret-plan.md",
            ".trash/old-diary.md",
            ".kasten/config.yaml",
            "../outside.md",
            "library/not-there.md",
            tracker.meta.path.as_str(),
        ] {
            let err = k
                .agent_run(&session(), &create("Budget", Some(into), None), NOW)
                .expect_err(into)
                .to_string();
            // Nothing of a hidden page is told: no more than the agent said.
            assert!(!err.contains("Old diary"), "{err}");
        }
        for after in ["Nowhere", "", "e"] {
            let op = create("Budget", Some(TRIP), Some(after));
            assert!(k.agent_run(&session(), &op, NOW).is_err(), "“{after}”");
        }
        let alone = create("Budget", None, Some("Money"));
        assert!(k.agent_run(&session(), &alone, NOW).is_err());
        assert!(k.proposals().unwrap().is_empty());
    }
    let mut after = all_files(&t);
    after.retain(|path, _| before.contains_key(path) || path.contains("budget"));
    assert_eq!(after, before);
    assert_eq!(commits(&k), commits_before, "nothing was committed");
}

#[test]
fn the_project_of_that_page_decides_whether_it_waits() {
    let (_t, k) = open();
    let page = make_page(&k, "Held", Some("photo-organiser"), None);
    set_mode(
        &k,
        AgentMode::Autonomous,
        &[("photo-organiser", AgentMode::Review)],
    );
    let mut op = create("Shots", Some(&page.meta.path), None);
    if let AgentOp::SmartCreate { project, .. } = &mut op {
        *project = Some("elsewhere".into());
    }
    let held = k.agent_run(&session(), &op, NOW);
    assert!(
        matches!(held, Ok(Outcome::PendingReview { .. }) | Err(_)),
        "{held:?}"
    );
}

#[test]
fn a_proposal_kept_before_there_was_an_into_still_reads() {
    let old = r#"{"kind":"smart_create","title":"T","project":null,"parent":null,"files":[{"path":"index.html","content":"x"}],"reason":null}"#;
    let op: AgentOp = serde_json::from_str(old).unwrap();
    assert_eq!(op.path(), None);
    assert_eq!(
        serde_json::to_value(&op).unwrap(),
        serde_json::from_str::<serde_json::Value>(old).unwrap()
    );
}
