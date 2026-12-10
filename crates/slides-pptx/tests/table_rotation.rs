//! A table in a PowerPoint file has no rotation, so a table turned in the deck goes out upright: the export says so
//! instead of dropping the turn without a word.

use serde_json::json;
use slides_core::Engine;
use slides_pptx::{Media, Options, export};

/// A deck without pictures.
struct NoPictures;

impl Media for NoPictures {
    fn read(&self, _: &str) -> Option<Vec<u8>> {
        None
    }
}

/// What the export says about a deck with one table, turned by `rotation` degrees.
fn warnings_with(rotation: f64) -> Vec<String> {
    let mut engine = Engine::create("Tables", "Light", 3).unwrap_or_else(|e| panic!("{e}"));
    let slide = engine
        .apply(
            "add_slide",
            json!({ "layout": "title-only", "content": { "title": "T" } }),
        )
        .unwrap_or_else(|e| panic!("{e}"))
        .output["slide"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    let cell = |t: &str| json!({ "text": { "paragraphs": [{ "runs": [{ "t": t }] }] } });
    engine
        .apply(
            "add_elements",
            json!({ "slide": slide, "elements": [{
                "type": "table", "x": 40, "y": 100, "w": 400, "h": 100, "columns": [200, 200],
                "rotation": rotation,
                "rows": [{ "cells": [cell("a"), cell("b")] }, { "cells": [cell("c"), cell("d")] }]
            }] }),
        )
        .unwrap_or_else(|e| panic!("{e}"));
    export(engine.deck(), &NoPictures, &Options::default())
        .unwrap_or_else(|e| panic!("{e}"))
        .warnings
        .into_iter()
        .map(|w| w.message)
        .collect()
}

#[test]
fn a_turned_table_is_written_upright_and_the_export_says_so() {
    let told = warnings_with(20.0);
    assert!(
        told.iter().any(|w| w.contains("cannot be turned")),
        "{told:?}"
    );
    let upright = warnings_with(0.0);
    assert!(
        upright.iter().all(|w| !w.contains("cannot be turned")),
        "{upright:?}"
    );
}
