//! Reminders with a made-up clock: nothing here waits or reads the time.

use std::time::Duration;

use jiff::Zoned;
use kasten_core::index::TaskRow;

use super::plan::{LONGEST_SLEEP, Look, Said, look, rest, words};
use super::{FILE, Kept, keep};
use crate::notify::Notice;
use crate::own_files;

const BERLIN: &str = "Europe/Berlin";

fn at(clock: &str, zone: &str) -> Zoned {
    clock
        .parse::<jiff::civil::DateTime>()
        .unwrap()
        .in_tz(zone)
        .unwrap()
}

fn todo(text: &str, when: &str) -> TaskRow {
    let (day, hour) = when.split_once(' ').unwrap();
    TaskRow {
        path: "projects/trip/_project.md".into(),
        title: "Seaside trip".into(),
        icon: None,
        line: 0,
        done: false,
        text: format!("{text} @{when}"),
        due: Some(day.into()),
        at: Some(hour.into()),
    }
}

/// The app with reminders turned on at `clock`.
struct App {
    said: Said,
    lead: i64,
}

impl App {
    fn on(clock: &str) -> App {
        let mut app = App {
            said: Said::default(),
            lead: 0,
        };
        assert!(app.look(clock, &[]).due.is_empty());
        app
    }

    fn look(&mut self, clock: &str, rows: &[TaskRow]) -> Look {
        self.look_in(&at(clock, BERLIN), rows)
    }

    fn look_in(&mut self, now: &Zoned, rows: &[TaskRow]) -> Look {
        look(now, rows, self.lead, &mut self.said)
    }

    /// What the notice says, if there is one.
    fn hears(&mut self, clock: &str, rows: &[TaskRow]) -> Option<String> {
        self.hears_in(&at(clock, BERLIN), rows)
    }

    fn hears_in(&mut self, now: &Zoned, rows: &[TaskRow]) -> Option<String> {
        words(&self.look_in(now, rows).due, now, false)
    }
}

#[test]
fn a_todo_is_said_once_when_it_is_due() {
    let mut app = App::on("2026-12-28T09:00:00");
    let rows = [todo("Call Anna", "2026-12-28 14:00")];
    let early = app.look("2026-12-28T13:59:30", &rows);
    assert!(early.due.is_empty());
    assert_eq!(early.sleep, Duration::from_secs(30));
    assert_eq!(app.look("2026-12-28T10:00:00", &rows).sleep, LONGEST_SLEEP);
    assert_eq!(
        app.hears("2026-12-28T14:00:00", &rows).as_deref(),
        Some("A to-do is due")
    );
    let after = app.look("2026-12-28T14:00:20", &rows);
    assert!(after.due.is_empty());
    assert_eq!(after.sleep, LONGEST_SLEEP);
    assert_eq!(app.hears("2026-12-29T14:00:00", &rows), None);
}

#[test]
fn a_reminder_may_come_before_the_hour_and_then_says_it() {
    let mut app = App::on("2026-12-28T09:00:00");
    app.lead = 10;
    let mut rows = vec![todo("Call Anna", "2026-12-28 14:00")];
    assert_eq!(app.hears("2026-12-28T13:49:59", &rows), None);
    assert_eq!(
        app.hears("2026-12-28T13:50:00", &rows).as_deref(),
        Some("A to-do is due at 14:00")
    );
    assert_eq!(app.hears("2026-12-28T14:00:00", &rows), None);
    // Written down with less time to go: at once.
    rows.push(todo("Post the letter", "2026-12-28 14:20"));
    assert_eq!(
        app.hears("2026-12-28T14:15:00", &rows).as_deref(),
        Some("A to-do is due at 14:20")
    );
    // The hour is shorter ahead now, but this one was said.
    app.lead = 0;
    assert_eq!(app.hears("2026-12-28T14:20:00", &rows), None);
}

#[test]
fn what_became_due_in_sleep_is_said_once_with_its_hour() {
    let rows = [
        todo("Call Anna", "2026-12-28 14:00"),
        todo("Book flights", "2026-12-28 15:30"),
        todo("Buy adapters", "2026-12-28 16:00"),
    ];
    let mut app = App::on("2026-12-28T13:00:00");
    assert_eq!(
        app.hears("2026-12-28T14:40:00", &rows[..1]).as_deref(),
        Some("A to-do was due at 14:00")
    );
    assert_eq!(app.hears("2026-12-28T14:41:00", &rows[..1]), None);

    let mut app = App::on("2026-12-28T13:00:00");
    assert_eq!(
        app.hears("2026-12-28T18:00:00", &rows).as_deref(),
        Some("3 to-dos were due")
    );
    assert_eq!(app.hears("2026-12-28T18:01:00", &rows), None);

    // Overnight, the day is said too.
    let mut app = App::on("2026-12-28T13:00:00");
    assert_eq!(
        app.hears("2026-12-29T08:00:00", &rows[..1]).as_deref(),
        Some("A to-do was due at 14:00 on 28 December")
    );
}

