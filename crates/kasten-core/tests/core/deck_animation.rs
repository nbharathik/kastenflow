//! An animation an agent puts on a slide: its file and the change to the deck
//! are one commit and one undo, and a change that is refused leaves neither.

use std::cell::RefCell;

use crate::common::NOW;
use crate::deck_pictures::{kept, limits};
use crate::deck_support::{SIX, deck, open, with_slide};

use kasten_core::Outcome;
use kasten_core::agent::{AgentOp, Session};
use kasten_core::animation::{self, NewAnimation};
use kasten_core::config_keys::{AgentMode, AgentsConfig};
use serde_json::json;

const NAME: &str = "falling-ball.animation.svg";

fn file() -> String {
    animation::write(&NewAnimation {
        settings: json!({ "title": "Falling ball" })
            .as_object()
            .unwrap()
            .clone(),
        code: "play(create(circle({ r: 60 })));".to_owned(),
        still: None,
    })
    .unwrap()
}

/// The deck with a slide that names the file at `at`.
fn edit(path: &str, base: &str, at: &str) -> AgentOp {
    AgentOp::EditDeck {
        path: path.to_owned(),
        tool: "place_animation".to_owned(),
        summary: "place animation".to_owned(),
        base: base.to_owned(),
        text: with_slide(base, "g", at),
        sent: 10,
        marked: None,
    }
}

#[test]
fn the_file_and_the_change_to_the_deck_are_one_commit_and_one_undo() {
    let (t, k, s, path, text) = open();
    let before = kept(t.vault.root());
    let head = k.log(None, 1).unwrap()[0].id.clone();
    let done = k
        .agent_edit_deck_with(
            &s,
            (NAME, file().as_bytes()),
            |at| edit(&path, &text, at),
            NOW,
        )
        .unwrap();
    let Outcome::Done { result } = done else {
        panic!("{done:?}")
    };
    let at = result["picture"].as_str().unwrap();
    assert_eq!(at, "assets/falling-ball.animation.svg");
    assert_eq!(k.animation(at).unwrap().text, file());
    assert!(k.deck(&path).unwrap().text.contains(at));

    let log = k.log(None, 3).unwrap();
    assert_eq!(log[1].id, head, "one commit on top of what was there");
    assert_eq!(log[0].op.as_deref(), Some("place_animation"));

    let undone = k.undo_session(&s.id, NOW).unwrap();
    assert_eq!((undone.reverted.len(), undone.conflict), (1, None));
    assert_eq!(k.deck(&path).unwrap().text, text);
    assert_eq!(kept(t.vault.root()), before);
}

#[test]
fn a_refused_change_leaves_the_deck_and_the_assets_as_they_were() {
    let (t, k, s, path, text) = open();
    let before = kept(t.vault.root());
    let bytes = file();
    let run = |s: &Session, op: &dyn Fn(&str) -> AgentOp| {
        k.agent_edit_deck_with(s, (NAME, bytes.as_bytes()), op, NOW)
    };
    let same = || {
        assert_eq!(k.deck(&path).unwrap().text, text);
        assert_eq!(kept(t.vault.root()), before);
    };
    // Not a deck.
    assert!(
        run(&s, &|_| AgentOp::EditDeck {
            path: path.clone(),
            tool: "place_animation".to_owned(),
            summary: String::new(),
            base: text.clone(),
            text: "not a deck".to_owned(),
            sent: 0,
            marked: None,
        })
        .is_err()
    );
    same();
    // Made from a deck that is another one now, on the same lines.
    let stale = deck("Another title", &SIX);
    let clash = text.replace("Tool use", "A third title");
    assert!(
        run(&s, &|_| AgentOp::EditDeck {
            path: path.clone(),
            tool: "place_animation".to_owned(),
            summary: String::new(),
            base: stale.clone(),
            text: clash.clone(),
            sent: 0,
            marked: None,
        })
        .is_err()
    );
    same();
    // No room for another picture.
    limits(&k, 1 << 20, 0, 50 << 20);
    assert!(run(&s, &|at| edit(&path, &text, at)).is_err());
    same();
}

#[test]
fn in_review_mode_the_deck_waits_and_the_proposal_names_the_file_that_was_kept() {
    let (_t, k, s, path, text) = open();
    let mut config = k.config();
    config.agents = Some(AgentsConfig {
        mode: Some(AgentMode::Review),
        ..AgentsConfig::default()
    });
    k.set_config(config).unwrap();
    let asked = RefCell::new(Vec::new());
    let done = k
        .agent_edit_deck_with(
            &s,
            (NAME, file().as_bytes()),
            |at| {
                asked.borrow_mut().push(at.to_owned());
                edit(&path, &text, at)
            },
            NOW,
        )
        .unwrap();
    let Outcome::PendingReview { proposal, .. } = done else {
        panic!("{done:?}")
    };
    assert_eq!(k.deck(&path).unwrap().text, text);
    let at = asked.borrow().last().unwrap().clone();
    assert!(k.animation(&at).is_ok());
    k.accept_proposal(&proposal, "person", NOW).unwrap();
    assert!(k.deck(&path).unwrap().text.contains(&at));
}
