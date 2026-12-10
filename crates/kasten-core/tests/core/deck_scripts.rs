//! Scripts and notes saved beside a deck: plain files in `<deck>.scripts/`, written whole against the hash they were
//! read with, by a person or by an agent through the same refusals, one commit each, and never deleted.

use std::fs;

use kasten_core::Outcome;
use kasten_core::agent::AgentOp;
use kasten_core::history::Actor;
use kasten_core::smart::hash_bytes;

use crate::common::NOW;
use crate::deck_support::open;

fn save(deck: &str, file: &str, content: &str, base: &str) -> AgentOp {
    AgentOp::DeckScript {
        deck: deck.into(),
        file: file.into(),
        content: content.into(),
        base: base.into(),
        reason: None,
    }
}

fn result(outcome: Outcome) -> serde_json::Value {
    match outcome {
        Outcome::Done { result } => result,
        other => panic!("expected a done write, got {other:?}"),
    }
}

#[test]
fn an_agent_saves_a_script_and_the_notes_beside_the_deck_and_one_undo_takes_each_back() {
    let (t, k, s, deck, _) = open();
    let folder = deck.trim_end_matches(".deck").to_owned() + ".scripts";
    assert!(k.deck_scripts(&deck).unwrap().is_empty());

    let made = result(
        k.agent_run(
            &s,
            &save(&deck, "results.js", "return deck.done();\n", ""),
            NOW,
        )
        .unwrap(),
    );
    assert_eq!(made["status"], "created");
    assert_eq!(
        fs::read_to_string(t.vault.root().join(&folder).join("results.js")).unwrap(),
        "return deck.done();\n"
    );
    let notes = result(
        k.agent_run(
            &s,
            &save(&deck, "design.txt", "Blue, one idea a slide.\n", ""),
            NOW,
        )
        .unwrap(),
    );
    assert_eq!(notes["status"], "created");

    let listed = k.deck_scripts(&deck).unwrap();
    let names: Vec<&str> = listed.iter().map(|f| f.name.as_str()).collect();
    assert_eq!(names, ["design.txt", "results.js"]);
    assert_eq!(listed[1].hash, hash_bytes(b"return deck.done();\n"));

    // The same file against the hash it was read with is saved; against an old one it is refused.
    let saved = result(
        k.agent_run(
            &s,
            &save(
                &deck,
                "results.js",
                "return deck.done(); // v2\n",
                &listed[1].hash,
            ),
            NOW,
        )
        .unwrap(),
    );
    assert_eq!(saved["status"], "saved");
    let stale = k
        .agent_run(
            &s,
            &save(&deck, "results.js", "return 3;\n", &listed[1].hash),
            NOW,
        )
        .unwrap_err()
        .to_string();
    assert!(stale.contains("changed since it was read"), "{stale}");

    // Each write is a commit of the agent's session; the session undoes whole and the tree is as it was.
    let commit = &k.log(None, 1).unwrap()[0];
    assert_eq!(commit.session.as_deref(), Some(s.id.as_str()));
    let undone = k.undo_session(&s.id, NOW).unwrap();
    assert_eq!(undone.conflict, None);
    assert!(k.deck_scripts(&deck).unwrap().is_empty());
}

#[test]
fn only_a_script_or_a_note_of_a_deck_that_is_there_can_be_saved() {
    let (t, k, s, deck, _) = open();
    for file in ["../x.js", "notes.md", "a/b.js", "x.html", ".js"] {
        let refused = k
            .agent_run(&s, &save(&deck, file, "x", ""), NOW)
            .unwrap_err()
            .to_string();
        assert!(
            refused.contains("not a file of a deck's scripts folder"),
            "{file}: {refused}"
        );
    }
    let nobody = k
        .agent_run(&s, &save("library/nothing.deck", "a.js", "x", ""), NOW)
        .unwrap_err()
        .to_string();
    assert!(!nobody.is_empty());
    let big = "x".repeat(kasten_core::deck::MAX_SCRIPT_BYTES + 1);
    assert!(
        k.agent_run(&s, &save(&deck, "a.js", &big, ""), NOW)
            .is_err()
    );
    // Nothing was written by any of them.
    assert!(
        !t.vault
            .root()
            .join(deck.trim_end_matches(".deck").to_owned() + ".scripts")
            .exists()
    );
}

#[test]
fn a_person_saves_in_the_editor_and_an_agent_cannot_use_that_door() {
    let (_t, k, s, deck, _) = open();
    let written = k
        .deck_script_write(
            &Actor::Human,
            &deck,
            "mine.js",
            "return deck.done();\n",
            Some(""),
            NOW,
        )
        .unwrap();
    assert!(written.created && written.changed);
    // Saving the same text again changes nothing and makes no commit.
    let same = k
        .deck_script_write(
            &Actor::Human,
            &deck,
            "mine.js",
            "return deck.done();\n",
            None,
            NOW,
        )
        .unwrap();
    assert!(!same.changed);
    let agent = s.actor();
    assert!(
        k.deck_script_write(&agent, &deck, "x.js", "x", Some(""), NOW)
            .is_err()
    );
}