#[test]
fn several_at_one_hour_are_one_notice() {
    let rows = [
        todo("Call Anna", "2026-12-28 14:00"),
        todo("Book flights", "2026-12-28 14:00"),
    ];
    let mut app = App::on("2026-12-28T13:00:00");
    assert_eq!(
        app.hears("2026-12-28T14:00:00", &rows).as_deref(),
        Some("2 to-dos are due")
    );
    let mut app = App::on("2026-12-28T13:00:00");
    app.lead = 30;
    assert_eq!(
        app.hears("2026-12-28T13:30:00", &rows).as_deref(),
        Some("2 to-dos are due at 14:00")
    );
}

#[test]
fn a_restart_says_nothing_twice_and_what_was_missed_once() {
    let dir = std::env::temp_dir().join(format!("kasten-reminders-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let mut app = App::on("2026-12-28T13:00:00");
    let rows = [
        todo("Call Anna", "2026-12-28 14:00"),
        todo("Book flights", "2026-12-28 15:00"),
    ];
    assert!(app.hears("2026-12-28T14:00:00", &rows).is_some());
    keep(&dir, "one", &app.said).unwrap();
    keep(&dir, "two", &Said::default()).unwrap();
    let file = std::fs::read_to_string(dir.join(FILE)).unwrap();
    for private in ["Anna", "projects", "Seaside"] {
        assert!(!file.contains(private), "{private} is in the app's file");
    }

    let again = || App {
        said: own_files::load::<Kept>(&dir.join(FILE))
            .remove("one")
            .unwrap(),
        lead: 0,
    };
    assert_eq!(again().said, app.said);
    assert_eq!(again().hears("2026-12-28T14:01:00", &rows), None);
    assert_eq!(
        again().hears("2026-12-28T17:00:00", &rows).as_deref(),
        Some("A to-do was due at 15:00")
    );
    for n in 0..20 {
        keep(&dir, &format!("more {n}"), &app.said).unwrap();
    }
    assert_eq!(own_files::load::<Kept>(&dir.join(FILE)).len(), 8);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn nothing_old_is_said_when_reminders_are_turned_on() {
    let rows = [
        todo("Call Anna", "2026-12-28 14:00"),
        todo("Book flights", "2026-12-28 15:00"),
    ];
    let mut app = App {
        said: Said::default(),
        lead: 0,
    };
    assert_eq!(app.hears("2026-12-28T14:01:00", &rows), None);
    // Off over three o'clock, then on again.
    rest(&mut app.said);
    assert_eq!(app.hears("2026-12-28T15:01:00", &rows), None);
    assert_eq!(app.hears("2026-12-28T15:02:00", &rows), None);
}

#[test]
fn a_moved_todo_is_due_anew_and_a_reworded_or_renamed_one_is_not() {
    let mut app = App::on("2026-12-28T13:00:00");
    let mut row = todo("Call Anna", "2026-12-28 14:00");
    assert!(
        app.hears("2026-12-28T14:00:00", std::slice::from_ref(&row))
            .is_some()
    );
    row.text = "Call Anna back @2026-12-28 14:00".into();
    assert_eq!(app.hears("2026-12-28T14:01:00", &[row]), None);

    let mut renamed = todo("Call Anna", "2026-12-28 14:00");
    renamed.path = "projects/trip/pages/calls.md".into();
    assert_eq!(app.hears("2026-12-28T14:01:30", &[renamed]), None);

    let moved = [todo("Call Anna", "2026-12-28 15:00")];
    assert_eq!(app.hears("2026-12-28T14:02:00", &moved), None);
    assert_eq!(
        app.hears("2026-12-28T15:00:00", &moved).as_deref(),
        Some("A to-do is due")
    );
}

#[test]
fn a_ticked_todo_is_not_said_and_hides_no_other() {
    let mut app = App::on("2026-12-28T13:00:00");
    let mut rows = [
        todo("Call Anna", "2026-12-28 14:00"),
        todo("Book flights", "2026-12-28 14:00"),
    ];
    rows[0].done = true;
    let due = app.look("2026-12-28T14:00:00", &rows).due;
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].row.text, rows[1].text);
    // Unticked the day after, while the clock went on looking, it is no news.
    app.look("2026-12-28T15:00:00", &rows);
    rows[0].done = false;
    assert_eq!(app.hears("2026-12-29T10:00:00", &rows), None);
}

#[test]
fn an_hour_already_gone_when_it_is_written_down_is_not_said() {
    let mut app = App::on("2026-12-28T13:00:00");
    app.look("2026-12-28T15:00:00", &[]);
    let rows = [todo("Call Anna", "2026-12-28 14:00")];
    assert_eq!(app.hears("2026-12-28T15:01:00", &rows), None);
    // One that reached the index a moment after its hour is.
    app.look("2026-12-28T16:00:10", &[]);
    let rows = [todo("Book flights", "2026-12-28 16:00")];
    assert!(app.hears("2026-12-28T16:00:40", &rows).is_some());
}

#[test]
fn a_clock_put_back_says_nothing_twice_and_goes_on_from_there() {
    let mut app = App::on("2026-12-28T13:00:00");
    let rows = [
        todo("Call Anna", "2026-12-28 14:00"),
        todo("Book flights", "2027-06-01 09:00"),
    ];
    // A year ahead by mistake, and put right.
    assert_eq!(
        app.hears("2027-12-28T13:00:00", &rows).as_deref(),
        Some("2 to-dos were due")
    );
    let new = [todo("Buy adapters", "2026-12-28 15:00")];
    assert_eq!(app.hears("2026-12-28T13:05:00", &new), None);
    assert!(app.hears("2026-12-28T15:00:00", &new).is_some());

    let mut app = App::on("2026-12-28T13:00:00");
    assert!(app.hears("2026-12-28T14:00:00", &rows).is_some());
    assert_eq!(app.hears("2026-12-28T12:00:00", &rows), None);
    assert_eq!(app.hears("2026-12-28T14:00:00", &rows), None);
}

#[test]
fn the_hour_the_clocks_change_is_said_once() {
    // Spring: 02:00 becomes 03:00, so half past two comes at half past three.
    let mut app = App::on("2026-03-29T01:00:00");
    let rows = [todo("Check the oven", "2026-03-29 02:30")];
    assert_eq!(app.hears("2026-03-29T01:59:59", &rows), None);
    let look = app.look("2026-03-29T03:00:00", &rows);
    assert!(look.due.is_empty());
    assert_eq!(
        app.hears("2026-03-29T03:30:00", &rows).as_deref(),
        Some("A to-do is due")
    );
    assert_eq!(app.hears("2026-03-29T03:31:00", &rows), None);

    // Autumn: 03:00 becomes 02:00, and half past two comes twice.
    let start = at("2026-10-25T00:00:00", BERLIN);
    let mut app = App {
        said: Said::default(),
        lead: 0,
    };
    let rows = [todo("Check the oven", "2026-10-25 02:30")];
    let heard: Vec<_> = (0..300)
        .filter_map(|minute| {
            let now = start
                .checked_add(jiff::Span::new().minutes(minute))
                .unwrap();
            app.hears_in(&now, &rows).map(|_| minute)
        })
        .collect();
    assert_eq!(heard, [150]);
}

#[test]
fn a_journey_moves_the_hour_with_the_persons_clock() {
    let rows = [todo("Call Anna", "2026-12-28 14:00")];
    // East, past the hour while the computer slept.
    let mut app = App {
        said: Said::default(),
        lead: 0,
    };
    app.look_in(&at("2026-12-28T09:00:00", "America/New_York"), &rows);
    assert_eq!(
        app.hears_in(&at("2026-12-28T16:00:00", BERLIN), &rows)
            .as_deref(),
        Some("A to-do was due at 14:00")
    );
    // West, where the same hour comes again: it was said.
    assert_eq!(
        app.hears_in(&at("2026-12-28T14:00:00", "America/New_York"), &rows),
        None
    );
}

#[test]
fn what_is_remembered_stays_small() {
    let mut app = App::on("2026-01-01T00:00:00");
    let rows: Vec<_> = (0..3000)
        .map(|n| {
            let day = 1 + n % 28;
            todo(&format!("To-do {n}"), &format!("2026-01-{day:02} 10:00"))
        })
        .collect();
    app.look("2026-01-29T00:00:00", &rows);
    assert!(app.said.said.len() <= 1500, "{}", app.said.said.len());
    assert_eq!(app.hears("2026-01-29T00:01:00", &rows), None);
    app.look("2026-03-01T00:00:00", &[]);
    assert!(app.said.said.is_empty());
}

#[test]
fn a_notice_names_the_todo_only_when_that_is_allowed() {
    let mut app = App::on("2026-12-28T13:00:00");
    let now = at("2026-12-28T14:00:00", BERLIN);
    let mut rows = vec![todo("Call Anna", "2026-12-28 14:00")];
    let due = app.look_in(&now, &rows).due;
    let says = |named| {
        let words = words(&due, &now, named).unwrap();
        let (title, body) = Notice::TodoDue { words }.words();
        assert_eq!(title, "KastenFlow reminder");
        body
    };
    assert_eq!(says(false), "A to-do is due");
    assert_eq!(says(true), "“Call Anna” is due");

    // Never the page's name, and never several.
    let mut app = App::on("2026-12-28T13:00:00");
    rows.push(todo("Book flights", "2026-12-28 14:00"));
    let due = app.look_in(&now, &rows).due;
    assert_eq!(words(&due, &now, true).unwrap(), "2 to-dos are due");
    // A long one is cut.
    let mut app = App::on("2026-12-28T13:00:00");
    let long = [todo(&"é".repeat(300), "2026-12-28 14:00")];
    let due = app.look_in(&now, &long).due;
    let said = words(&due, &now, true).unwrap();
    assert!(said.chars().count() < 120 && said.contains('…'));
}
