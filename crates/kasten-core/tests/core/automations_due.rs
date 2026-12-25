//! What starts an automation, and that nothing starts it twice: not two
//! programs, not a clock that changes, not a sleep of days, and not what
//! automations write themselves.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Barrier;

use kasten_core::agent::{AgentOp, Session};
use kasten_core::automation::due::{Due, claim};
use kasten_core::automation::ledger::Ledger;
use kasten_core::automation::schedule::{last_at, next_after};
use kasten_core::automation::{Draft, Every, Limits, Run, RunState, Step, Weekday, When, Why};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, in_zone, ulid_at};

use crate::automations_file::{every_day, journal};
use crate::common::{NOW, TempVault, dev_vault};

const MINUTE: u64 = 60_000;
const HOUR: u64 = 60 * MINUTE;
const DAY: u64 = 24 * HOUR;

/// A vault, and a folder of the app's own beside it that goes with it.
struct Desk {
    k: Kasten,
    t: TempVault,
    dir: PathBuf,
}

impl Drop for Desk {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

impl Desk {
    fn new() -> Desk {
        let t = dev_vault();
        let name = format!("kasten-ledger-{}", ulid_at(Instant::now().millis));
        Desk {
            k: Kasten::open(t.vault.root()).unwrap(),
            t,
            dir: std::env::temp_dir().join(name),
        }
    }

    fn ledger(&self) -> Ledger {
        Ledger::open(&self.dir)
    }

    /// Saves an automation and turns it on.
    fn on(&self, draft: &Draft, now: Instant) -> String {
        let k = &self.k;
        let file = k
            .save_automation(&Actor::Human, None, None, draft, now)
            .unwrap();
        self.ledger()
            .switch(k, &file.path, &file.hash, true, now)
            .unwrap();
        file.path
    }

    fn claim(&self, now: Instant) -> Vec<Due> {
        claim(&self.k, &self.ledger(), now).unwrap()
    }

    /// Why each automation starts at `now`.
    fn whys(&self, now: Instant) -> Vec<Why> {
        self.claim(now).into_iter().map(|due| due.why).collect()
    }

    /// A note written by hand, last changed at `modified`.
    fn note(&self, path: &str, front: &str, modified: Instant) {
        let file = self.t.vault.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        let id = ulid_at(modified.millis);
        fs::write(&file, format!("---\nid: {id}\n{front}\n---\nText\n")).unwrap();
        self.touch(path, modified);
    }

