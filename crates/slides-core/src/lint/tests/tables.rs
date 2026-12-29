//! Words of a table that do not fit it.

use serde_json::{Value, json};

use super::{bench, of_rule};
use crate::lint::{estimate, lint_deck, probes};

fn table(columns: [f64; 2], h: f64, rows: &[[&str; 2]]) -> Value {
    let cell = |words: &str| json!({ "text": { "paragraphs": [{ "runs": [{ "t": words }] }] } });
    let rows: Vec<Value> = rows
        .iter()
        .map(|r| json!({ "cells": [cell(r[0]), cell(r[1])] }))
        .collect();
    json!([{ "type": "table", "id": "grid", "x": 64, "y": 120, "w": columns[0] + columns[1], "h": h,
        "columns": columns, "headerRow": true, "rows": rows }])
}

/// What lint says of a table with the sizes estimated: the message and the hint.
fn said(elements: Value) -> Vec<(String, String)> {
    let mut b = bench();
    b.add(elements);
    let measures = estimate::measures(b.deck());
    let report = lint_deck(b.deck(), Some(&measures));
    of_rule(&report, "text-overflow")
        .into_iter()
        .map(|i| (i.message.clone(), i.hint.clone().unwrap_or_default()))
        .collect()
}

#[test]
fn a_word_wider_than_its_column_is_named_with_the_way_to_widen_it() {
    // At 16 pt or more this word needs well over 110 units.
    let found = said(table(
        [110.0, 500.0],
        200.0,
        &[["Name", "What it is"], ["Infrastructure", "Roads"]],
    ));
    assert_eq!(found.len(), 1, "{found:?}");
    let (message, hint) = &found[0];
    assert!(message.contains("\"Infrastructure\""), "{message}");
    assert!(message.contains("column"), "{message}");
    assert!(hint.contains("patch_elements"), "{hint}");

    // The same words with room, and a word that a line may break after a hyphen, are fine.
    let wide = [["Name", "What it is"], ["Infrastructure", "Roads"]];
    assert_eq!(said(table([300.0, 310.0], 200.0, &wide)), vec![]);
    let hyphen = [["Name", "What it is"], ["power-assisted", "Bicycles"]];
    assert_eq!(said(table([130.0, 480.0], 200.0, &hyphen)), vec![]);
}

#[test]
fn rows_that_need_more_height_than_the_table_has_are_said() {
    let long =
        "Many words that wrap over several lines in a column this narrow, and then some more";
    let found = said(table(
        [200.0, 200.0],
        90.0,
        &[["Name", "Notes"], ["One", long], ["Two", long]],
    ));
    assert_eq!(found.len(), 1, "{found:?}");
    assert!(found[0].0.contains("rows"), "{found:?}");
    assert!(found[0].1.contains("second slide"), "{found:?}");
}

#[test]
fn a_header_is_measured_in_the_bold_it_is_drawn_in() {
    let mut b = bench();
    b.add(table(
        [200.0, 200.0],
        90.0,
        &[["Name", "Notes"], ["a", "b"]],
    ));
    let probe = probes(b.deck(), &b.slide).unwrap().remove(0);
    let bold: Vec<bool> = probe
        .parts
        .iter()
        .map(|p| p.text.paragraphs[0].runs[0].bold)
        .collect();
    assert_eq!(bold, [true, true, false, false]);
}
