//! The limits on what an agent does in ten minutes are the agent's, not one
//! session's: connecting again, another process and several sessions at once
//! all go on with the same counts. The agents from outside share a ceiling of
//! twice the limit, so a new name each time is no way round it either. The
//! app's own chat counts by itself, and so does what a person allowed.

use crate::common::{NOW, TempVault, dev_vault};
use crate::deck_support::{SIX, deck, edit};

use kasten_core::agent::{AgentOp, Session};
use kasten_core::assets::NewAsset;
use kasten_core::board::BoardChange;
use kasten_core::config_keys::{AgentMode, AgentsConfig};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Outcome};
use serde_json::Value;

/// A vault with history whose agents may change three notes in ten minutes,
/// send two to the trash and add two pictures.
fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let mut config = k.config();
    config.guardrails.max_notes_per_session_10min = 3;
    config.guardrails.max_trash_per_session = 2;
    config.guardrails.max_assets_per_session_10min = 2;
    k.set_config(config).unwrap();
    (t, k)
}

/// The vault as another program opens it: a `kasten-mcp` of its own.
fn another_process(t: &TempVault) -> Kasten {
    Kasten::open(t.vault.root()).unwrap()
}

/// A new connection of the agent that calls itself `name`.
fn connect(name: &str) -> Session {
    Session::named(name, NOW)
}

fn minutes(n: u64) -> Instant {
    Instant {
        millis: NOW.millis + n * 60_000,
    }
}

fn card(words: &str) -> AgentOp {
    AgentOp::Capture {
        markdown: words.to_owned(),
        tags: vec![],
    }
}

fn trash(path: &str) -> AgentOp {
    AgentOp::Trash {
        path: path.to_owned(),
        reason: None,
    }
}

#[track_caller]
fn done(k: &Kasten, s: &Session, op: &AgentOp, now: Instant) -> Value {
    match k.agent_run(s, op, now).unwrap() {
        Outcome::Done { result } => result,
        other => panic!("expected it to be done, got {other:?}"),
    }
}

/// Why `op` waits for review.
#[track_caller]
fn held(k: &Kasten, s: &Session, op: &AgentOp, now: Instant) -> String {
    match k.agent_run(s, op, now).unwrap() {
        Outcome::PendingReview { reason, .. } => reason,
        other => panic!("expected it to wait for review, got {other:?}"),
    }
}

fn set_mode(k: &Kasten, mode: AgentMode) {
    let mut config = k.config();
    config.agents = Some(AgentsConfig {
        mode: Some(mode),
        ..AgentsConfig::default()
    });
    k.set_config(config).unwrap();
}

#[test]
fn a_new_session_goes_on_with_the_notes_its_agent_changed() {
    let (t, k) = open();
    for n in 0..3 {
        done(
            &k,
            &connect("claude-code"),
            &card(&format!("Card {n}")),
            NOW,
        );
    }
    // Connected again, through a program that was not running before.
    let k = another_process(&t);
    let why = held(&k, &connect("Claude Code"), &card("Card 4"), minutes(1));
    assert!(
        why.contains("last 10 minutes") && why.contains("the limit is 3"),
        "{why}"
    );
    // A note it changed a moment ago still takes edits, from any of its sessions.
    let more = AgentOp::Append {
        path: "inbox/card-0.md".into(),
        markdown: "more".into(),
        heading: None,
    };
    done(&k, &connect("claude-code"), &more, minutes(1));
    // Ten minutes after the last new one there is room again.
    done(&k, &connect("claude-code"), &card("Card 4"), minutes(12));
}

#[test]
fn trash_slides_cards_and_pictures_go_on_counting_in_a_new_session() {
    let (t, k) = open();
    // Room for every note this touches: the other limits are the ones met here.
    let mut config = k.config();
    config.guardrails.max_notes_per_session_10min = 25;
    k.set_config(config).unwrap();
    let cards: Vec<String> = (0..12).map(|n| format!("Idea {n}")).collect();
    for n in 0..3 {
        k.capture(&Actor::Human, &format!("Old {n}"), &[], NOW)
            .unwrap();
    }
    let slides = deck("Six", &SIX);
    let talk = k
        .create_deck(&Actor::Human, "Six", None, &slides, NOW)
        .unwrap();
    let board = k.create_board(&Actor::Human, "Crowded", None, NOW).unwrap();
    let stickies: Vec<BoardChange> = cards
        .iter()
        .map(|text| BoardChange::Sticky {
            text: text.clone(),
            x: 0,
            y: 0,
        })
        .collect();
    k.board_apply(&Actor::Human, &board, &stickies, NOW)
        .unwrap();
    k.commit_edits().unwrap();
    let take_off = |words: &[String]| AgentOp::BoardChanges {
        board: board.clone(),
        changes: vec![BoardChange::Remove {
            ids: words.to_vec(),
        }],
        summary: String::new(),
    };

    done(&k, &connect("codex"), &trash("inbox/old-0.md"), NOW);
    done(&k, &connect("codex"), &trash("inbox/old-1.md"), NOW);
    let three = deck("Six", &SIX[3..]);
    done(&k, &connect("codex"), &edit(&talk, &slides, &three), NOW);
    done(&k, &connect("codex"), &take_off(&cards[..6]), NOW);
    let picture = |k: &Kasten, seed: u8| {
        k.add_asset(
            &connect("codex").actor(),
            &format!("p{seed}.png"),
            &[seed; 40],
            &NewAsset::default(),
            NOW,
        )
    };
    picture(&k, 1).unwrap();
    picture(&k, 2).unwrap();

    let k = another_process(&t);
    let why = held(&k, &connect("codex"), &trash("inbox/old-2.md"), minutes(1));
    assert!(why.contains("trash") && why.contains("limit is 2"), "{why}");
    let why = held(
        &k,
        &connect("codex"),
        &edit(&talk, &three, &deck("Six", &SIX[4..])),
        minutes(1),
    );
    assert!(why.contains("3 slides") && why.contains("make 4"), "{why}");
    let why = held(&k, &connect("codex"), &take_off(&cards[6..]), minutes(1));
    assert!(why.contains("6 cards") && why.contains("make 12"), "{why}");
    let why = picture(&k, 3).unwrap_err().to_string();
    assert!(why.contains("3 pictures") && why.contains("is 2"), "{why}");
    // What went to the trash is remembered for an hour.
    held(&k, &connect("codex"), &trash("inbox/old-2.md"), minutes(59));
    done(&k, &connect("codex"), &trash("inbox/old-2.md"), minutes(62));
}

