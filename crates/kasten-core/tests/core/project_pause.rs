//! A project paused until a day, with a reason: set with the status in one
//! change, gone with it, and Active again from its day on without a write.

use crate::change_sets::open;
use crate::common::NOW;
use kasten_core::history::Actor;
use kasten_core::{Kasten, ProjectState, ProjectSummary};

const PAGE: &str = "projects/note-taking-study/_project.md";
const H: Actor = Actor::Human;

fn set(value: &str) -> Option<Option<String>> {
    Some(Some(value.to_owned()))
}

fn paused(until: Option<Option<String>>, why: Option<Option<String>>) -> ProjectState {
    ProjectState {
        status: set("Paused"),
        paused_until: until,
        paused_for: why,
        ..ProjectState::default()
    }
}

fn status(value: &str) -> ProjectState {
    ProjectState {
        status: set(value),
        ..ProjectState::default()
    }
}

fn on(k: &Kasten, day: &str) -> ProjectSummary {
    k.project_summaries(day)
        .unwrap()
        .into_iter()
        .find(|p| p.path == PAGE)
        .unwrap()
}

#[test]
fn a_pause_is_one_change_and_ends_on_its_day_without_a_write() {
    let (_t, k, _) = open();
    let count = k.log(None, 1000).unwrap().len();
    let state = paused(set("2099-11-20"), set("  under\nreview "));
    k.set_project_state(&H, PAGE, &state, NOW).unwrap();
    assert_eq!(k.log(None, 1000).unwrap().len(), count + 1);
    let text = k.read(PAGE).unwrap().text;

    let before = on(&k, "2099-11-19");
    assert_eq!(before.status, "Paused");
    assert_eq!(before.paused_until.as_deref(), Some("2099-11-20"));
    assert_eq!(before.paused_for.as_deref(), Some("under review"));
    for day in ["2099-11-20", "2100-01-01"] {
        let back = on(&k, day);
        assert_eq!(back.status, "Active");
        assert_eq!((back.paused_until, back.paused_for), (None, None));
    }
    assert_eq!(k.read(PAGE).unwrap().text, text);
    assert_eq!(k.read(PAGE).unwrap().meta.props["status"], "Paused");
}

#[test]
fn another_status_takes_the_day_and_the_reason_away_in_the_same_change() {
    let (_t, k, _) = open();
    for next in ["Active", "Done"] {
        k.set_project_state(&H, PAGE, &paused(set("2099-11-20"), set("ill")), NOW)
            .unwrap();
        // Saying Paused again keeps them.
        k.set_project_state(&H, PAGE, &status("Paused"), NOW)
            .unwrap();
        assert_eq!(on(&k, "2099-11-19").paused_for.as_deref(), Some("ill"));
        let count = k.log(None, 1000).unwrap().len();
        k.set_project_state(&H, PAGE, &status(next), NOW).unwrap();
        assert_eq!(k.log(None, 1000).unwrap().len(), count + 1);
        let props = k.read(PAGE).unwrap().meta.props;
        assert!(props.get("paused_until").is_none() && props.get("paused_for").is_none());
    }
}

#[test]
fn a_pause_that_is_over_does_not_end_the_next_one() {
    let (_t, k, _) = open();
    k.set_project_state(&H, PAGE, &paused(set("2020-01-01"), set("ill")), NOW)
        .unwrap();
    assert_eq!(on(&k, "2099-01-01").status, "Active");
    k.set_project_state(&H, PAGE, &status("Paused"), NOW)
        .unwrap();
    let again = on(&k, "2099-01-01");
    assert_eq!(again.status, "Paused");
    assert_eq!((again.paused_until, again.paused_for), (None, None));
}

#[test]
fn a_day_or_a_reason_needs_the_status_paused_and_real_values() {
    let (_t, k, _) = open();
    k.set_project_state(&H, PAGE, &status("Active"), NOW)
        .unwrap();
    let text = k.read(PAGE).unwrap().text;
    let only_day = ProjectState {
        paused_until: set("2099-11-20"),
        ..ProjectState::default()
    };
    for bad in [
        only_day.clone(),
        paused(set("2099-02-30"), None),
        paused(None, set(" \n ")),
        paused(None, set(&"x".repeat(201))),
    ] {
        assert!(k.set_project_state(&H, PAGE, &bad, NOW).is_err());
    }
    assert_eq!(k.read(PAGE).unwrap().text, text);
    k.set_project_state(&H, PAGE, &status("Paused"), NOW)
        .unwrap();
    k.set_project_state(&H, PAGE, &only_day, NOW).unwrap();
    assert!(on(&k, "2099-11-01").paused_until.is_some());
}
