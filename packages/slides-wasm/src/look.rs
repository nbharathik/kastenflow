//! What the editor asks about a deck's look: the themes as a gallery shows them, an accent that can be
//! read, the font pairs, and the heights of a table's rows, which grow with their words.

use wasm_bindgen::prelude::{JsValue, wasm_bindgen};

use crate::{fail, json};
use slides_core::{Colors, Error, TableEl, Theme, parts, table_fit as fit, themes};

fn read<T: serde::de::DeserializeOwned>(what: &str, text: &str) -> Result<T, JsValue> {
    serde_json::from_str(text).map_err(|e| fail(Error::bad_input(what, e)))
}

/// The built-in themes for a gallery, as JSON: which belong together, which are for a dark room,
/// which are kept from earlier versions, and what each is for.
#[wasm_bindgen(js_name = themeCards)]
pub fn theme_cards() -> Result<String, JsValue> {
    json(&themes::cards())
}

/// What a new deck can be for, as JSON: `[{"name": "lecture", "label": "Lecture"}, ...]`. `startFor` takes the name.
#[wasm_bindgen]
pub fn purposes() -> Result<String, JsValue> {
    let list: Vec<serde_json::Value> = themes::purposes::PURPOSES
        .iter()
        .map(|p| serde_json::json!({ "name": p.name, "label": p.label }))
        .collect();
    json(&list)
}

/// A colour as an accent of these colours (the theme's, as JSON): itself, or the nearest one that
/// reads well on both backgrounds; null when it is no `#rrggbb`.
#[wasm_bindgen(js_name = readableAccent)]
pub fn readable_accent(colors: &str, wanted: &str) -> Result<Option<String>, JsValue> {
    let colors: Colors = read("readableAccent", colors)?;
    Ok(themes::readable_accent(&colors, wanted))
}

/// The font pairs, as JSON: `[{"name": "Cambria and Lato", "fonts": {...}}, ...]`.
#[wasm_bindgen(js_name = fontPairs)]
pub fn font_pairs() -> Result<String, JsValue> {
    let pairs: Vec<serde_json::Value> = themes::FONT_PAIRS
        .iter()
        .filter_map(|(name, ..)| {
            themes::font_pair(name).map(|fonts| serde_json::json!({ "name": name, "fonts": fonts }))
        })
        .collect();
    json(&pairs)
}

/// How a table is drawn in a box of `w` by `h`, as JSON: `{"rows": [...], "figures": [...]}`. The
/// heights of the rows grow with their words and add up to `h`, or to more when the words need it;
/// `figures` says of each column whether its numbers stand at the right.
#[wasm_bindgen(js_name = tableFit)]
pub fn table_fit(theme: &str, table: &str, w: f64, h: f64) -> Result<String, JsValue> {
    let theme: Theme = read("tableFit", theme)?;
    let table: TableEl = read("tableFit", table)?;
    let figures = if theme.is_calm() {
        fit::figure_columns(&table)
    } else {
        Vec::new()
    };
    json(&serde_json::json!({ "rows": fit::rows(&theme, &table, w, h), "figures": figures }))
}

/// The ready-made parts, as JSON: `[{"part": "agenda", "label": "Agenda", "most": 8}, ...]`.
#[wasm_bindgen(js_name = partKinds)]
pub fn part_kinds() -> Result<String, JsValue> {
    let kinds: Vec<serde_json::Value> = parts::PartKind::ALL
        .iter()
        .map(|kind| {
            serde_json::json!({ "part": kind, "label": kind.label(), "most": kind.most(), "items": kind.starter() })
        })
        .collect();
    json(&kinds)
}