#[test]
fn a_new_name_each_time_ends_at_the_ceiling_all_agents_share() {
    let (_t, k) = open();
    for name in ["one", "two"] {
        for n in 0..3 {
            done(&k, &connect(name), &card(&format!("{name} {n}")), NOW);
        }
    }
    // Two agents a person runs each had their whole allowance; a third name finds twice the limit used.
    let why = held(&k, &connect("three"), &card("Three"), NOW);
    assert!(
        why.contains("6 notes") && why.contains("the limit is 6"),
        "{why}"
    );
    done(&k, &connect("three"), &card("Three"), minutes(11));
}

#[test]
fn the_app_s_own_chat_counts_by_itself_and_its_name_cannot_be_taken() {
    let (_t, k) = open();
    let full = |s: &Session| {
        for n in 0..3 {
            done(&k, s, &card(&format!("{} {n}", s.id)), NOW);
        }
        held(&k, s, &card("One more"), NOW)
    };
    full(&connect("claude-code"));
    full(&connect("codex"));
    // Two chats a person opened, though the outside agents have used all of their room.
    full(&Session::start("kasten-chat", NOW));
    let why = full(&Session::start("kasten-chat", NOW));
    assert!(why.starts_with("This session"), "{why}");
    // A client that calls itself the app's chat is one from outside all the same.
    for name in ["kasten-chat", "Kasten-Chat", "smart:library/x.md"] {
        held(&k, &connect(name), &card(name), NOW);
    }
}

#[test]
fn what_a_person_allowed_is_not_held_against_the_agent_s_other_sessions() {
    let (_t, k) = open();
    // A trusted session changes more than the limit.
    let trusted = connect("claude-code");
    k.trust_session(&trusted.id, NOW.millis + 3_600_000)
        .unwrap();
    for n in 0..5 {
        done(&k, &trusted, &card(&format!("Trusted {n}")), NOW);
    }
    // So does one while the person lets agents work on their own.
    set_mode(&k, AgentMode::Autonomous);
    let alone = connect("claude-code");
    for n in 0..5 {
        done(&k, &alone, &card(&format!("Alone {n}")), NOW);
    }
    // And changes the person looked at and accepted.
    set_mode(&k, AgentMode::Review);
    let asked = connect("claude-code");
    for n in 0..4 {
        match k
            .agent_run(&asked, &card(&format!("Asked {n}")), NOW)
            .unwrap()
        {
            Outcome::PendingReview { proposal, .. } => {
                k.accept_proposal(&proposal, "The owner", NOW).unwrap();
            }
            other => panic!("{other:?}"),
        }
    }
    set_mode(&k, AgentMode::Balanced);
    let next = connect("claude-code");
    for n in 0..3 {
        done(&k, &next, &card(&format!("Next {n}")), NOW);
    }
    held(&k, &next, &card("Next 4"), NOW);
}

#[test]
fn a_batch_that_was_put_back_leaves_nothing_counted() {
    let (_t, k) = open();
    let batch = AgentOp::Batch {
        ops: vec![card("One"), card("Two"), card("Three")],
        reason: None,
    };
    k.fail_batch_after(2);
    k.agent_run(&connect("codex"), &batch, NOW).unwrap_err();
    done(&k, &connect("codex"), &batch, NOW);
    held(&k, &connect("codex"), &card("Four"), NOW);
}

#[test]
fn several_sessions_at_once_do_not_get_past_the_limit_together() {
    let (t, _k) = open();
    let programs: Vec<Kasten> = (0..6).map(|_| another_process(&t)).collect();
    let start = std::sync::Barrier::new(programs.len());
    let ran: Vec<bool> = std::thread::scope(|scope| {
        let runs: Vec<_> = programs
            .iter()
            .enumerate()
            .map(|(n, k)| {
                let start = &start;
                scope.spawn(move || {
                    start.wait();
                    matches!(
                        k.agent_run(&connect("codex"), &card(&format!("At once {n}")), NOW)
                            .unwrap(),
                        Outcome::Done { .. }
                    )
                })
            })
            .collect();
        runs.into_iter().map(|run| run.join().unwrap()).collect()
    });
    assert_eq!(ran.iter().filter(|done| **done).count(), 3, "{ran:?}");
}

#[test]
fn what_waits_for_review_is_counted_for_the_agent_not_the_connection() {
    let (_t, k) = open();
    set_mode(&k, AgentMode::Review);
    for n in 0..100 {
        held(&k, &connect("codex"), &card(&format!("Ask {n}")), NOW);
    }
    let why = k
        .agent_run(&connect("codex"), &card("Once more"), NOW)
        .unwrap_err()
        .to_string();
    assert!(why.contains("100 proposals waiting"), "{why}");
    // Another agent, and the app's own chat, can still ask.
    held(&k, &connect("claude-code"), &card("Mine"), NOW);
    held(&k, &Session::start("kasten-chat", NOW), &card("Chat"), NOW);
}
