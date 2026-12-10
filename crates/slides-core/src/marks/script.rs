//! Which slides a saved script made. The mark is part of the slide, in a field the model does not list, `x-script`:
//! the script's name, when it ran, and a signature of the slide's content at that moment (the slide without its
//! marks). A run replaces a slide only while the mark names the script and the signature still matches, so a slide
//! a person changed, or added, is never the script's to replace. Builds that do not know the field keep it, as they
//! keep every field they do not know, so the format's version does not change.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::model::Slide;

/// The field of a slide that holds the mark.
pub const SCRIPT_KEY: &str = "x-script";

/// What a slide made by a script remembers of it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScriptMark {
    /// The script's name, as `<name>.js`.
    pub name: String,
    /// When the script ran, in milliseconds since 1970.
    pub at: u64,
    /// The signature of the slide as the script left it.
    pub sig: String,
}

/// Names the content of a slide: the slide without its marks, hashed. The same content always has the same signature,
/// also after the deck is written and read again: the file writes keys sorted and a whole number without a fraction,
/// so the content is put in that form before it is hashed.
pub fn signature(slide: &Slide) -> String {
    let mut value = serde_json::to_value(slide).unwrap_or(Value::Null);
    if let Value::Object(map) = &mut value {
        map.remove(SCRIPT_KEY);
        map.remove(super::KEY);
    }
    crate::canonical::canonicalize(&mut value);
    crate::agent::hash_of(&value.to_string())
}

/// The mark on a slide, when it has one that reads.
pub fn mark_of(slide: &Slide) -> Option<ScriptMark> {
    slide
        .extra
        .get(SCRIPT_KEY)
        .and_then(|value| serde_json::from_value(value.clone()).ok())
}

/// Marks the slide as made by the script `name` at `at`, as it is now.
pub fn stamp(slide: &mut Slide, name: &str, at: u64) {
    let mark = ScriptMark {
        name: name.to_owned(),
        at,
        sig: signature(slide),
    };
    if let Ok(value) = serde_json::to_value(mark) {
        slide.extra.insert(SCRIPT_KEY.to_owned(), value);
    }
}

/// Whether the script `name` made the slide and nobody has changed it since.
pub fn is_untouched(slide: &Slide, name: &str) -> bool {
    mark_of(slide).is_some_and(|mark| mark.name == name && mark.sig == signature(slide))
}

/// Whether the script `name` made the slide, changed since or not.
pub fn is_made_by(slide: &Slide, name: &str) -> bool {
    mark_of(slide).is_some_and(|mark| mark.name == name)
}
