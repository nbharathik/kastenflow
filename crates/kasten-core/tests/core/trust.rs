//! Trust in a session: a person can see until when it lasts and end it, and
//! every program with the vault open goes by it from its next change.

use crate::common::{TempVault, dev_vault};

use kasten_core::agent::{AgentOp, Session, load_trust};
use kasten_core::{Instant, Kasten, Outcome};

const HOUR: u64 = 3_600_000;

/// A vault with history whose agents may change one note in ten minutes.
fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let mut config = k.config();
    config.guardrails.max_notes_per_session_10min = 1;
    k.set_config(config).unwrap();
    (t, k)
}

/// Whether the session's new card is made at once, rather than kept for review.
fn makes(k: &Kasten, s: &Session, words: &str) -> bool {
    let card = AgentOp::Capture {
        markdown: words.to_owned(),
        tags: vec![],
    };
    matches!(
        k.agent_run(s, &card, Instant::now()).unwrap(),
        Outcome::Done { .. }
    )
}

fn until_of(k: &Kasten, s: &Session, now: Instant) -> Option<u64> {
    let all = k.sessions_with_trust(10, now).unwrap();
    all.iter().find(|i| i.id == s.id).unwrap().trusted_until
}

#[test]
fn a_running_server_goes_by_a_stop_from_its_very_next_change() {
    let (t, app) = open();
    let server = Kasten::open(t.vault.root()).unwrap();
    let s = Session::start("claude-code", Instant::now());
    app.trust_session(&s.id, Instant::now().millis + HOUR)
        .unwrap();
    for n in 0..4 {
        assert!(makes(&server, &s, &format!("Trusted {n}")));
    }
    assert!(app.stop_trusting(&s.id).unwrap());
    assert!(!makes(&server, &s, "After the stop"));
    assert!(!server.trusted(&s.id, Instant::now()));
    // Once more is no mistake, and nothing is there to stop.
    assert!(!server.stop_trusting(&s.id).unwrap());
}

#[test]
fn the_list_says_until_when_and_no_longer_once_it_ran_out() {
    let (_t, k) = open();
    let now = Instant::now();
    let (one, two) = (Session::start("one", now), Session::start("two", now));
    assert!(makes(&k, &one, "One") && makes(&k, &two, "Two"));
    let until = now.millis + HOUR;
    k.trust_session(&one.id, until).unwrap();
    k.trust_session(&two.id, until + 1).unwrap();
    assert_eq!(until_of(&k, &one, now), Some(until));
    assert_eq!(k.trusted_sessions(now).len(), 2);

    // The minute it ends, only the other is still trusted.
    let ended = Instant { millis: until };
    assert_eq!(until_of(&k, &one, ended), None);
    assert!(!k.trusted(&one.id, ended));
    assert_eq!(until_of(&k, &two, ended), Some(until + 1));

    // Stopping one leaves the other as it was.
    assert!(k.stop_trusting(&one.id).unwrap());
    assert_eq!(until_of(&k, &one, now), None);
    assert_eq!(until_of(&k, &two, now), Some(until + 1));
}

#[test]
fn a_trusted_session_is_listed_however_old_it_is() {
    let (_t, k) = open();
    let now = Instant::now();
    let old = Session::start("old", now);
    assert!(makes(&k, &old, "Old"));
    k.trust_session(&old.id, now.millis + HOUR).unwrap();
    let later = Session::start("new", now);
    assert!(makes(&k, &later, "New"));
    let listed = |limit| k.sessions_with_trust(limit, now).unwrap();
    assert!(listed(0).iter().map(|i| &i.id).eq([&old.id]));
    assert_eq!(listed(10).len(), 2);
}

#[test]
fn what_agents_are_told_of_sessions_does_not_say_which_are_trusted() {
    let (_t, k) = open();
    let s = Session::start("claude-code", Instant::now());
    assert!(makes(&k, &s, "One"));
    k.trust_session(&s.id, Instant::now().millis + HOUR)
        .unwrap();
    let told = serde_json::to_string(&k.for_ai(|_| k.sessions(10)).unwrap()).unwrap();
    assert!(told.contains(&s.id) && !told.contains("trust"), "{told}");
    let shown = serde_json::to_string(&k.sessions_with_trust(10, Instant::now()).unwrap()).unwrap();
    assert!(shown.contains("\"trustedUntil\":"), "{shown}");
}

#[test]
fn stops_and_starts_in_two_programs_at_once_lose_nothing() {
    let (t, k) = open();
    let until = Instant::now().millis + HOUR;
    for n in 0..20 {
        k.trust_session(&format!("stop-{n}"), until).unwrap();
    }
    k.trust_session("kept", until).unwrap();
    std::thread::scope(|scope| {
        for start in [false, true] {
            let root = t.vault.root();
            scope.spawn(move || {
                let own = Kasten::open(root).unwrap();
                for n in 0..20 {
                    if start {
                        own.trust_session(&format!("start-{n}"), until).unwrap();
                    } else {
                        assert!(own.stop_trusting(&format!("stop-{n}")).unwrap());
                    }
                }
            });
        }
    });
    let left = load_trust(t.vault.root());
    assert_eq!(left.len(), 21, "{left:?}");
    assert!(left.keys().all(|id| !id.starts_with("stop-")), "{left:?}");
}
