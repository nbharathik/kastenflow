//! The clock without a window: what is due runs once and waits for a yes, two
//! clocks on one ledger start nothing twice, and what fails shows in Health.

use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use kasten_core::agent::ApplyOutcome;
use kasten_core::automation::ledger::Ledger;
use kasten_core::automation::{
    Answer, Asker, Draft, Engine, Every, Into as Place, Job, Limits, Report, RunState, Step,
    Weekday, When, Why,
};
use kasten_core::{Instant, Kasten};

use super::clock::{Clock, NO_HISTORY, News};
use super::{commands, views};
use crate::commands::notes::HUMAN;

const DAY: u64 = 86_400_000;

/// A vault with a history and a ledger beside it, both gone at the end.
struct Desk {
    dir: PathBuf,
    kasten: Arc<Kasten>,
}

impl Desk {
    fn new(history: bool) -> Desk {
        static MADE: AtomicUsize = AtomicUsize::new(0);
        let dir = std::env::temp_dir().join(format!(
            "kasten-automations-{}-{}-{}",
            std::process::id(),
            kasten_core::ulid_at(Instant::now().millis),
            MADE.fetch_add(1, Ordering::Relaxed)
        ));
        let vault = dir.join("vault");
        std::fs::create_dir_all(vault.join("library")).unwrap();
        std::fs::write(
            vault.join("library/plan.md"),
            "---\ntitle: Plan\ntype: page\n---\nA plan.\n",
        )
        .unwrap();
        let kasten = Kasten::init(&vault, "Clock").unwrap();
        let kasten = if history {
            kasten
        } else {
            drop(kasten);
            std::fs::remove_dir_all(vault.join(".git")).unwrap();
            Kasten::open(&vault).unwrap()
        };
        Desk {
            dir,
            kasten: Arc::new(kasten),
        }
    }

    fn ledger(&self) -> Ledger {
        Ledger::open(&self.dir.join("ledger"))
    }

    /// A clock, and what it told.
    fn clock(&self, asker: impl Asker + Send + Sync + 'static) -> (Arc<Clock>, Told) {
        let told = Told::default();
        let heard = Arc::clone(&told);
        let clock = Clock::new(
            Arc::clone(&self.kasten),
            self.ledger(),
            Box::new(asker),
            Box::new(move |news| heard.lock().unwrap().push(news)),
        );
        (Arc::new(clock), told)
    }

    /// Makes an automation and turns it on as of `since`.
    fn on(&self, draft: &Draft, since: Instant) -> String {
        let file = self
            .kasten
            .save_automation(&HUMAN, None, None, draft, since)
            .unwrap();
        self.ledger()
            .switch(&self.kasten, &file.path, &file.hash, true, since)
            .unwrap();
        file.path
    }

    fn commits(&self) -> usize {
        self.kasten.log(None, 100).unwrap().len()
    }
}

