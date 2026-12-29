//! A picture of a smart page, for an agent that wants to see what it made. The
//! page's code runs for a few seconds in a browser the person already has,
//! started for this one picture and thrown away after it, and the page gets
//! nothing that leads anywhere:
//!
//! - It is one text with the kit, its files and its answers inside
//!   (`page.rs`), in a sealed frame. Its policy allows nothing from the
//!   network, and the browser itself is started without one: no proxy, every
//!   name and address resolved to nothing, no direct connections (`browser.rs`).
//! - The answers are what the agent's own tools say (`answers.rs`), so the
//!   page is told nothing the agent could not read; what is hidden from AI is
//!   taken out before the picture, not after. There is no way back to
//!   the vault: a change is refused inside the browser.
//! - The browser keeps its own sandbox or does not start, works in an empty
//!   folder that is removed afterwards, and is stopped at a time and a size.
//!
//! A page asks for its notes only once it runs, so it is drawn again with the
//! answers to what it asked, a few times at most.

mod answers;
mod browser;
mod page;
mod said;

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use kasten_core::{Kasten, NoteFile};
use serde_json::{Value, json};

use crate::decks::gate::{GATE, Refused, WAIT};
use browser::Stopped;
pub(crate) use said::Said;

/// The size of a picture when none is asked for.
const WIDTH: u32 = 900;
const HEIGHT: u32 = 700;
const WIDTHS: (u32, u32) = (320, 1600);
const HEIGHTS: (u32, u32) = (200, 1600);
/// How often one page is drawn before what it still asks for goes unanswered.
const PASSES: usize = 4;
/// The longest one picture takes in all.
const ALL: Duration = Duration::from_secs(30);

/// How to draw a page.
pub(crate) struct Look {
    /// The view's name and the file it shows, when it has one of its own.
    pub view: Option<(String, Option<String>)>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub dark: bool,
}

pub(crate) struct Drawing {
    pub png: Vec<u8>,
    pub width: u32,
    pub height: u32,
    pub said: Said,
}

/// Why there is no picture, in sentences for the agent.
fn no_picture(why: Stopped) -> String {
    match why {
        Stopped::Loops => "The page's code did not stop running: a loop with no end, or work that takes more than a few seconds, so nothing was drawn. In the app it would freeze its block the same way. Look for a while or for loop that never ends, or a timer that starts itself again at once.".to_owned(),
        Stopped::Left => "The page tried to go to another address by itself, which a smart page cannot do, so nothing was drawn. Take out what sets location or sends a form.".to_owned(),
        Stopped::Withdrawn => "The picture was not wanted any more".to_owned(),
        Stopped::Cannot(words) => words,
    }
}

fn refused(why: Refused) -> String {
    match why {
        Refused::Busy | Refused::Waited => {
            "Another picture is being drawn. Ask again in a moment.".to_owned()
        }
        Refused::Cancelled => no_picture(Stopped::Withdrawn),
    }
}

/// The picture of the smart page `note` and what stood on it, or why there is none.
pub(crate) fn draw(
    k: &Kasten,
    note: &NoteFile,
    look: &Look,
    cancel: Option<&AtomicBool>,
) -> Result<Drawing, String> {
    // Asked before anything is read, so that a computer that cannot draw says so at once.
    let program = browser::program().map_err(no_picture)?;
    GATE.run(cancel, WAIT, || passes(k, note, look, &program, cancel))
        .map_err(refused)?
        .map_err(no_picture)
}

fn passes(
    k: &Kasten,
    note: &NoteFile,
    look: &Look,
    program: &std::path::Path,
    cancel: Option<&AtomicBool>,
) -> Result<Drawing, Stopped> {
    let until = Instant::now() + ALL;
    let view = look.view.as_ref().map(|(name, _)| name.as_str());
    let entry = look.view.as_ref().and_then(|(_, entry)| entry.as_deref());
    let page = page::Page::load(k, note, entry).map_err(Stopped::Cannot)?;
    let settings: serde_json::Map<String, Value> = k
        .smart_manifest(&note.meta.path)
        .ok()
        .flatten()
        .map(|manifest| k.smart_settings(&note.meta.path, &manifest))
        .unwrap_or_default()
        .into_iter()
        .map(|one| (one.setting.key, one.value))
        .collect();
    let mut init = json!({
        "event": "init",
        "pageId": note.meta.id,
        "theme": if look.dark { "dark" } else { "light" },
        "settings": k.veil().clean(Value::Object(settings)),
    });
    if let Some(view) = view {
        init["view"] = json!(view);
    }
    let width = look.width.unwrap_or(WIDTH).clamp(WIDTHS.0, WIDTHS.1);
    let mut height = look.height.unwrap_or(HEIGHT).clamp(HEIGHTS.0, HEIGHTS.1);
    let mut known: BTreeMap<String, Value> = BTreeMap::new();
    for pass in 1.. {
        if cancel.is_some_and(|flag| flag.load(Ordering::SeqCst)) {
            return Err(Stopped::Withdrawn);
        }
        let last = pass >= PASSES || until < Instant::now() + browser::ONCE;
        let html = page.html(&init, &known, last);
        let shown = browser::show(program, &html, (width, height), until, cancel)?;
        let said = Said::read(&shown.dom).ok_or_else(|| {
            Stopped::Cannot("The browser started but did not show the page.".to_owned())
        })?;
        match said.end.as_str() {
            "settled" => {}
            "silent" => return Err(Stopped::Loops),
            "left" => return Err(Stopped::Left),
            _ => {
                return Err(Stopped::Cannot(
                    "The page's files could not be put together into a page. smart_check says what is wrong with them.".to_owned(),
                ));
            }
        }
        let asked = !last && !said.asks.is_empty();
        if asked {
            answers::answer(k, note, &said.asks, &mut known);
        }
        // As tall as the page, once everything it asked for is on it.
        let tall = said.height.clamp(HEIGHT, HEIGHTS.1);
        let grow = !asked && !last && look.height.is_none() && tall > height;
        if grow {
            height = tall;
        }
        if !asked && !grow {
            return Ok(Drawing {
                png: shown.png,
                width,
                height,
                said,
            });
        }
    }
    unreachable!("the last pass returns")
}

#[cfg(test)]
mod tests;
