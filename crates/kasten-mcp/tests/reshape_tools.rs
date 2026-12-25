//! The tools over many pages, as an agent calls them: merge, split, find what
//! is there twice, and a whole project in one look.

mod common;

use common::vault;
use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::call;
use serde_json::{Value, json};

#[test]
fn pages_are_found_twice_merged_split_and_outlined() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("tester", Instant::now());
    let go = |tool: &str, args: Value| call(&k, &s, tool, args).unwrap();
    go("create_project", json!({"title": "Ferry trip"}));
    let text = "The ferry leaves at nine from the old harbour, and the tickets are sold on board. Bring cash, a coat and something to read, as the crossing takes two hours when the sea is calm.";
    for (title, body) in [
        (
            "Crossing",
            format!("{text}\n\n## Tickets\n\nOn board.\n\n## Food\n\nBring some.\n"),
        ),
        ("The crossing", format!("{text}\n\nAsk about bikes.\n")),
    ] {
        go(
            "create_note",
            json!({"type": "page", "title": title, "body": body, "project": "ferry-trip"}),
        );
    }
    let twice = go("find_duplicates", json!({"project": "Ferry trip"}));
    assert_eq!(twice["total"], 1, "{twice}");
    let merged = go(
        "merge_notes",
        json!({"into": "Crossing", "from": ["The crossing"]}),
    );
    assert_eq!(merged["status"], "done", "{merged}");
    let split = go(
        "split_page",
        json!({"note": "Crossing", "headings": ["Tickets", "Food"]}),
    );
    assert_eq!(
        split["result"]["pages"].as_array().unwrap().len(),
        2,
        "{split}"
    );
    let outline = go("project_outline", json!({"project": "Ferry trip"}));
    let pages = outline["pages"].as_str().unwrap();
    assert!(pages.starts_with("- Crossing (pages/"), "{pages}");
    assert!(
        pages.contains("\n  - Tickets ("),
        "a sub-page is under its page: {pages}"
    );
    assert!(
        pages.contains("## The crossing"),
        "with the headings: {pages}"
    );
    let undone = go("undo_session", json!({}));
    assert_eq!(undone["status"], "done", "{undone}");
    assert!(k.search("ferry", 9).unwrap().is_empty());
}