    fn touch(&self, path: &str, modified: Instant) {
        let file = self.t.vault.root().join(path);
        let time = std::time::UNIX_EPOCH + std::time::Duration::from_millis(modified.millis);
        let open = fs::OpenOptions::new().write(true).open(file).unwrap();
        open.set_modified(time).unwrap();
        self.k.outside_changes(&[path.to_owned()], modified.millis);
    }
}

fn at(text: &str) -> Instant {
    Instant {
        millis: kasten_core::policy::parse_time(text).unwrap(),
    }
}

fn after(from: Instant, millis: u64) -> Instant {
    Instant {
        millis: from.millis + millis,
    }
}

fn tagged(tag: &str) -> Draft {
    journal(When::Tag { tag: tag.into() })
}

/// Los Angeles in 2026: summer time from 8 March 10:00 UTC to 1 November
/// 09:00 UTC.
fn los_angeles(at: i64) -> i32 {
    if (1_772_964_000..1_793_523_600).contains(&at) {
        -7 * 3600
    } else {
        -8 * 3600
    }
}

#[test]
fn a_time_is_claimed_once_by_many_threads_with_two_ledgers() {
    let desk = Desk::new();
    let morning = at("2026-10-01T08:00:00Z");
    desk.on(&journal(every_day("09:00")), morning);
    let (one, two) = (desk.ledger(), Ledger::open(&desk.dir.join(".")));
    let other = Kasten::open(desk.t.vault.root()).unwrap();
    for day in 0..3 {
        let now = after(morning, HOUR + 1_000 + day * DAY);
        let start = Barrier::new(16);
        let claimed: usize = std::thread::scope(|scope| {
            let tries: Vec<_> = (0..16)
                .map(|i| {
                    let (k, ledger) = if i % 2 == 0 {
                        (&desk.k, &one)
                    } else {
                        (&other, &two)
                    };
                    let start = &start;
                    scope.spawn(move || {
                        start.wait();
                        claim(k, ledger, now).unwrap().len()
                    })
                })
                .collect();
            tries.into_iter().map(|t| t.join().unwrap()).sum()
        });
        assert_eq!(claimed, 1, "day {day}");
    }
}

#[test]
fn it_is_off_until_turned_on_and_never_starts_for_a_time_before_that() {
    let desk = Desk::new();
    let draft = journal(every_day("09:00"));
    let file = desk
        .k
        .save_automation(&Actor::Human, None, None, &draft, NOW)
        .unwrap();
    let ledger = desk.ledger();
    assert!(!ledger.state_of(&file).on);
    assert!(desk.claim(at("2026-10-01T09:00:30Z")).is_empty());
    // Turned on half a minute after its time: tomorrow is the first.
    let on = at("2026-10-01T09:00:30Z");
    ledger
        .switch(&desk.k, &file.path, &file.hash, true, on)
        .unwrap();
    assert!(ledger.state_of(&file).on);
    assert_eq!(ledger.next(&file, on), Some(at("2026-10-02T09:00:00Z")));
    assert!(desk.claim(after(on, 1_000)).is_empty());
    assert!(desk.claim(at("2026-10-02T08:59:59Z")).is_empty());
    assert_eq!(desk.whys(at("2026-10-02T09:00:00Z")), [Why::Time]);
    assert!(desk.claim(at("2026-10-02T09:00:20Z")).is_empty());
    // Off is off, also without its file.
    ledger.switch(&desk.k, &file.path, "", false, on).unwrap();
    assert!(desk.claim(at("2026-10-03T09:00:00Z")).is_empty());
    assert_eq!(ledger.next(&file, on), None);
}

#[test]
fn days_asleep_are_caught_up_once_with_the_newest_time() {
    let desk = Desk::new();
    desk.on(&journal(every_day("09:00")), at("2026-10-01T08:00:00Z"));
    assert_eq!(desk.whys(at("2026-10-09T08:00:00Z")), [Why::CaughtUp]);
    assert!(desk.claim(at("2026-10-09T08:00:20Z")).is_empty());
    assert_eq!(desk.whys(at("2026-10-09T09:01:59Z")), [Why::Time]);
    assert_eq!(desk.whys(at("2026-10-10T09:02:01Z")), [Why::CaughtUp]);
}

#[test]
fn a_clock_set_back_by_hand_starts_nothing_again() {
    let desk = Desk::new();
    let path = desk.on(&journal(every_day("09:00")), at("2026-10-01T08:00:00Z"));
    assert_eq!(desk.whys(at("2026-10-05T09:00:05Z")), [Why::Time]);
    for back in ["2026-10-05T08:59:00Z", "2026-10-02T12:00:00Z"] {
        for minutes in 0..5 {
            let now = after(at(back), minutes * MINUTE);
            assert!(desk.claim(now).is_empty(), "{back}");
        }
    }
    let file = desk.k.automation(&path).unwrap();
    let next = desk.ledger().next(&file, at("2026-10-02T12:00:00Z"));
    assert_eq!(next, Some(at("2026-10-06T09:00:00Z")));
    assert_eq!(desk.whys(at("2026-10-06T09:00:05Z")), [Why::Time]);
}

/// How often it starts when looked at every minute from `from` for a day and
/// a half.
fn starts(at_time: &str, from: &str) -> Vec<String> {
    let desk = Desk::new();
    let from = at(from);
    desk.on(&journal(every_day(at_time)), from);
    (1..36 * 60)
        .map(|minute| after(from, minute * MINUTE))
        .filter(|now| !desk.claim(*now).is_empty())
        .map(Instant::rfc3339)
        .collect()
}

#[test]
fn an_hour_that_comes_twice_or_not_at_all_starts_it_once() {
    in_zone(los_angeles, || {
        // 01:30 on 1 November is there twice: 08:30 and 09:30 UTC.
        assert_eq!(
            starts("01:30", "2026-11-01T07:10:00Z"),
            ["2026-11-01T08:30:00Z", "2026-11-02T09:30:00Z"]
        );
        // 02:30 on 8 March is not: 03:00 there is 10:00 UTC.
        assert_eq!(
            starts("02:30", "2026-03-08T08:10:00Z"),
            ["2026-03-08T10:00:00Z", "2026-03-09T09:30:00Z"]
        );
    });
}

#[test]
fn a_journey_west_does_not_start_the_same_day_twice() {
    let desk = Desk::new();
    let draft = journal(every_day("16:00"));
    in_zone(
        |_| 2 * 3600,
        || {
            desk.on(&draft, at("2026-10-01T08:00:00Z"));
            assert_eq!(desk.whys(at("2026-10-01T14:00:00Z")), [Why::Time]);
        },
    );
    in_zone(
        |_| -5 * 3600,
        || {
            assert!(desk.claim(at("2026-10-01T21:00:00Z")).is_empty());
            assert_eq!(desk.whys(at("2026-10-02T21:00:00Z")), [Why::Time]);
        },
    );
}

#[test]
fn times_come_round_on_the_days_they_name() {
    let week = When::Time {
        every: Every::Week,
        at: "16:00".into(),
        days: vec![Weekday::Friday, Weekday::Monday],
        day: None,
    };
    // 1 October 2026 is a Thursday.
    let thursday = at("2026-10-01T12:00:00Z");
    let friday = at("2026-10-02T16:00:00Z");
    assert_eq!(next_after(&week, thursday), Some(friday));
    assert_eq!(next_after(&week, friday), Some(at("2026-10-05T16:00:00Z")));
    assert_eq!(last_at(&week, thursday), Some(at("2026-09-28T16:00:00Z")));
    assert_eq!(last_at(&week, friday), Some(friday));
    let month = When::Time {
        every: Every::Month,
        at: "00:00".into(),
        days: vec![],
        day: Some(31),
    };
    assert_eq!(
        next_after(&month, at("2028-01-31T00:00:00Z")),
        Some(at("2028-02-29T00:00:00Z"))
    );
    assert_eq!(
        last_at(&month, at("2026-12-30T00:00:00Z")),
        Some(at("2026-11-30T00:00:00Z"))
    );
    assert_eq!(next_after(&When::Button, thursday), None);
    assert_eq!(last_at(&When::Capture, thursday), None);
}

#[test]
fn a_file_changed_since_does_not_run_until_it_is_looked_at_again() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    let path = desk.on(&journal(every_day("09:00")), on);
    let file = desk.t.vault.root().join(&path);
    let text = fs::read_to_string(&file).unwrap();
    let old = desk.k.automation(&path).unwrap();
    fs::write(&file, text.replace("Reviewed", "Sent")).unwrap();
    assert!(desk.claim(at("2026-10-01T09:00:00Z")).is_empty());
    let now = desk.k.automation(&path).unwrap();
    let ledger = desk.ledger();
    let state = ledger.state_of(&now);
    assert!(!state.on && state.changed);
    // The hash that was looked at is not the file's any more.
    let err = ledger
        .switch(&desk.k, &path, &old.hash, true, on)
        .unwrap_err();
    assert!(err.to_string().contains("changed since"), "{err}");
    ledger
        .switch(&desk.k, &path, &now.hash, true, at("2026-10-01T10:00:00Z"))
        .unwrap();
    assert!(ledger.state_of(&now).on);
    // None from before it was turned on again.
    assert!(desk.claim(at("2026-10-01T10:00:30Z")).is_empty());
    assert_eq!(desk.claim(at("2026-10-02T09:00:00Z")).len(), 1);
    // Gone: nothing runs and nothing fails.
    fs::remove_file(&file).unwrap();
    assert!(desk.claim(at("2026-10-03T09:00:00Z")).is_empty());
}

