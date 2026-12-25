//! A name that is not there is refused with a reason where an agent lists
//! notes, to-dos or a tag's rows: an empty list would say that nothing matches.

mod common;

use common::vault;
use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::call;
use serde_json::json;

#[test]
fn a_slip_in_a_name_is_told_and_the_right_name_finds_its_notes() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("claude-code", Instant::now());
    for (tool, args, why) in [
        (
            "search",
            json!({"query": "", "project": "photo-organizer"}),
            "Close to it: photo-organiser",
        ),
        (
            "search",
            json!({"query": "", "after": "2026-13-01"}),
            "YYYY-MM-DD",
        ),
        (
            "list_notes",
            json!({"project": "photo-organizer"}),
            "Close to it: photo-organiser",
        ),
        (
            "list_notes",
            json!({"sort": "size"}),
            "updated, title, created",
        ),
        (
            "list_tasks",
            json!({"where": "project:nope"}),
            "No project called nope",
        ),
        (
            "list_tasks",
            json!({"where": "somewhere"}),
            "where is one of",
        ),
        (
            "query_tag",
            json!({"tag": "paper", "filter": {"statsu": "Idea"}}),
            "no property “statsu”",
        ),
        (
            "query_tag",
            json!({"tag": "paper", "sort": "-dedline"}),
            "deadline",
        ),
        (
            "set_tag_views",
            json!({"tag": "paper", "views": [{"name": "By stage", "type": "kanban", "group_by": "stage"}]}),
            "no property for",
        ),
    ] {
        let err = call(&k, &s, tool, args.clone()).unwrap_err();
        assert!(err.contains(why), "{tool} {args}: {err}");
    }

    let by = |project: &str| {
        call(&k, &s, "list_notes", json!({"project": project})).unwrap()["total"].clone()
    };
    assert_eq!(by("Photo Organiser"), by("photo-organiser"));
    assert_ne!(by("photo-organiser"), json!(0));

    // A tag with a space is found by its whole name.
    call(
        &k,
        &s,
        "create_note",
        json!({"type": "card", "title": "Lathe", "tags": ["big idea"]}),
    )
    .unwrap();
    let found = call(&k, &s, "search", json!({"query": "", "tag": "Big Idea"})).unwrap();
    assert_eq!(found.as_array().map(Vec::len), Some(1), "{found}");
}

#[test]
fn a_project_hidden_from_ai_is_not_named_as_a_close_one() {
    let v = vault();
    let page = v.0.join("projects/photo-organiser/_project.md");
    let text = std::fs::read_to_string(&page).unwrap();
    std::fs::write(
        &page,
        text.replacen("---\n", "---\nhidden_from_ai: true\n", 1),
    )
    .unwrap();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("claude-code", Instant::now());
    for name in ["photo-organizer", "photo-organiser"] {
        let err = call(&k, &s, "list_notes", json!({"project": name})).unwrap_err();
        assert!(!err.contains("Close to it"), "{err}");
    }
}
