//! What the app's own steps come to: the reports it puts together, and the
//! automations to start from.

use std::fs;

use kasten_core::agent::AgentOp;
use kasten_core::automation::fill::fill;
use kasten_core::automation::steps::ops;
use kasten_core::automation::{
    Draft, Every, Into, Report, RunState, Step, When, file, starters::starters,
};
use kasten_core::days::add_days;
use kasten_core::history::Actor;
use kasten_core::{Kind, NewNote};

use crate::automations_run::{CARD, Desk, Nobody, desk, draft, due, journal, tag};
use crate::change_sets::snapshot;
use crate::common::NOW;

fn report(what: Report, into: Into) -> Draft {
    draft(vec![Step::Fill { what, into }])
}

fn put(d: &Desk, path: &str, front: &str, body: &str) {
    let file = d.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, format!("---\n{front}\n---\n{body}\n")).unwrap();
}

fn body_of(ops: &[AgentOp]) -> &str {
    match ops {
        [AgentOp::CreateNote { body, .. }] => body,
        [AgentOp::JournalAppend { markdown, .. }] => markdown,
        other => panic!("{other:?}"),
    }
}

#[test]
fn every_starter_is_a_file_that_may_run() {
    let all = starters();
    assert_eq!(all.len(), 5);
    for starter in &all {
        file::check(&starter.draft).unwrap();
        let text = file::write(&starter.draft, "01K5Y2CAPTVRE1DEAS00000009", "2026-09-24");
        assert_eq!(file::read(&text).unwrap(), starter.draft, "{}", starter.id);
        assert!(!starter.draft.without_review);
    }
    let weekly = &all[0].draft;
    assert!(
        matches!(&weekly.when, When::Time { every: Every::Week, at, .. } if at == "16:00"),
        "{weekly:?}"
    );
}

#[test]
fn a_weekly_review_makes_the_page_the_app_makes() {
    let d = desk();
    let today = NOW.day();
    let days = |n: i64| add_days(&today, n);
    put(
        &d,
        "library/plans.md",
        "title: Plans\ntype: page",
        &format!(
            "- [ ] Call the mason @{} 09:00\n- [ ] Buy clay @{}\n- [ ] Much later @{}",
            days(-3),
            days(2),
            days(30)
        ),
    );
    put(
        &d,
        "library/fire.md",
        &format!(
            "title: Fire the tile\ntype: page\ntags: [task]\nprops:\n  status: Todo\n  due: {today}"
        ),
        "Text.",
    );
    put(
        &d,
        "library/pick.md",
        &format!(
            "title: Pick the clay\ntype: page\ntags: [decision]\ncreated: {}T09:00:00",
            days(-1)
        ),
        "The grey one.",
    );
    // A note of that name which is no review only takes the name.
    put(
        &d,
        "library/taken.md",
        &format!("title: {today} Weekly review\ntype: page"),
        "Mine.",
    );
    d.kasten.reindex().unwrap();

    let ops = fill(&d.kasten, Report::WeeklyReview, Into::Page, NOW).unwrap();
    let [
        AgentOp::CreateNote {
            title, tags, props, ..
        },
    ] = ops.as_slice()
    else {
        panic!("{ops:?}")
    };
    assert_eq!(title, &format!("{today} Weekly review (2)"));
    assert_eq!(tags, &["review"]);
    assert_eq!(props["review"], "weekly");
    assert_eq!(props["date"], today.as_str());
    let body = body_of(&ops);
    assert!(
        body.starts_with("Weekly review for Thu, Sep 17 to Thu, Sep 24.\n\n"),
        "{body}"
    );
    for line in [
        "## Captures to triage (2)",
        "- [[Look at the JSON Canvas spec]]",
        "- Call the mason, due Mon, Sep 21, in [[Plans]]",
        "- Buy clay, due Sat, Sep 26, in [[Plans]]",
        "- [[Fire the tile]], due Thu, Sep 24",
        "- [[Pick the clay]]",
    ] {
        assert!(body.lines().any(|l| l == line), "{line}\n{body}");
    }
    assert!(!body.contains("Much later"));
    // No to-do and no day mark: a review makes no new to-do.
    assert!(!body.contains("- [ ]") && !body.contains("@2026"));

    // It waits as a change set, is written, and is then there already.
    let wanted = due(report(Report::WeeklyReview, Into::Page), &[]);
    let run = d.run(&wanted, &Nobody);
    assert_eq!(run.state, RunState::Waiting);
    kasten_core::automation::run::apply(&d.kasten, &d.ledger, &run.id, "Ada", NOW).unwrap();
    let files = snapshot(d.root());
    let again = d.run(&wanted, &Nobody);
    assert_eq!(again.state, RunState::Nothing);
    assert!(again.did[0].contains("there already"), "{:?}", again.did);
    assert_eq!(snapshot(d.root()), files);
}