#[test]
fn a_file_that_is_refused_is_never_due_and_cannot_be_turned_on() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    let path = desk.on(&journal(every_day("09:00")), on);
    let file = desk.t.vault.root().join(&path);
    let text = fs::read_to_string(&file).unwrap();
    let bad = [
        text.replace("when: {", "when: {shell: ls, "),
        text.replace("09:00", "29:00"),
        text.replace("title: Weekly review", "title: [W"),
        text.replace("type: automation", "type: page"),
        format!("{text}{}", "x".repeat(70_000)),
    ];
    for (i, text) in bad.iter().enumerate() {
        fs::write(&file, text).unwrap();
        let hash = kasten_core::content_hash(text);
        let turned = desk.ledger().switch(&desk.k, &path, &hash, true, on);
        assert!(turned.is_err(), "{i}");
        for day in 0..3 {
            let now = after(on, HOUR + day * DAY);
            assert!(desk.claim(now).is_empty(), "{i}");
        }
    }
}

#[test]
fn a_new_capture_starts_it_once_when_it_is_quiet() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    desk.note("inbox/before.md", "title: Before", after(on, 0));
    desk.on(&journal(When::Capture), on);
    let later = after(on, HOUR);
    assert!(desk.claim(later).is_empty(), "what was there");

    desk.note("inbox/new.md", "title: New", later);
    desk.note("library/else.md", "title: Elsewhere", later);
    assert!(desk.claim(after(later, 19_000)).is_empty(), "still warm");
    let due = desk.claim(after(later, 20_000));
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].why, Why::Capture);
    assert_eq!(due[0].subjects, ["inbox/new.md"]);
    // Not again, whatever becomes of it.
    desk.touch("inbox/new.md", after(later, HOUR));
    assert!(desk.claim(after(later, 2 * HOUR)).is_empty());

    // An old note that turns up in the Inbox is no new capture.
    let old = "title: Old\ncreated: 2026-09-01T10:00:00Z";
    desk.note("inbox/old.md", old, after(later, HOUR));
    let today = "title: Today\ncreated: 2026-10-01";
    desk.note("inbox/today.md", today, after(later, HOUR + 1));
    let due = desk.claim(after(later, 2 * HOUR));
    assert_eq!(due[0].subjects, ["inbox/today.md"]);
}

