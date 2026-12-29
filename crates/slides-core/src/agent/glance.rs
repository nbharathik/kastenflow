//! What an agent sees of a deck right after it made one: every slide in one small picture, so that it mends what looks
//! wrong before the person sees it. The deck is written by then, so a picture that cannot be drawn is never an error.

use serde_json::{Value, json};

use super::store::Store;
use super::{Image, ToolError, ToolOutput};
use crate::model::Deck;

/// Whether the call wants the picture: yes, unless it says `picture: false`.
pub(super) fn wanted(args: &Value) -> Result<bool, ToolError> {
    match args.get("picture") {
        None | Some(Value::Null) => Ok(true),
        Some(Value::Bool(on)) => Ok(*on),
        Some(_) => Err(ToolError::new(
            "`picture` is true or false: whether a picture of the slides comes back.",
        )),
    }
}

/// The answer with a picture of `deck` beside it, and a line on what to do with it (or on why there is none).
pub fn with_glance(store: &mut dyn Store, deck: &Deck, mut answer: Value) -> ToolOutput {
    let drawn = store.glance(deck);
    answer["picture"] = json!(match &drawn {
        Ok(_) =>
            "Every slide as drawn now. Look at each: mend what is empty, crowded, cut off or the same as the one before.",
        Err(_) => "None: nothing can draw just now. lint is your eyes; render_grid tries again.",
    });
    let mut out = ToolOutput::json(answer);
    if let Ok(drawn) = drawn {
        out.images.push(Image {
            mime: "image/png".to_owned(),
            bytes: drawn.png,
        });
    }
    out
}
