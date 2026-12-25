//! What the whole server costs an agent that is sent every tool (`--tools all`; `few_tools.rs` holds what is sent when
//! nothing is said): the instructions it is told, the list of tools it is given, and
//! the size of each tool's schema. Every plugin is on, which is the most a vault can offer. Each budget is the size when
//! it was last set plus about 5%, so growth fails here: shorten the new words, or move how-to text into a tool or a
//! help tool, before raising one.

mod common;

use common::{Client, vault};
use kasten_mcp::tools::specs;
use serde_json::{Value, json};

/// The most the instructions may come to with every plugin on, in bytes.
const INSTRUCTIONS_BUDGET: usize = 25_800;
/// The most the whole `tools/list` answer (names, descriptions and schemas) may come to, in bytes.
const TOOL_LIST_BUDGET: usize = 185_000;
/// The most one note tool's schema may come to, in bytes.
const TOOL_SCHEMA_BUDGET: usize = 9_000;
/// The most all the note tools' schemas together may come to, in bytes.
const SCHEMA_SUM_BUDGET: usize = 61_900;
/// The tools that are not slide tools, as the list is pinned: the slide tools and the one that makes a deck from a note
/// come on top.
const PINNED_TOOLS: usize = 115;

/// A server for a vault with every plugin on, and the answer of its `tools/list`.
fn everything_on() -> (common::TempDir, Client, Value) {
    let v = vault();
    std::fs::write(
        v.0.join(".kasten/config.yaml"),
        "name: Dev vault\nplugins:\n  latex: true\n  smart: true\n",
    )
    .unwrap();
    let mut c = Client::start(&v.0, "claude-code");
    let list = c.request("tools/list", json!({}));
    // The folder is first, so it is let go of last.
    (v, c, list)
}

/// Holds a size to its budget.
fn held(what: &str, bytes: usize, budget: usize) {
    eprintln!("{what}: {bytes} bytes of {budget}");
    assert!(
        bytes <= budget,
        "{what} is {bytes} bytes, over its budget of {budget}"
    );
}

#[test]
fn the_instructions_with_every_plugin_on_do_not_grow() {
    let (_v, c, _list) = everything_on();
    assert!(
        c.instructions.contains("latex_build") && c.instructions.contains("smart_create"),
        "every plugin is on"
    );
    held(
        "the instructions",
        c.instructions.len(),
        INSTRUCTIONS_BUDGET,
    );
}

#[test]
fn the_whole_tool_list_does_not_grow() {
    let (_v, _c, list) = everything_on();
    let tools = list["tools"].as_array().unwrap();
    let bytes = Value::Array(tools.clone()).to_string().len();
    held(
        &format!("the list of {} tools", tools.len()),
        bytes,
        TOOL_LIST_BUDGET,
    );
}

#[test]
fn the_note_tool_schemas_stay_inside_their_budgets_and_the_tool_count_is_pinned() {
    let all = specs();
    // An animation is put on a slide with `animation`, so that deck tool is not listed.
    let mut decks = slides_core::agent::tools();
    decks.retain(|tool| tool.name != "place_animation");
    assert_eq!(
        all.len(),
        PINNED_TOOLS + decks.len() + 1,
        "the tool count moved"
    );
    let mut sum = 0;
    for tool in all
        .iter()
        .filter(|t| !decks.iter().any(|d| d.name == t.name))
    {
        let bytes = tool.input_schema.to_string().len();
        sum += bytes;
        assert!(
            bytes <= TOOL_SCHEMA_BUDGET,
            "the schema of {} is {bytes} bytes, over {TOOL_SCHEMA_BUDGET}",
            tool.name
        );
    }
    held("the note tool schemas", sum, SCHEMA_SUM_BUDGET);
}