#[test]
fn a_tag_starts_it_when_it_is_given_and_again_when_given_anew() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    let note = |tags: &str, now| {
        let file = desk.t.vault.root().join("library/n.md");
        let text = format!("---\nid: 01NOTE\ntitle: N\ntags: [{tags}]\n---\n");
        fs::write(file, text).unwrap();
        desk.touch("library/n.md", now);
    };
    desk.note("library/before.md", "title: B\ntags: [Read]", on);
    note("", on);
    desk.on(&tagged("read"), on);
    assert!(desk.claim(after(on, HOUR)).is_empty());
    note("other, READ", after(on, HOUR));
    let due = desk.claim(after(on, HOUR + MINUTE));
    assert_eq!(due.len(), 1);
    assert_eq!((due[0].why, due[0].subjects.len()), (Why::Tag, 1));
    note("READ", after(on, 2 * HOUR));
    assert!(desk.claim(after(on, 3 * HOUR)).is_empty());
    // To the trash and back is not a tag given anew.
    let stamp = desk.k.trash(&Actor::Human, "library/n.md", on).unwrap();
    assert!(desk.claim(after(on, 3 * HOUR)).is_empty());
    let back = kasten_core::restore_note(&desk.t.vault, &stamp).unwrap();
    desk.touch(&back.meta.path, after(on, 3 * HOUR));
    assert!(desk.claim(after(on, 4 * HOUR)).is_empty());
    // Taken off and given again it is.
    note("", after(on, 4 * HOUR));
    assert!(desk.claim(after(on, 5 * HOUR)).is_empty());
    note("read", after(on, 5 * HOUR));
    assert_eq!(desk.whys(after(on, 6 * HOUR)), [Why::Tag]);
}

#[test]
fn what_automations_write_starts_none() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    desk.on(&tagged("read"), on);
    desk.on(&journal(When::Capture), on);
    let ledger = desk.ledger();
    let ours = "inbox/ours.md".to_owned();
    // Told before or after the file is there, and by another program.
    ledger
        .wrote("a session", std::slice::from_ref(&ours))
        .unwrap();
    assert!(desk.claim(on).is_empty());
    desk.note(&ours, "title: Ours\ntags: [read]", after(on, HOUR));
    assert!(desk.claim(after(on, 2 * HOUR)).is_empty());
    desk.touch(&ours, after(on, 2 * HOUR));
    assert!(desk.claim(after(on, 3 * HOUR)).is_empty());
    // A person's note beside it does.
    desk.note("inbox/mine.md", "title: Mine", after(on, 3 * HOUR));
    let due = desk.claim(after(on, 4 * HOUR));
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].subjects, ["inbox/mine.md"]);
}