#[test]
fn a_review_the_person_saved_is_found() {
    let d = desk();
    let new = NewNote {
        kind: Kind::Page,
        title: "My week".into(),
        date: NOW.day(),
        project: None,
        parent: None,
        template: None,
        icon: None,
    };
    let props = serde_json::json!({"review": "weekly", "date": NOW.day()});
    d.kasten
        .create_with_body(
            &Actor::Human,
            &new,
            "Text.",
            &["review".into()],
            props.as_object().unwrap(),
            "create",
            NOW,
        )
        .unwrap();
    for into in [Into::Page, Into::Journal] {
        assert!(
            fill(&d.kasten, Report::WeeklyReview, into, NOW)
                .unwrap()
                .is_empty()
        );
    }
}

#[test]
fn a_report_goes_into_the_journal_once_a_day() {
    let d = desk();
    let mut wanted = report(Report::WeeklyReview, Into::Journal);
    wanted.without_review = true;
    let run = d.run(&due(wanted.clone(), &[]), &Nobody);
    assert_eq!(run.state, RunState::Applied, "{run:?}");
    let day = d.text(&run.wrote[0]);
    assert!(day.contains("## Weekly review\n\nWeekly review for "));
    assert!(day.contains("\n### Captures to triage (2)\n"), "{day}");
    let run = d.run(&due(wanted, &[]), &Nobody);
    assert_eq!(run.state, RunState::Nothing, "{run:?}");
}

#[test]
fn projects_nothing_changed_in_are_named() {
    let d = desk();
    let soon = fill(
        &d.kasten,
        Report::SleepingProjects,
        Into::Journal,
        kasten_core::Instant::now(),
    );
    assert!(soon.unwrap().is_empty(), "the copy was made just now");
    let later = kasten_core::Instant {
        millis: kasten_core::Instant::now().millis + 40 * 86_400_000,
    };
    let ops = fill(&d.kasten, Report::SleepingProjects, Into::Journal, later).unwrap();
    let body = body_of(&ops);
    assert!(body.starts_with("## Projects that sleep\n\n"), "{body}");
    assert!(body.contains("nothing changed for 40 days"), "{body}");
}

#[test]
fn a_name_without_a_link_is_suggested_and_a_link_is_not() {
    let d = desk();
    put(
        &d,
        "library/kiln.md",
        "title: Kiln schedule\ntype: page",
        "Slow.",
    );
    put(
        &d,
        "library/names.md",
        "title: Names it\ntype: page",
        "See the kiln schedule.",
    );
    put(
        &d,
        "library/links.md",
        "title: Links it\ntype: page",
        "The kiln schedule is [[library/kiln|here]].",
    );
    d.kasten.reindex().unwrap();
    let ops = fill(&d.kasten, Report::LinkSuggestions, Into::Page, NOW).unwrap();
    let body = body_of(&ops);
    assert!(
        body.contains("- [[Names it]] names [[Kiln schedule]]"),
        "{body}"
    );
    assert!(
        !body.contains("[[Links it]] names [[Kiln schedule]]"),
        "{body}"
    );
}

#[test]
fn the_day_is_summed_up() {
    let d = desk();
    let stamp = format!("{}T07:00:00Z", NOW.day());
    put(
        &d,
        "library/new.md",
        &format!("title: New today\ntype: page\ncreated: {stamp}\nupdated: {stamp}"),
        "Text.",
    );
    d.kasten.reindex().unwrap();
    let ops = fill(&d.kasten, Report::DaySummary, Into::Journal, NOW).unwrap();
    let body = body_of(&ops);
    assert!(
        body.starts_with("## Summary of the day\n\n**Made ("),
        "{body}"
    );
    assert!(body.contains("- [[New today]]"), "{body}");
}

#[test]
fn steps_on_a_note_are_one_change_of_its_tags_and_the_move_is_last() {
    let d = desk();
    let steps = vec![
        Step::Move {
            project: Some("photo-organiser".into()),
        },
        tag("a"),
        tag("b"),
        Step::RemoveTag { tag: "A".into() },
        journal("> {{date}}"),
        Step::Create {
            template: "page".into(),
            title: "About {{title}}".into(),
            project: None,
        },
    ];
    let planned = ops(&d.kasten, &draft(steps), &[CARD.into()], NOW).unwrap();
    let [
        AgentOp::JournalAppend { markdown, .. },
        AgentOp::CreateNote { title, .. },
        AgentOp::Tags { add, remove, .. },
        AgentOp::Move { .. },
    ] = planned.ops.as_slice()
    else {
        panic!("{:?}", planned.ops)
    };
    assert_eq!(markdown, &format!("> {}", NOW.day()));
    assert_eq!(title, "About Look at the JSON Canvas spec");
    assert_eq!(
        (add.as_slice(), remove.as_slice()),
        (&["b".into()][..], &["A".into()][..])
    );
}
