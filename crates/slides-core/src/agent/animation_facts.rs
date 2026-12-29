//! What an agent is told of an animation, and what it can ask for: the job a store is handed, the facts of a file, the
//! words of the tool, and how `get_slide` tells which pictures are animations.

use serde_json::{Value, json};

use super::specs::{ToolSpec, box_property, deck_property, object, slide_property};
use super::store::Store;
use crate::model::{Element, ImageEl, Slide};

/// The longest program `get_slide` tells whole.
const MOST_CODE: usize = 40_000;
/// How a program is written, in a few lines; the package that runs it keeps the words.
const HELP: &str = include_str!("../../../../packages/animation/short-help.md");

/// An animation to write and run: a new one, or the one at `from` with the parts given changed.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct AnimationJob {
    /// The deck it is for, as the store names it.
    pub deck: String,
    pub from: Option<String>,
    pub title: Option<String>,
    pub description: Option<String>,
    pub code: Option<String>,
    /// `{name, kind, value or asset, label?}`, as the file keeps them.
    pub inputs: Option<Vec<Value>>,
    /// The size of its picture; 960 by 540 when a new one is given none.
    pub width: Option<u32>,
    pub height: Option<u32>,
}

/// One step of an animation, as it was when its program last ran.
#[derive(Clone, Debug, PartialEq)]
pub struct AnimationStep {
    pub name: String,
    pub seconds: f64,
    /// It goes on with the next step by itself, without a click.
    pub auto: bool,
}

/// What an animation's file says of it.
#[derive(Clone, Debug, PartialEq)]
pub struct AnimationFacts {
    pub title: String,
    pub description: Option<String>,
    pub width: u32,
    pub height: u32,
    pub steps: Vec<AnimationStep>,
    pub inputs: Vec<Value>,
    pub code: String,
    /// Whether its still shows what the program draws now.
    pub drawn: bool,
}

/// An animation that runs, ready to be kept.
#[derive(Clone, Debug, PartialEq)]
pub struct AnimationRan {
    /// The name to keep it under, such as `falling-ball.animation.svg`.
    pub name: String,
    pub text: String,
    pub facts: AnimationFacts,
    /// What the check says of it, in words: its steps, and what to put right.
    pub said: String,
    /// One sheet of small pictures, a PNG: the start, the middle and the end of every step.
    pub sheet: Option<Vec<u8>>,
}

/// `place_animation`, for the list `tools()` makes.
pub(super) fn spec() -> ToolSpec {
    ToolSpec {
        name: "place_animation".to_owned(),
        description: format!(
            "Puts a living animation on a slide, or changes the one that is there (`id`). Use one where something changes, a process has steps, or the audience plays with a quantity; one or two in a talk. A photo, one fact or a list is better as a plain picture or words. The program is run once in KastenFlow's window: you get its steps, errors with their lines, warnings and a sheet of pictures. One that does not run is not placed. New code waits for the person's \"Allow to run\".\n\n{}",
            HELP.trim()
        ),
        input_schema: object(
            json!({
                "deck": deck_property(), "slide": slide_property(),
                "id": { "type": "string", "description": "The animation to change (give only what changes), or a picture to turn into it." },
                "placeholder": { "type": "string", "description": "A picture slot, by role." },
                "box": box_property(),
                "auto": { "type": "boolean", "description": "The largest free space." },
                "replaces": { "type": "array", "items": { "type": "string" }, "description": "Elements it shows in motion: it goes over them; they stay until the person decides." },
                "code": { "type": "string" },
                "title": { "type": "string", "description": "A few words. Needed for a new one." },
                "description": { "type": "string", "description": "Its alt text." },
                "width": { "type": "integer", "minimum": 100, "maximum": 4096, "description": "Of the picture drawn on; 960 by 540 when left out. Match the place's proportions." },
                "height": { "type": "integer", "minimum": 100, "maximum": 4096 },
                "inputs": {
                    "type": "array",
                    "description": "What the program reads by name: `value` as text (a table as CSV), or `asset`, a file of assets/.",
                    "items": object(json!({ "name": { "type": "string" }, "kind": { "type": "string", "enum": ["text", "number", "table", "picture"] }, "value": { "type": "string" }, "asset": { "type": "string" }, "label": { "type": "string" } }), &["name", "kind"])
                },
                "start": { "type": "string", "enum": ["auto", "click", "never"], "description": "With the slide (default), with a click, or only by hand." },
                "at": { "type": "integer", "minimum": 0, "description": "The slide's step it begins at." },
                "steps": { "type": "array", "items": { "type": "integer", "minimum": 0 }, "description": "Its own steps, from 0, one a click; default all. [] plays through." },
                "loop": { "type": "boolean" },
                "values": { "type": "object", "description": "Input values for this slide only, as text." }
            }),
            &["slide"],
        ),
        read_only: false,
    }
}

/// The animations among these elements, in groups too.
fn collect<'a>(elements: &'a [Element], into: &mut Vec<&'a ImageEl>) {
    for element in elements {
        if let Element::Image(image) = element
            && image.is_animation()
        {
            into.push(image);
        }
        collect(element.children(), into);
    }
}

/// The animations of a slide, in the order they are stacked.
pub(super) fn in_slide(slide: &Slide) -> Vec<&ImageEl> {
    let mut found = Vec::new();
    collect(&slide.elements, &mut found);
    found
}

pub(super) fn step_names(facts: &AnimationFacts) -> Value {
    facts
        .steps
        .iter()
        .enumerate()
        .map(|(i, step)| {
            json!({ "step": i, "name": step.name, "seconds": step.seconds, "waitsForClick": i == 0 || !facts.steps[i - 1].auto })
        })
        .collect()
}

/// What `get_slide` says of each animation: that it is one, with its steps, its title, its inputs and its program.
pub(super) fn told_of(store: &mut dyn Store, slide: &Slide) -> Vec<Value> {
    in_slide(slide)
        .into_iter()
        .map(|image| {
            let mut out = json!({ "element": image.base.id, "file": image.src });
            let Some(facts) = store.animation(&image.src) else {
                out["problem"] = json!("Its file is missing or cannot be read.");
                return out;
            };
            out["title"] = json!(facts.title);
            out["description"] = json!(facts.description);
            out["steps"] = step_names(&facts);
            out["inputs"] = json!(facts.inputs);
            out["stillIsFresh"] = json!(facts.drawn);
            if facts.code.len() <= MOST_CODE {
                out["code"] = json!(facts.code);
            } else {
                out["codeBytes"] = json!(facts.code.len());
            }
            out
        })
        .collect()
}
