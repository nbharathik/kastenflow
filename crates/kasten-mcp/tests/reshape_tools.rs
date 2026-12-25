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

#[test]
fn the_outline_of_a_long_project_comes_in_parts_and_by_branches() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("tester", Instant::now());
    call(&k, &s, "create_project", json!({"title": "Archive"})).unwrap();
    let write = |name: &str, text: String| {
        std::fs::write(v.0.join(format!("projects/archive/pages/{name}.md")), text).unwrap();
    };
    std::fs::create_dir_all(v.0.join("projects/archive/pages")).unwrap();
    for n in 0..900 {
        let parent = if (1..4).contains(&n) {
            "parent: 01K8ZQ5T3V9W2X4Y6Z8A0B1C2D\n"
        } else {
            ""
        };
        let id = if n == 0 {
            "id: 01K8ZQ5T3V9W2X4Y6Z8A0B1C2D\n"
        } else {
            ""
        };
        write(
            &format!("page-{n:04}"),
            format!("---\n{id}title: Page {n:04}\ntype: page\n{parent}---\n## Heading {n}\n"),
        );
    }
    k.reindex().unwrap();
    let go = |args: Value| call(&k, &s, "project_outline", args);
    let mut from = 1;
    let mut seen = 0;
    loop {
        let part = go(json!({"project": "Archive", "from": from})).unwrap();
        assert!(
            part.to_string().len() < 26_000,
            "{}",
            part.to_string().len()
        );
        seen += part["pages"].as_str().unwrap().matches("- Page ").count();
        assert_eq!(part.get("status").is_some(), from == 1);
        match part["next"]["from"].as_u64() {
            Some(next) => from = next,
            None => break,
        }
    }
    assert_eq!(seen, 900);
    let one = go(json!({"project": "Archive", "page": "Page 0000"})).unwrap();
    let pages = one["pages"].as_str().unwrap();
    assert_eq!(pages.matches("- Page ").count(), 4, "{pages}");
    assert!(pages.contains("## Heading 2"), "{pages}");
    assert!(go(json!({"project": "Archive", "from": 901})).is_err());
}
