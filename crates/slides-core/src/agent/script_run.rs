//! `deck_script` kind run: a saved script is run where programs run safely (`Store::run_script`: in KastenFlow, the app's
//! sandbox) and returns typed slide steps, never files. The steps are read with the reader `build_deck` uses, so every
//! problem is told at once and nothing is written if any, and are applied as one change to the deck: the slides the script
//! made before and nobody has changed since are replaced, and nothing else is touched. The answer carries
//! the lint of the slides the run touched.

use serde_json::{Value, json};

use super::build::{self, Wanted};
use super::code_pictures::theme_of;
use super::scripts::{files, inputs_of, script_name};
use super::session::Agent;
use super::store::{ScriptJob, Store};
use super::{ToolError, ToolResult};
use crate::canonical;
use crate::marks;
use crate::ops::Engine;

/// The most slides one script makes.
const MOST_SLIDES: usize = 100;

/// The slides a script returned, read and checked; the page they were built for is scaled to `size`.
fn read_steps(steps: &Value, script: &str, size: (f64, f64)) -> Result<Vec<Wanted>, ToolError> {
    let list = steps
        .get("slides")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            ToolError::new(format!(
                "Script `{script}` did not return {{slides: [...]}}: end it with `return deck.done();`."
            ))
        })?;
    if list.is_empty() {
        return Err(ToolError::new(format!(
            "Script `{script}` made no slides: nothing was changed."
        )));
    }
    if list.len() > MOST_SLIDES {
        return Err(ToolError::new(format!(
            "Script `{script}` made {} slides; one run makes at most {MOST_SLIDES}.",
            list.len()
        )));
    }
    let mut errors = Vec::new();
    let mut out = Vec::new();
    for (i, item) in list.iter().enumerate() {
        if let Some(mut wanted) = build::read_slide(item, &format!("slides[{i}]"), &mut errors) {
            wanted.scaled(size.0, size.1);
            out.push(wanted);
        }
    }
    if errors.is_empty() {
        Ok(out)
    } else {
        Err(build::told(&errors))
    }
}

/// Puts the new slides after the last slide the script made before (else at the end), marks them, then takes the earlier
/// ones out: adding first means the deck never has fewer slides than it needs. A slide that carries the script's mark and
/// was changed since is kept, and is counted.
fn apply(
    engine: &mut Engine,
    script: &str,
    wanted: &[Wanted],
    at: u64,
) -> Result<Value, ToolError> {
    let (old, by_hand): (Vec<String>, usize) = {
        let slides = &engine.deck().slides;
        (
            slides
                .iter()
                .filter(|s| marks::is_untouched(s, script))
                .map(|s| s.id.clone())
                .collect(),
            slides
                .iter()
                .filter(|s| marks::is_made_by(s, script) && !marks::is_untouched(s, script))
                .count(),
        )
    };
    let mut after: Option<String> = engine
        .deck()
        .slides
        .iter()
        .rev()
        .find(|s| old.contains(&s.id))
        .map(|s| s.id.clone());
    let mut made: Vec<String> = Vec::new();
    for (i, one) in wanted.iter().enumerate() {
        let id = build::build_slide(engine, one, after.as_deref()).map_err(|e| {
            ToolError::new(format!("Script `{script}`, slide {}: {}", i + 1, e.message))
        })?;
        after = Some(id.clone());
        made.push(id);
    }
    engine.apply(
        "mark_script",
        json!({ "script": script, "slides": made, "at": at }),
    )?;
    if !old.is_empty() {
        engine.apply("delete_slides", json!({ "ids": old }))?;
    }
    Ok(json!({
        "script": script,
        "made": made.len(),
        "replaced": old.len(),
        "keptByHand": by_hand,
        "slides": made,
    }))
}

/// Applies the slide steps a script returned to a deck's text, as the editor's own Run does after it ran the script in
/// its window: the same reader and the same replacing as an agent's run (`deck_script` kind run). Answers the deck's new
/// text and what was done, or why not, with nothing changed. `seed` starts the ids of the new slides.
pub fn apply_script_text(
    text: &str,
    script: &str,
    steps: &Value,
    at: u64,
    seed: u64,
) -> Result<(String, Value), ToolError> {
    let deck = canonical::parse(text).map_err(ToolError::from)?;
    let wanted = read_steps(steps, script, (deck.size.w, deck.size.h))?;
    let mut engine = Engine::new(deck, seed);
    let summary = apply(&mut engine, script, &wanted, at)?;
    let written = canonical::write(engine.deck()).map_err(ToolError::from)?;
    Ok((written, summary))
}

pub(super) fn run(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let script = script_name(args)?;
    let saved = files(store, &name)?;
    let file = format!("{script}.js");
    let Some(held) = saved.iter().find(|f| f.name == file) else {
        let names: Vec<&str> = saved
            .iter()
            .filter(|f| f.name.ends_with(".js"))
            .map(|f| f.name.trim_end_matches(".js"))
            .collect();
        return Err(ToolError::new(format!(
            "There is no saved script `{script}`. {}",
            if names.is_empty() {
                "This deck has none: deck_script kind save makes one.".to_owned()
            } else {
                format!("The scripts are: {}.", names.join(", "))
            }
        )));
    };
    let (_, deck) = agent.read(store, &name)?;
    let job = ScriptJob {
        deck: name.clone(),
        name: script.clone(),
        code: held.text.clone(),
        inputs: inputs_of(&held.text)?,
        theme: theme_of(&deck),
    };
    // The window says where in the script it went wrong ("Line 4: ..."); the script's name goes in front of it.
    let ran = store
        .run_script(&job)
        .map_err(|e| ToolError::new(format!("Script `{script}`: {e}")))?;
    let wanted = read_steps(&ran.steps, &script, (deck.size.w, deck.size.h))?;
    let at = ran.at;
    let edited = agent.edit(store, &name, None, |engine| {
        apply(engine, &script, &wanted, at)
    })?;
    agent.answer(
        store,
        &edited,
        json!({ "warnings": ran.warnings, "logs": ran.logs }),
    )
}
