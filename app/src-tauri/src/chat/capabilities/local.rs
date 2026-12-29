//! What the person's own server says of a model, put over what the table
//! says: the table knows nothing of a local model.

use super::table::{lookup, route_of};
use super::{ModelCapabilities, Range, Route};
use crate::chat::http::HttpModel;
use crate::chat::local::facts::ModelFacts;

/// The least a person may set: less does not hold the chat's instructions.
const LEAST: u32 = 2_048;
/// The most, when the server does not say what the model can read.
const MOST: u32 = 1_000_000;

/// The sizes the person may set for a model of which `most` is known.
pub fn context_range(route: Route, most: Option<u32>) -> Option<Range<u32>> {
    matches!(route, Route::ChatCompletions { official: false }).then(|| Range {
        min: LEAST,
        max: most.unwrap_or(MOST).max(LEAST),
    })
}

/// `caps` with what is known of the model on its server.
pub fn with_facts(mut caps: ModelCapabilities, facts: &ModelFacts) -> ModelCapabilities {
    if !matches!(caps.route, Route::ChatCompletions { official: false }) {
        return caps;
    }
    caps.tools = facts.tools;
    if let Some(vision) = facts.vision {
        caps.vision = vision;
        caps.vision_known = true;
    }
    if let Some(window) = facts.window {
        caps.context_window = window;
        caps.window_known = true;
    }
    caps.context_range = context_range(caps.route, facts.most);
    caps
}

/// What `model` takes: the table's word, and its server's.
pub fn of(model: &HttpModel) -> ModelCapabilities {
    let route = route_of(model.kind(), model.url());
    with_facts(lookup(route, model.model_name()), &model.known())
}
