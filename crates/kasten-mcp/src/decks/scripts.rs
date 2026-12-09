//! A person's run of a deck's saved script from the editor. The editor runs the script in its own window (the sandbox
//! of code pictures) and hands the slide steps it returned to the app, which applies them here to the deck's file, as
//! the person: the same reader and the same replacing as an agent's run (`deck_script`), written through the vault's
//! deck op as one commit labelled `Script: <name>`.

use kasten_core::deck::DeckSaved;
use kasten_core::history::Actor;
use kasten_core::{Error, Instant, Kasten};
use serde_json::{Value, json};

/// Applies `steps` (what the script returned, `{ "slides": [...] }`) to the deck at `deck`: the slides the script `script`
/// made before and nobody changed since are replaced, and nothing else is touched. Answers what was done:
/// `{ made, replaced, keptByHand, slides, changed, text }` (`text`: the deck's file as it is now).
pub fn apply_as_person(
    kasten: &Kasten,
    deck: &str,
    script: &str,
    steps: &Value,
    at: u64,
    now: Instant,
) -> Result<Value, Error> {
    // The name goes into a commit message: only one the scripts folder allows is used.
    if !slides_core::agent::is_script_name(script) {
        return Err(Error::Invalid(format!(
            "`{script}` cannot name a script: use letters, digits, spaces, - and _"
        )));
    }
    let mut done = Value::Null;
    let saved = kasten.update_deck(
        &Actor::Human,
        deck,
        "deck_script",
        &format!("Script: {script}"),
        now,
        |current| {
            let seed = now.millis.rotate_left(17) ^ 0x9E37_79B9_7F4A_7C15;
            let (text, summary) =
                slides_core::agent::apply_script_text(&current.text, script, steps, at, seed)
                    .map_err(|e| Error::Invalid(e.message))?;
            done = summary;
            Ok(Some(text))
        },
    )?;
    if let Value::Object(map) = &mut done {
        map.insert(
            "changed".to_owned(),
            json!(matches!(saved, DeckSaved::Written { .. })),
        );
        // The deck as it is on disk now, so the editor can take the run as one step without a second read.
        if let DeckSaved::Written { deck } | DeckSaved::Unchanged { deck } = &saved {
            map.insert("text".to_owned(), json!(deck.text));
        }
    }
    Ok(done)
}