#[test]
fn a_run_takes_fifty_notes_at_most_and_a_day_has_its_most_runs() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    let draft = Draft {
        limits: Limits {
            runs_a_day: 2,
            ..Limits::default()
        },
        ..journal(When::Capture)
    };
    let path = desk.on(&draft, on);
    for i in 0..120_u64 {
        desk.note(
            &format!("inbox/n{i}.md"),
            &format!("title: N{i}"),
            after(on, i),
        );
    }
    let now = after(on, HOUR);
    let sizes = |now| -> Vec<usize> {
        desk.claim(now)
            .iter()
            .map(|due| due.subjects.len())
            .collect()
    };
    assert_eq!(sizes(now), [50]);
    // Off and on again is no way round the count of the day.
    assert_eq!(sizes(now), [50]);
    assert!(sizes(now).is_empty());
    // A clock set back to yesterday gives no fresh count either.
    assert!(
        sizes(Instant {
            millis: now.millis - DAY
        })
        .is_empty()
    );
    // What had no turn has it the next day.
    assert_eq!(sizes(after(now, DAY)), [20]);
    assert!(sizes(after(now, DAY)).is_empty());

    let file = desk.k.automation(&path).unwrap();
    let ledger = desk.ledger();
    let tomorrow = after(now, DAY);
    let turn = |on| {
        ledger
            .switch(&desk.k, &path, &file.hash, on, tomorrow)
            .unwrap()
    };
    for round in 0..3_u64 {
        turn(false);
        turn(true);
        let name = format!("inbox/again{round}.md");
        desk.note(&name, "title: Again", after(tomorrow, 1_000));
        let due = sizes(after(tomorrow, MINUTE));
        assert_eq!(due.len(), usize::from(round == 0), "{round}");
    }
}

#[test]
fn a_damaged_ledger_is_kept_aside_and_everything_is_off() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    let path = desk.on(&journal(every_day("09:00")), on);
    let state = desk.dir.join("state.json");
    let whole = fs::read_to_string(&state).unwrap();
    let file = desk.k.automation(&path).unwrap();
    let ledger = desk.ledger();
    let damaged = [
        whole[..whole.len() / 2].to_owned(),
        String::new(),
        "[]".into(),
        whole.replace("\"onSince\"", "\"since\""),
        whole.replace("true", "\"true\""),
    ];
    for text in &damaged {
        fs::write(&state, text).unwrap();
        assert_eq!(ledger.state_of(&file), Default::default(), "{text}");
        assert_eq!(ledger.next(&file, on), None);
        assert!(desk.claim(at("2026-10-01T09:00:00Z")).is_empty(), "{text}");
        // The next change keeps what was there under another name.
        ledger.switch(&desk.k, &path, "", false, on).unwrap();
        let kept = fs::read_dir(&desk.dir)
            .unwrap()
            .flatten()
            .filter(|entry| fs::read_to_string(entry.path()).is_ok_and(|t| t == *text))
            .count();
        assert!(kept >= 1, "{text}");
        assert!(!ledger.state_of(&file).on);
    }
    ledger.switch(&desk.k, &path, &file.hash, true, on).unwrap();
    assert_eq!(desk.whys(at("2026-10-01T09:00:00Z")), [Why::Time]);
}

#[test]
fn a_vault_brings_nothing_that_is_on() {
    let desk = Desk::new();
    desk.on(&journal(every_day("09:00")), at("2026-10-01T08:00:00Z"));
    let elsewhere = Ledger::open(&desk.dir.join("other computer"));
    let due = claim(&desk.k, &elsewhere, at("2026-10-01T09:00:00Z")).unwrap();
    assert!(due.is_empty());
    assert!(!holds(desk.t.vault.root(), "ledger.lock"));
}

