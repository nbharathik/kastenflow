//! `organise_project` as an agent calls it, and the prompt of its name: what
//! rules find, a plan that waits in every mode, and nonsense told part by part.

mod common;

use common::{Client, vault};
use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::call;
use serde_json::{Value, json};

const TEXT: &str = "The ferry leaves at nine from the old harbour, and the tickets are sold on board. Bring cash and a coat.";

#[test]
fn a_plan_is_found_proposed_and_waits_and_its_nonsense_is_told() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("tester", Instant::now());
    let go = |tool: &str, args: Value| call(&k, &s, tool, args);
    go("create_project", json!({"title": "Ferry trip"})).unwrap();
    for (title, body) in [("Crossing", TEXT), ("Crossing copy", TEXT), ("Later", "")] {
        let note = json!({"type": "page", "title": title, "body": body, "project": "ferry-trip"});
        go("create_note", note).unwrap();
    }
    let found = go("organise_project", json!({"project": "Ferry trip"})).unwrap();
    assert_eq!(found["counts"], json!({"trash": 2}), "{found}");
    assert_eq!(found["changes"][0]["do"], "trash", "{found}");
    let how = found["how"].as_str().unwrap();
    for kind in [
        "new_page title parent? body?",
        "merge into from;",
        "new:<id>",
    ] {
        assert!(how.contains(kind), "{kind}: {how}");
    }

    let pages = || k.list().unwrap().len();
    let before = pages();
    let plan = json!({"project": "ferry-trip", "note": "One page for each day", "changes": [
        {"do": "new_page", "id": "days", "title": "Days", "why": "To gather them"},
        {"do": "nest", "path": "Crossing", "parent": "new:days", "why": "It is a day"},
        {"do": "move", "path": "Later", "to": "Other", "why": "Not of this trip"},
        {"do": "rename", "path": "No such page", "title": "X", "why": "Better"},
        {"do": "trash", "path": "Crossing copy", "why": "Twice"},
    ]});
    let kept = go("organise_project", plan).unwrap();
    assert_eq!(kept["status"], "pending_review", "{kept}");
    assert_eq!(kept["waiting"], 3, "{kept}");
    let refused = kept["refused"].to_string();
    assert!(refused.contains("move has no `to`"), "{refused}");
    assert!(refused.contains("\"c4\""), "{refused}");
    assert_eq!(pages(), before, "nothing is changed");
    assert_eq!(k.proposals().unwrap().len(), 1);

    let none = json!({"project": "ferry-trip", "changes": [{"do": "explode"}]});
    let why = go("organise_project", none).unwrap_err();
    assert!(why.contains("fix_link"), "{why}");
    assert!(go("organise_project", json!({"project": "No such"})).is_err());
}

#[test]
fn the_prompt_is_listed_and_names_the_project() {
    let v = vault();
    let mut c = Client::start(&v.0, "claude-code");
    let list = c.request("prompts/list", json!({}));
    assert_eq!(list["prompts"][0]["name"], "organise_project", "{list}");
    let asked = c.request(
        "prompts/get",
        json!({"name": "organise_project", "arguments": {"project": "photo-organiser"}}),
    );
    let text = asked["messages"][0]["content"]["text"].as_str().unwrap();
    assert!(text.contains("“Photo organiser”"), "{text}");
    let asked = c.request("prompts/get", json!({"name": "organise_project"}));
    assert!(asked.to_string().contains("Ask me which one"), "{asked}");
}
