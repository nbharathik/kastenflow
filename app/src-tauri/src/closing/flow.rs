//! What a request to hide the window, quit or restart does, given what is
//! already under way, as a pure state machine. The Tauri glue in `mod.rs`
//! feeds it events and carries out what it answers.
//!
//! A request is held while the page writes its waiting typing. It then
//! happens when the page says it has written. When something could not be
//! written, hiding goes ahead (the page stays loaded and tries again), but
//! quitting and restarting wait for the person, who sees what is not saved.
//! A page that says nothing at all is passed over once its grace time runs
//! out, or when the same thing is asked again after a moment: a broken page
//! never keeps the app open, and a double click on the close button does not
//! cut short one that is only busy.

use serde::Serialize;

/// What happens once the page has written.
///
/// Stronger ones win over weaker ones asked while a write is under way:
/// quitting during a hide quits, and restarting during a quit restarts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Then {
    /// The window goes to the tray; the app keeps running.
    Hide,
    /// The app ends.
    Quit,
    /// The app ends and starts again, on another vault or a new version.
    Restart,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum Phase {
    /// Nothing is under way.
    #[default]
    Open,
    /// The page was asked to write, and `then` follows. `round` tells this
    /// wait's grace time from an earlier one's; `heard`: the page is at it;
    /// `late`: it had a moment to say so and did not.
    Writing {
        then: Then,
        round: u32,
        heard: bool,
        late: bool,
    },
    /// Something could not be written: `then` follows if the person says so.
    Asking { then: Then },
    /// The app is ending: nothing is held any more.
    Ending,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Event {
    /// The person or the app asks for `Then`.
    Asked(Then),
    /// The page has the request and is writing.
    Heard,
    /// The page says its typing is written.
    Written,
    /// The page says something could not be written. Its words are kept on
    /// this computer.
    Unsaved,
    /// The person goes ahead with what is not written.
    Go,
    /// The person stays.
    Stay,
    /// The page had a moment to answer in wait `round`.
    Late(u32),
    /// The grace time of wait `round` is over.
    GraceOver(u32),
}

/// What to do about an event.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Act {
    Nothing,
    /// Ask the page to write before `then`, and start wait `round`'s grace
    /// time.
    AskPage {
        round: u32,
        then: Then,
    },
    /// The page is writing: start wait `round`'s longer grace time.
    GiveTime {
        round: u32,
    },
    /// Show the window and have the page ask the person about `Then`.
    AskPerson(Then),
    /// Do it now.
    Do(Then),
}

/// The answer to an event: what to do, and, for a request that came from
/// the system (the window's close button, Cmd+Q), whether to hold it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Step {
    pub hold: bool,
    pub act: Act,
}

impl Step {
    const fn held(act: Act) -> Step {
        Step { hold: true, act }
    }
    const fn passed() -> Step {
        Step {
            hold: false,
            act: Act::Nothing,
        }
    }
}

/// The state machine: where the flow is, and how many waits it has had.
#[derive(Debug, Default)]
pub struct Flow {
    phase: Phase,
    rounds: u32,
}

impl Flow {
    pub const fn new() -> Flow {
        Flow {
            phase: Phase::Open,
            rounds: 0,
        }
    }