fn holds(dir: &Path, name: &str) -> bool {
    fs::read_dir(dir).unwrap().flatten().any(|entry| {
        entry.file_name() == name
            || (entry.file_type().unwrap().is_dir() && holds(&entry.path(), name))
    })
}

fn run(path: &str, started: Instant) -> Run {
    Run {
        id: ulid_at(started.millis),
        path: path.into(),
        title: "T".into(),
        why: Why::Time,
        state: RunState::Running,
        started: started.millis,
        ended: None,
        seen: started.millis,
        subjects: vec![],
        engine: None,
        session: "s".into(),
        changes: None,
        proposals: vec![],
        read: vec![],
        wrote: vec![],
        did: vec![],
        said: String::new(),
        turns: 0,
        tokens: 0,
        dollars: None,
        problem: None,
        before: None,
        after: None,
    }
}

#[test]
fn a_run_is_settled_once_and_a_lost_one_is_closed() {
    let desk = Desk::new();
    let ledger = desk.ledger();
    assert!(ledger.runs(None, 10).unwrap().is_empty());
    let mut waiting = run("automations/a.md", NOW);
    ledger.save_run(&waiting).unwrap();
    waiting.state = RunState::Waiting;
    ledger.save_run(&waiting).unwrap();
    let wins = std::thread::scope(|scope| {
        let settle = |to| {
            let (dir, id) = (&desk.dir, &waiting.id);
            scope.spawn(move || {
                Ledger::open(dir)
                    .settle_run(id, &[RunState::Waiting], to)
                    .is_ok()
            })
        };
        let tries: Vec<_> = (0..8)
            .map(|i| {
                settle(if i % 2 == 0 {
                    RunState::Applied
                } else {
                    RunState::Discarded
                })
            })
            .collect();
        tries
            .into_iter()
            .map(|t| t.join().unwrap())
            .filter(|won| *won)
            .count()
    });
    assert_eq!(wins, 1);

    let mut lost = run("automations/b.md", after(NOW, 1_000));
    ledger.save_run(&lost).unwrap();
    let limit = after(NOW, 1_000 + 2 * MINUTE);
    assert!(ledger.close_lost(limit).unwrap().is_empty());
    let closed = ledger.close_lost(after(limit, 1)).unwrap();
    assert_eq!(closed.len(), 1);
    assert_eq!(closed[0].state, RunState::Failed);
    assert!(closed[0].problem.as_ref().unwrap().contains("closed while"));
    assert!(ledger.close_lost(after(limit, 1)).unwrap().is_empty());
    // A program that wakes up later does not bring it back.
    lost.seen = limit.millis + 5;
    assert!(ledger.save_run(&lost).is_err());

    // Newest first, and by automation.
    let all: Vec<String> = ledger
        .runs(None, 10)
        .unwrap()
        .into_iter()
        .map(|r| r.path)
        .collect();
    assert_eq!(all, ["automations/b.md", "automations/a.md"]);
    assert_eq!(ledger.runs(Some("automations/a.md"), 10).unwrap().len(), 1);
    for id in ["", "../state", "0000000000000000000000000/", "x"] {
        assert!(ledger.load_run(id).is_err(), "{id}");
    }
}

#[test]
fn an_automation_with_an_unknown_step_of_a_newer_version_never_starts() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    let draft = Draft {
        steps: vec![Step::Journal { text: "a".into() }],
        ..journal(every_day("09:00"))
    };
    let path = desk.on(&draft, on);
    let file = desk.t.vault.root().join(&path);
    let text = fs::read_to_string(&file).unwrap();
    fs::write(&file, text.replace("kind: journal", "kind: later")).unwrap();
    assert!(desk.claim(at("2026-10-01T09:00:00Z")).is_empty());
    let found = &desk.k.automations().unwrap()[0];
    assert!(found.draft.as_ref().unwrap_err().contains("later"));
}

