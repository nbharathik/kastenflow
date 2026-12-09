//! The limit on slides taken out of decks and a saved script's re-run: a run replaces the slides the script made before
//! with new ones, which is not a removal; slides taken out and not replaced by their script still are.

use crate::common::{NOW, dev_vault};
use crate::deck_support::{Slide, deck, edit, pending};

use kasten_core::agent::Session;
use kasten_core::history::Actor;
use kasten_core::{Kasten, Outcome};
use serde_json::{Value, json};

const OTHERS: [Slide<'static>; 4] = [
    ("w", "Own"),
    ("x", "Own two"),
    ("y", "Own three"),
    ("z", "Own four"),
];

/// `text` with the slides `ids` carrying the mark of the script `name`, as a run leaves them.
fn marked_as(text: &str, ids: &[&str], name: &str) -> String {
    let mut value: Value = serde_json::from_str(text).unwrap();
    for slide in value["slides"].as_array_mut().unwrap() {
        let id = slide["id"]
            .as_str()
            .unwrap()
            .trim_start_matches("s-")
            .to_owned();
        if ids.contains(&id.as_str()) {
            slide["x-script"] = json!({ "name": name, "at": 1, "sig": format!("sig-{id}") });
        }
    }
    let mut out = serde_json::to_string_pretty(&value).unwrap();
    out.push('\n');
    out
}

/// A deck of the slides `ids` (made by the script `name`) and four slides of a person's own.
fn made_by(name: &str, ids: &[&'static str]) -> String {
    let mut slides: Vec<Slide> = ids.iter().map(|id| (*id, "Made")).collect();
    slides.extend(OTHERS);
    marked_as(&deck("Scripted", &slides), ids, name)
}

fn open(ids: &[&'static str]) -> (crate::common::TempVault, Kasten, Session, String, String) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let s = Session::start("claude-code", NOW);
    let text = made_by("intro", ids);
    let path = k
        .create_deck(&Actor::Human, "Scripted", None, &text, NOW)
        .unwrap();
    (t, k, s, path, text)
}

fn is_done(outcome: &Outcome) -> bool {
    matches!(outcome, Outcome::Done { .. })
}

#[test]
fn a_rerun_that_replaces_the_scripts_own_slides_is_not_a_removal_however_often_it_runs() {
    let first = ["a", "b", "c", "d", "e"];
    let (_t, k, s, path, text) = open(&first);
    let mut from = text;
    for ids in [
        ["f", "g", "h", "i", "j"],
        ["k", "l", "m", "n", "o"],
        ["p", "q", "r", "s", "t"],
    ] {
        let to = made_by("intro", &ids);
        let outcome = k.agent_run(&s, &edit(&path, &from, &to), NOW).unwrap();
        assert!(is_done(&outcome), "{ids:?}: {outcome:?}");
        assert_eq!(k.deck(&path).unwrap().text, to);
        from = to;
    }
}

#[test]
fn slides_taken_out_without_a_run_of_their_script_still_count() {
    let (_t, k, s, path, text) = open(&["a", "b", "c", "d", "e"]);
    // Nothing replaces them.
    let gone = deck("Scripted", &OTHERS);
    let outcome = k.agent_run(&s, &edit(&path, &text, &gone), NOW).unwrap();
    assert!(
        pending(&outcome).1.contains("5 slides"),
        "{:?}",
        pending(&outcome)
    );

    // Another script's slides in their place do not stand for them either.
    let other = made_by("outro", &["f", "g", "h", "i", "j"]);
    let outcome = k.agent_run(&s, &edit(&path, &text, &other), NOW).unwrap();
    assert!(
        pending(&outcome).1.contains("5 slides"),
        "{:?}",
        pending(&outcome)
    );

    // A run that makes fewer slides than it replaces: the ones with no new slide in their place count.
    let fewer = made_by("intro", &["f", "g"]);
    let outcome = k.agent_run(&s, &edit(&path, &text, &fewer), NOW).unwrap();
    assert!(is_done(&outcome), "three are within the limit: {outcome:?}");
    assert_eq!(k.deck(&path).unwrap().text, fewer);
}

#[test]
fn a_rerun_does_not_use_up_the_limit_for_real_removals() {
    let (_t, k, s, path, text) = open(&["a", "b", "c", "d", "e"]);
    let rerun = made_by("intro", &["f", "g", "h", "i", "j"]);
    assert!(is_done(
        &k.agent_run(&s, &edit(&path, &text, &rerun), NOW).unwrap()
    ));
    // Three own slides out are still within the limit afterwards.
    let mut slides: Vec<Slide> = ["f", "g", "h", "i", "j"]
        .iter()
        .map(|id| (*id, "Made"))
        .collect();
    slides.push(OTHERS[3]);
    let fewer = marked_as(
        &deck("Scripted", &slides),
        &["f", "g", "h", "i", "j"],
        "intro",
    );
    let outcome = k.agent_run(&s, &edit(&path, &rerun, &fewer), NOW).unwrap();
    assert!(is_done(&outcome), "{outcome:?}");
}