    /// Takes an event and says what to do.
    pub fn on(&mut self, event: Event) -> Step {
        match (self.phase, event) {
            (Phase::Open, Event::Asked(then)) => {
                let round = self.wait(then, false);
                Step::held(Act::AskPage { round, then })
            }
            (
                Phase::Writing {
                    then,
                    round,
                    heard,
                    late,
                },
                Event::Asked(asked),
            ) => {
                if asked == then && late && !heard {
                    // Asked again: the page had its chance.
                    self.finish(then)
                } else {
                    self.phase = Phase::Writing {
                        then: then.max(asked),
                        round,
                        heard,
                        late,
                    };
                    Step::held(Act::Nothing)
                }
            }
            (
                Phase::Writing {
                    then, round, heard, ..
                },
                Event::Late(of),
            ) if of == round => {
                self.phase = Phase::Writing {
                    then,
                    round,
                    heard,
                    late: true,
                };
                Step::held(Act::Nothing)
            }
            (Phase::Writing { then, .. }, Event::Heard) => {
                let round = self.wait(then, true);
                Step::held(Act::GiveTime { round })
            }
            (Phase::Writing { then, .. }, Event::Written) => self.finish(then),
            // Hiding loses nothing: the page stays and tries again.
            (
                Phase::Writing {
                    then: Then::Hide, ..
                },
                Event::Unsaved,
            ) => self.finish(Then::Hide),
            (Phase::Writing { then, .. }, Event::Unsaved) => {
                self.phase = Phase::Asking { then };
                Step::held(Act::AskPerson(then))
            }
            (Phase::Writing { then, round, .. }, Event::GraceOver(over)) if over == round => {
                self.finish(then)
            }
            // The window can go while the question is open; it waits there.
            (Phase::Asking { .. }, Event::Asked(Then::Hide)) => Step::held(Act::Do(Then::Hide)),
            // Quitting asked for once more answers it.
            (Phase::Asking { then }, Event::Asked(asked)) => self.finish(then.max(asked)),
            (Phase::Asking { then }, Event::Written | Event::Go) => self.finish(then),
            (Phase::Asking { .. }, Event::Stay) => {
                self.phase = Phase::Open;
                Step::held(Act::Nothing)
            }
            // Ending lets every request through; a late answer, or the
            // grace time of a wait already over, changes nothing.
            (Phase::Ending, Event::Asked(_)) => Step::passed(),
            _ => Step::held(Act::Nothing),
        }
    }

    /// Starts a wait for the page, and answers its round.
    fn wait(&mut self, then: Then, heard: bool) -> u32 {
        self.rounds = self.rounds.wrapping_add(1);
        let round = self.rounds;
        self.phase = Phase::Writing {
            then,
            round,
            heard,
            late: false,
        };
        round
    }

