//! A page whose code never returned froze the window, and the app was ended: at the next start it is
//! held back until the person says to try it again, or its code changes.

use kasten_core::Instant;
use kasten_core::history::Actor;

use super::trust::data;
use super::{Smart, smart};
use crate::smart::code::Reading;
use crate::smart::settings;
use crate::smart::trust::{Trust, open_frame, trust};
use crate::studio::boot;

fn look(s: &Smart, dir: &std::path::Path) -> Trust {
    let note = s.k().read(&s.path).unwrap();
    trust(s.k(), &note, Some(dir), Instant::now())
}

fn open(s: &Smart, dir: &std::path::Path) -> Result<String, String> {
    let note = s.k().read(&s.path).unwrap();
    open_frame(s.k(), &s.rt, &note, Some(dir), Instant::now())
}

/// The note an earlier run of the app left of a start of the page as it is now.
fn left_by_an_earlier_run(s: &Smart, dir: &std::path::Path) {
    let code = Reading::of(s.k(), &s.path).unwrap();
    settings::set_starting(dir, &s.id, &code.stamp, "run-1").unwrap();
}

#[test]
fn a_start_is_noted_before_the_frame_and_does_not_hold_the_page_back_in_the_same_run() {
    let s = smart();
    let dir = data("start-noted");
    open(&s, &dir).unwrap();
    assert!(settings::left_unfinished(Some(&dir), &s.id, "next-run").is_some());
    assert!(settings::left_unfinished(Some(&dir), &s.id, boot()).is_none());
    // A second frame of the page while the first one loads.
    assert!(!look(&s, &dir).unfinished);
    open(&s, &dir).unwrap();
    // Loaded, or closed: nothing is left.
    settings::clear_starting(&dir, &s.id).unwrap();
    assert!(settings::left_unfinished(Some(&dir), &s.id, "next-run").is_none());
}

#[test]
fn a_page_left_starting_waits_for_the_person_after_a_restart() {
    let s = smart();
    let dir = data("start-left");
    left_by_an_earlier_run(&s, &dir);
    let t = look(&s, &dir);
    assert!(t.unfinished && !t.needs_allow, "{t:?}");
    let refused = open(&s, &dir).unwrap_err();
    assert!(refused.contains("did not finish starting"), "{refused}");
    // Looking and being refused take nothing away.
    assert!(look(&s, &dir).unfinished);
    settings::clear_starting(&dir, &s.id).unwrap();
    assert!(!look(&s, &dir).unfinished);
    assert!(open(&s, &dir).is_ok());
}

#[test]
fn a_page_left_starting_runs_once_its_code_changes() {
    let s = smart();
    let dir = data("start-mended");
    left_by_an_earlier_run(&s, &dir);
    assert!(open(&s, &dir).is_err());
    s.k()
        .smart_write_file(
            &Actor::Human,
            &s.path,
            "app.js",
            b"window.app = 2;",
            None,
            Instant::now(),
        )
        .unwrap();
    assert!(!look(&s, &dir).unfinished);
    assert!(open(&s, &dir).is_ok());
}