#[test]
fn a_tag_that_is_renamed_is_followed_and_the_automation_stays_on() {
    let desk = Desk::new();
    desk.k.start_history().unwrap();
    let on = at("2026-10-01T08:00:00Z");
    desk.note("library/old.md", "title: Old\ntags: [read]", on);
    desk.note("library/other.md", "title: Other\ntags: [papers]", on);
    let path = desk.on(&tagged("read"), on);
    let before = desk.k.automation(&path).unwrap();
    let is_on = |on: bool| {
        let ledger = desk.ledger();
        ledger.follow(&desk.k).unwrap();
        let file = desk.k.automation(&path).unwrap();
        let switch = ledger.state_of(&file);
        assert_eq!((switch.on, switch.changed), (on, !on));
        file
    };

    let done = desk
        .k
        .rename_tag(&Actor::Human, "read", "papers", after(on, HOUR))
        .unwrap();
    assert_eq!(done.automations, std::slice::from_ref(&before.title));
    let file = is_on(true);
    assert_ne!(file.hash, before.hash);
    assert_eq!(
        file.draft.unwrap().when,
        When::Tag {
            tag: "papers".into()
        }
    );
    // Neither the notes that got the new name nor those that had it start it.
    assert!(desk.claim(after(on, 2 * HOUR)).is_empty());
    desk.note(
        "library/new.md",
        "title: New\ntags: [papers]",
        after(on, 2 * HOUR),
    );
    let due = desk.claim(after(on, 3 * HOUR));
    assert_eq!(due.len(), 1);
    assert_eq!(due[0].subjects, ["library/new.md"]);

    // The one undo takes the file back too, and it is still on.
    desk.k
        .undo_commit(&done.commit.unwrap(), after(on, 4 * HOUR))
        .unwrap();
    assert_eq!(is_on(true).hash, before.hash);
    assert!(desk.claim(after(on, 5 * HOUR)).is_empty());

    // A change by anyone else still turns it off.
    let file = desk.t.vault.root().join(&path);
    let text = fs::read_to_string(&file).unwrap();
    fs::write(&file, text.replace("read", "papers2")).unwrap();
    is_on(false);
}

#[test]
fn a_write_the_app_had_no_time_to_note_starts_none() {
    let desk = Desk::new();
    desk.k.start_history().unwrap();
    let on = at("2026-10-01T08:00:00Z");
    desk.on(&tagged("read"), on);
    let ledger = desk.ledger();
    let session = Session::named("automation: Another", on);
    // Written, and closed before it was noted.
    ledger.will_write(&session.id, on).unwrap();
    let mut set = desk.k.begin_changes(&session, on);
    let op = AgentOp::CreateNote {
        note_type: "page".into(),
        title: "Ours".into(),
        body: "Text".into(),
        project: None,
        tags: vec!["read".into()],
        props: serde_json::Map::new(),
        parent: None,
        template: None,
    };
    desk.k.stage(&mut set, &session, &op, on).unwrap();
    desk.k.apply_changes(&set, "Ada", on).unwrap();
    let ours = desk
        .k
        .list()
        .unwrap()
        .into_iter()
        .find(|n| n.title == "Ours")
        .unwrap();
    desk.touch(&ours.path, on);
    assert!(desk.claim(after(on, 3 * DAY)).is_empty());
    // A person's note does.
    desk.note(
        "library/mine.md",
        "title: Mine\ntags: [read]",
        after(on, 3 * DAY),
    );
    assert_eq!(desk.whys(after(on, 3 * DAY + HOUR)), [Why::Tag]);
}

#[test]
fn a_project_that_is_renamed_leaves_the_automation_as_it_is() {
    let desk = Desk::new();
    let on = at("2026-10-01T08:00:00Z");
    let draft = Draft {
        steps: vec![Step::Move {
            project: Some("photo-organiser".into()),
        }],
        ..tagged("read")
    };
    let path = desk.on(&draft, on);
    // The file names the project's folder, which keeps its name.
    desk.k
        .rename(
            &Actor::Human,
            "projects/photo-organiser/_project.md",
            "Pictures",
            after(on, HOUR),
        )
        .unwrap();
    let file = desk.k.automation(&path).unwrap();
    assert!(desk.ledger().state_of(&file).on);
    desk.note(
        "library/new.md",
        "title: New\ntags: [read]",
        after(on, HOUR),
    );
    assert_eq!(desk.whys(after(on, 2 * HOUR)), [Why::Tag]);
}