impl Drop for Desk {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

type Told = Arc<Mutex<Vec<News>>>;

/// An agent that answers with these words, or trips.
struct Says(Option<&'static str>);

impl Asker for Says {
    fn ask(&self, _: &Job<'_>) -> Answer {
        match self.0 {
            Some("panic") => panic!("the stand-in tripped"),
            problem => Answer {
                problem: problem.map(str::to_owned),
                ..Answer::default()
            },
        }
    }
}

fn weekly(step: Step, prompt: &str) -> Draft {
    Draft {
        title: "Weekly review".to_owned(),
        when: When::Time {
            every: Every::Week,
            at: "16:00".to_owned(),
            days: vec![Weekday::Friday],
            day: None,
        },
        steps: vec![step],
        prompt: prompt.to_owned(),
        limits: Limits::default(),
        without_review: false,
    }
}

fn review() -> Draft {
    weekly(
        Step::Fill {
            what: Report::WeeklyReview,
            into: Place::Page,
        },
        "",
    )
}

fn asking() -> Draft {
    weekly(
        Step::Ask {
            engine: Engine::ClaudeCode,
            provider: None,
            model: None,
        },
        "Look at the week.",
    )
}

/// Long enough ago for one Friday to have passed.
fn last_week() -> Instant {
    Instant {
        millis: Instant::now().millis - 8 * DAY,
    }
}

#[test]
fn a_weekly_review_that_is_due_waits_for_a_yes_and_is_then_one_commit() {
    let desk = Desk::new(true);
    let path = desk.on(&review(), last_week());
    let (clock, told) = desk.clock(Says(None));
    desk.kasten.commit_edits().unwrap();
    let before = desk.commits();

    let now = Instant::now();
    assert_eq!(clock.look(now), Ok(1));
    assert!(clock.run_next());
    assert!(!clock.run_next());
    let runs = clock.ledger.runs(Some(&path), 10).unwrap();
    assert_eq!(runs.len(), 1);
    assert_eq!(runs[0].state, RunState::Waiting, "{:?}", runs[0].problem);
    assert!(matches!(runs[0].why, Why::CaughtUp | Why::Time));
    assert_eq!(told.lock().unwrap().last(), Some(&News::Waiting));
    assert_eq!(desk.commits(), before, "nothing is written before a yes");
    let held = views::changes(&desk.kasten, &runs[0]).unwrap();
    assert!(held.files.iter().any(|f| f.new));
    let list = views::list(&desk.kasten, &clock.ledger, Instant::now()).unwrap();
    assert!(list[0].on && list[0].waiting == 1 && list[0].next.is_some());

    // The same Friday does not come round again.
    assert_eq!(clock.look(now), Ok(0));

    let applied = commands::apply(&clock, &runs[0].id).unwrap();
    assert!(matches!(applied, ApplyOutcome::Applied { .. }));
    assert_eq!(desk.commits(), before + 1);
    assert!(commands::apply(&clock, &runs[0].id).is_err());
    assert_eq!(desk.commits(), before + 1);
}

#[test]
fn two_clocks_on_one_ledger_make_one_run() {
    let desk = Desk::new(true);
    let path = desk.on(&review(), last_week());
    let clocks = [desk.clock(Says(None)).0, desk.clock(Says(None)).0];
    let now = Instant::now();
    let looks: Vec<_> = clocks
        .iter()
        .map(|clock| {
            let clock = Arc::clone(clock);
            std::thread::spawn(move || clock.look(now).unwrap())
        })
        .collect();
    let claimed: usize = looks.into_iter().map(|look| look.join().unwrap()).sum();
    assert_eq!(claimed, 1);
    for clock in &clocks {
        while clock.run_next() {}
    }
    assert_eq!(clocks[0].ledger.runs(Some(&path), 10).unwrap().len(), 1);
}

#[test]
fn a_run_that_fails_or_panics_shows_in_health_and_leaves_nothing() {
    for (says, shown) in [
        ("It is not signed in", "not signed in"),
        ("panic", "the stand-in tripped"),
    ] {
        let desk = Desk::new(true);
        let path = desk.on(&asking(), last_week());
        let (clock, told) = desk.clock(Says(Some(says)));
        assert_eq!(clock.look(Instant::now()), Ok(1));
        assert!(clock.run_next());
        assert_eq!(told.lock().unwrap().last(), Some(&News::Failed));
        let failed = views::failures(&desk.kasten, &clock.ledger).unwrap();
        assert_eq!(failed.len(), 1);
        assert_eq!(failed[0].path, path);
        assert!(failed[0].problem.contains(shown), "{}", failed[0].problem);
        let run = &clock.ledger.runs(Some(&path), 1).unwrap()[0];
        assert!(run.changes.is_none() && run.ended.is_some());
        // One that is off is no concern of Health's.
        let hash = desk.kasten.automation(&path).unwrap().hash;
        commands::switch(&clock, &path, &hash, false).unwrap();
        assert!(
            views::failures(&desk.kasten, &clock.ledger)
                .unwrap()
                .is_empty()
        );
    }
}

#[test]
fn a_press_of_run_is_refused_while_the_same_one_works_and_can_be_stopped() {
    let desk = Desk::new(true);
    let path = desk.on(&review(), Instant::now());
    let (clock, _) = desk.clock(Says(None));
    let (run, due) = clock.press(&path, Instant::now()).unwrap();
    let again = clock.press(&path, Instant::now()).unwrap_err();
    assert!(again.contains("already running"), "{again}");
    let early = commands::apply(&clock, &run.id).unwrap_err();
    assert!(early.contains("still running"), "{early}");
    clock.halt(&run.id).unwrap();
    let id = run.id.clone();
    clock.finish(run, &due);
    assert_eq!(clock.ledger.load_run(&id).unwrap().state, RunState::Stopped);
    assert!(clock.press(&path, Instant::now()).is_ok());
}

#[test]
fn closing_the_app_ends_what_waited_for_its_turn_and_starts_nothing_more() {
    let desk = Desk::new(true);
    let path = desk.on(&review(), last_week());
    let (clock, _) = desk.clock(Says(None));
    assert_eq!(clock.look(Instant::now()), Ok(1));
    let mut ended = false;
    clock.close(|| ended = true);
    assert!(ended);
    assert!(!clock.run_next());
    let run = &clock.ledger.runs(Some(&path), 1).unwrap()[0];
    assert_eq!(run.state, RunState::Failed);
    assert!(run.problem.as_deref().unwrap().contains("closed"));
    assert!(clock.press(&path, Instant::now()).is_err());
}

#[test]
fn a_vault_without_history_keeps_them_off_and_says_why() {
    let desk = Desk::new(false);
    assert!(!desk.kasten.has_history());
    let file = desk
        .kasten
        .save_automation(&HUMAN, None, None, &review(), Instant::now())
        .unwrap();
    let (clock, _) = desk.clock(Says(None));
    let refused = commands::switch(&clock, &file.path, &file.hash, true).unwrap_err();
    assert_eq!(refused, NO_HISTORY);
    assert_eq!(
        clock.press(&file.path, Instant::now()).unwrap_err(),
        NO_HISTORY
    );
    let list = views::list(&desk.kasten, &clock.ledger, Instant::now()).unwrap();
    assert!(!list[0].on);
    assert_eq!(list[0].problem.as_deref(), Some(NO_HISTORY));
}