    fn finish(&mut self, then: Then) -> Step {
        self.phase = match then {
            Then::Hide => Phase::Open,
            Then::Quit | Then::Restart => Phase::Ending,
        };
        Step::held(Act::Do(then))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Act::{AskPage, AskPerson, Do, GiveTime, Nothing};
    use Event::{Asked, Go, GraceOver, Heard, Late, Stay, Unsaved, Written};
    use Then::{Hide, Quit, Restart};

    /// Runs `events` from a fresh flow and gives each answer.
    fn run(events: &[Event]) -> Vec<Step> {
        let mut flow = Flow::new();
        events.iter().map(|event| flow.on(*event)).collect()
    }

    fn held(act: Act) -> Step {
        Step::held(act)
    }

    fn asks(then: Then, round: u32) -> Act {
        AskPage { round, then }
    }

    #[test]
    fn a_request_waits_for_the_page_then_happens() {
        for then in [Hide, Quit, Restart] {
            assert_eq!(
                run(&[Asked(then), Written]),
                [held(AskPage { round: 1, then }), held(Do(then))],
                "{then:?}"
            );
        }
    }

    #[test]
    fn a_page_that_never_answers_is_passed_over_after_the_grace_time() {
        assert_eq!(
            run(&[Asked(Quit), GraceOver(1), Written]),
            [
                held(asks(Quit, 1)),
                held(Do(Quit)),
                // The late answer does nothing.
                held(Nothing),
            ]
        );
    }

    /// Slow saving is not a broken page: only a page that says nothing is passed over soon.
    #[test]
    fn a_page_that_is_writing_gets_more_time_and_is_not_cut_short() {
        assert_eq!(
            run(&[
                Asked(Quit),
                Heard,
                GraceOver(1),
                Asked(Quit),
                Written,
                GraceOver(2),
            ]),
            [
                held(asks(Quit, 1)),
                held(GiveTime { round: 2 }),
                held(Nothing),
                held(Nothing),
                held(Do(Quit)),
                held(Nothing),
            ]
        );
        assert_eq!(
            run(&[Asked(Quit), Heard, GraceOver(2)]),
            [
                held(asks(Quit, 1)),
                held(GiveTime { round: 2 }),
                held(Do(Quit)),
            ]
        );
    }

    #[test]
    fn what_could_not_be_saved_stops_quitting_until_the_person_answers() {
        for then in [Quit, Restart] {
            for (answer, follows) in [
                (Go, Do(then)),
                // Trying again saved it.
                (Written, Do(then)),
                (Stay, Nothing),
                // Trying again did not.
                (Unsaved, Nothing),
            ] {
                let steps = run(&[Asked(then), Heard, Unsaved, GraceOver(2), answer]);
                assert_eq!(steps[2..4], [held(AskPerson(then)), held(Nothing)]);
                assert_eq!(steps[4], held(follows), "{then:?} {answer:?}");
            }
        }
    }

    #[test]
    fn after_staying_the_app_can_be_quit_again() {
        assert_eq!(
            run(&[Asked(Quit), Unsaved, Stay, Asked(Quit), Written])[3..],
            [held(asks(Quit, 2)), held(Do(Quit))]
        );
    }

    #[test]
    fn hiding_goes_ahead_with_something_not_saved() {
        assert_eq!(run(&[Asked(Hide), Heard, Unsaved])[2], held(Do(Hide)));
    }

    #[test]
    fn with_the_question_open_the_window_can_be_hidden_and_quitting_again_quits() {
        assert_eq!(
            run(&[Asked(Quit), Unsaved, Asked(Hide), Asked(Quit), Asked(Quit)])[1..],
            [
                held(AskPerson(Quit)),
                held(Do(Hide)),
                held(Do(Quit)),
                Step::passed(),
            ]
        );
        // A restart (another vault, a new version) asked for meanwhile restarts.
        assert_eq!(
            run(&[Asked(Quit), Unsaved, Asked(Restart)])[2],
            held(Do(Restart))
        );
    }

    #[test]
    fn asking_the_same_again_after_a_moment_does_it_at_once() {
        assert_eq!(
            run(&[Asked(Quit), Late(1), Asked(Quit)]),
            [held(asks(Quit, 1)), held(Nothing), held(Do(Quit))]
        );
    }

    /// The page may be busy for the time between two clicks: what was typed last is still in it.
    #[test]
    fn a_double_click_on_the_close_button_still_waits_for_the_page() {
        assert_eq!(
            run(&[Asked(Quit), Asked(Quit), Heard, Asked(Quit), Written])[1..],
            [
                held(Nothing),
                held(GiveTime { round: 2 }),
                held(Nothing),
                held(Do(Quit)),
            ]
        );
        // The moment of an earlier wait says nothing about this one.
        assert_eq!(
            run(&[Asked(Hide), Written, Asked(Quit), Late(1), Asked(Quit)])[4],
            held(Nothing)
        );
    }

    #[test]
    fn a_stronger_request_takes_over_the_wait_and_a_weaker_one_joins_it() {
        assert_eq!(
            run(&[Asked(Hide), Asked(Quit), Written]),
            [held(asks(Hide, 1)), held(Nothing), held(Do(Quit))]
        );
        assert_eq!(
            run(&[Asked(Restart), Asked(Quit), Asked(Hide), GraceOver(1)]),
            [
                held(asks(Restart, 1)),
                held(Nothing),
                held(Nothing),
                held(Do(Restart)),
            ]
        );
    }

    #[test]
    fn once_ending_every_request_goes_through() {
        assert_eq!(
            run(&[Asked(Restart), Written, Asked(Quit), Asked(Quit)]),
            [
                held(asks(Restart, 1)),
                held(Do(Restart)),
                Step::passed(),
                Step::passed(),
            ]
        );
    }

    #[test]
    fn after_hiding_the_window_can_be_hidden_again_and_old_timers_do_nothing() {
        assert_eq!(
            run(&[
                Asked(Hide),
                Written,
                Asked(Hide),
                // The first wait's grace time ends during the second wait.
                GraceOver(1),
                GraceOver(2),
            ]),
            [
                held(asks(Hide, 1)),
                held(Do(Hide)),
                held(asks(Hide, 2)),
                held(Nothing),
                held(Do(Hide)),
            ]
        );
    }

    #[test]
    fn answers_with_nothing_under_way_do_nothing() {
        assert_eq!(
            run(&[Written, GraceOver(1), GraceOver(0)]),
            [held(Nothing), held(Nothing), held(Nothing)]
        );
    }
}
