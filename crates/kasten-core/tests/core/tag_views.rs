//! A tag database's views and properties, saved into its `tags/<name>.yaml`
//! without touching the rest of the file.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;
use serde_json::{Value, json};

fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

#[test]
fn saves_views_into_the_tag_file_and_keeps_the_rest() {
    let (t, k) = open();
    let file = t.vault.root().join("tags/task.yaml");
    let before = fs::read_to_string(&file).unwrap();
    let with_comment = before.replacen(
        "properties:\n",
        "# Everything on my plate\nproperties:\n",
        1,
    );
    fs::write(&file, &with_comment).unwrap();
    k.commit_edits().unwrap();

    let views = [
        json!({"name": "Board", "type": "kanban", "group_by": "priority"}),
        json!({"name": "Soon", "type": "list", "sort": [{"key": "due", "dir": "asc"}], "filter": [{"key": "status", "op": "is_not", "value": "Done"}]}),
    ];
    let schema = k.set_tag_views(&Actor::Human, "Task", &views, NOW).unwrap();
    assert_eq!(schema.views, views);
    assert_eq!(schema.properties.len(), 3);

    let after = fs::read_to_string(&file).unwrap();
    let (head, _) = with_comment.split_once("views:").unwrap();
    assert!(after.starts_with(head), "{after}");
    assert!(after.contains("  - {name: Soon, type: list, sort: [{key: due, dir: asc}], filter: [{key: status, op: is_not, value: Done}]}\n"));
    assert_eq!(
        k.tag_schemas()
            .unwrap()
            .iter()
            .find(|s| s.name == "task")
            .unwrap()
            .views,
        views
    );

    // A person's view changes are batched like typing, then committed.
    k.commit_edits().unwrap();
    let last = &k.log(Some("tags/task.yaml"), 1).unwrap()[0];
    assert!(last.summary.contains("task"), "{}", last.summary);
}

#[test]
fn finds_the_file_by_the_name_written_in_it() {
    let (t, k) = open();
    fs::write(
        t.vault.root().join("tags/reading-list.yaml"),
        "name: Reading\nproperties:\n  - {key: stage, type: text}\n",
    )
    .unwrap();
    let views = [json!({"name": "All", "type": "table"})];
    let schema = k
        .set_tag_views(&Actor::Human, "reading", &views, NOW)
        .unwrap();
    assert_eq!(schema.path, "tags/reading-list.yaml");
    assert!(!t.vault.root().join("tags/reading.yaml").exists());
}

#[test]
fn makes_a_file_for_a_tag_without_one() {
    let (t, k) = open();
    let views = [json!({"name": "Ideas", "type": "kanban", "group_by": "stage"})];
    let schema = k
        .set_tag_views(&Actor::Human, "#Side projects", &views, NOW)
        .unwrap();
    assert_eq!(schema.path, "tags/side-projects.yaml");
    assert_eq!(schema.name, "Side projects");
    let yaml = fs::read_to_string(t.vault.root().join("tags/side-projects.yaml")).unwrap();
    assert_eq!(
        yaml,
        "name: Side projects\nviews:\n  - {name: Ideas, type: kanban, group_by: stage}\n"
    );
}

#[test]
fn refuses_views_it_cannot_show() {
    let (_t, k) = open();
    for bad in [
        json!({"type": "table"}),
        json!({"name": "", "type": "table"}),
        json!({"name": "X", "type": "roadmap"}),
        json!({"name": "X", "type": "timeline"}),
        json!("table"),
    ] {
        assert!(
            k.set_tag_views(&Actor::Human, "task", std::slice::from_ref(&bad), NOW)
                .is_err(),
            "{bad}"
        );
    }
    let twice = [
        json!({"name": "A", "type": "table"}),
        json!({"name": "a", "type": "list"}),
    ];
    assert!(k.set_tag_views(&Actor::Human, "task", &twice, NOW).is_err());
}

#[test]
fn keeps_the_views_another_tool_wrote() {
    let (t, k) = open();
    fs::write(
        t.vault.root().join("tags/reading-list.yaml"),
        "name: Reading\nviews:\n  - {name: All, type: table}\n  - {name: Roadmap, type: roadmap, start: due}\n  - {type: table, note: unnamed}\n",
    )
    .unwrap();
    let views = [json!({"name": "Shelf", "type": "gallery"})];
    let schema = k
        .set_tag_views(&Actor::Human, "reading", &views, NOW)
        .unwrap();
    assert_eq!(
        schema.views,
        [
            json!({"name": "Shelf", "type": "gallery"}),
            json!({"name": "Roadmap", "type": "roadmap", "start": "due"}),
            json!({"type": "table", "note": "unnamed"}),
        ]
    );
}

const NEWER: &str = "name: Reading\nproperties:\n  - {key: stage, type: text}\nviews:\n  # what I read\n  - {name: All, type: table, density: cosy, calcs: {stage: mode}} # mine\n  # drawn by a newer version\n  - name: Roadmap\n    type:   roadmap # new\n    lanes: [a,  b]\n\n  - {name: Shelf, type: gallery}\n";

#[test]
fn a_view_of_a_newer_version_keeps_its_lines_and_its_place() {
    let (t, k) = open();
    let file = t.vault.root().join("tags/reading.yaml");
    let read = || fs::read_to_string(&file).unwrap();
    let set = |views: &[serde_json::Value]| {
        k.set_tag_views(&Actor::Human, "reading", views, NOW)
            .unwrap()
    };
    fs::write(&file, NEWER).unwrap();
    let all = json!({"name": "All", "type": "table", "density": "cosy", "calcs": {"stage": "mode"}, "wrap": true});
    let shelf = json!({"name": "Shelf", "type": "gallery"});
    let stored = set(&[all.clone(), shelf.clone()]).views;
    let edited = NEWER.replace("{stage: mode}}", "{stage: mode}, wrap: true}");
    assert_eq!(read(), edited);

    // Sent back whole, as an undo does, or in another order with one more.
    set(&stored);
    assert_eq!(read(), edited);
    set(&[
        shelf.clone(),
        all.clone(),
        json!({"name": "New", "type": "list"}),
    ]);
    let block = "  # drawn by a newer version\n  - name: Roadmap\n    type:   roadmap # new\n    lanes: [a,  b]\n";
    assert!(read().contains(block), "{}", read());
    let kinds: Vec<_> = k
        .set_tag_views(&Actor::Human, "reading", &[shelf], NOW)
        .unwrap()
        .views
        .iter()
        .map(|v| v["name"].clone())
        .collect();
    assert_eq!(kinds, ["Shelf", "Roadmap"]);
    assert!(read().contains(block) && read().contains("# what I read"));

    // What is new is still held to what this version knows.
    let bad = json!({"name": "Shelf", "type": "table", "density": "airy"});
    assert!(
        k.set_tag_views(&Actor::Human, "reading", &[bad], NOW)
            .is_err()
    );
}

#[test]
fn a_view_that_names_a_property_that_went_can_still_be_changed() {
    let (t, k) = open();
    let old = "name: Reading\nproperties:\n  - {key: stage, type: text}\nviews:\n  - {name: All, type: table, group_by: gone, calcs: {lost: sum}}\n  - {name: Plan, type: timeline, start: gone}\n";
    fs::write(t.vault.root().join("tags/reading.yaml"), old).unwrap();
    let views = [
        json!({"name": "All", "type": "table", "group_by": "gone", "calcs": {"lost": "sum"}, "wrap": true}),
        json!({"name": "Plan", "type": "timeline", "start": "gone", "scale": "week"}),
    ];
    let done = k
        .set_tag_views(&Actor::Human, "reading", &views, NOW)
        .unwrap();
    assert_eq!(done.views, views);
}

#[test]
fn a_chart_keeps_its_value_when_only_the_measure_changes() {
    let (_t, k) = open();
    let props = [
        json!({"key": "status", "type": "select", "options": ["Todo"]}),
        json!({"key": "cost", "type": "number"}),
    ];
    k.set_tag_properties(&Actor::Human, "task", &props, NOW)
        .unwrap();
    let save = |chart: Value| k.set_tag_views(&Actor::Human, "task", &[chart], NOW);
    save(json!({"name": "C", "type": "chart", "measure": "sum", "value": "cost"})).unwrap();
    save(json!({"name": "C", "type": "chart", "measure": "max", "value": "cost"})).unwrap();
    let why = save(json!({"name": "C", "type": "chart", "measure": "max"})).unwrap_err();
    assert!(why.to_string().contains("needs a value"), "{why}");
    let why = save(json!({"name": "C", "type": "chart", "measure": "max", "value": "status"}))
        .unwrap_err();
    assert!(why.to_string().contains("must be a number"), "{why}");
}

#[test]
fn keeps_a_gallery_view() {
    let (_t, k) = open();
    let views = [
        json!({"name": "Board", "type": "kanban", "group_by": "status"}),
        json!({"name": "Cards", "type": "gallery", "cover": "icon"}),
    ];
    let schema = k.set_tag_views(&Actor::Human, "task", &views, NOW).unwrap();
    assert_eq!(schema.views[1]["type"], "gallery");
    assert_eq!(schema.views[1]["cover"], "icon");
}

#[test]
fn replaces_properties_checked_and_keeps_the_views() {
    let (t, k) = open();
    let props = [
        json!({"key": "status", "type": "select", "options": ["Todo", "Doing", "Waiting", "Done"]}),
        json!({"key": "due", "type": "date"}),
        json!({"key": "estimate", "type": "number"}),
    ];
    let commits = k.log(None, 500).unwrap().len();
    let schema = k
        .set_tag_properties(&Actor::Human, "task", &props, NOW)
        .unwrap();
    assert_eq!(schema.properties.len(), 3);
    assert_eq!(
        schema.properties[0].options,
        ["Todo", "Doing", "Waiting", "Done"]
    );
    assert_eq!(schema.views.len(), 2);
    // A schema change commits at once: notes are checked against it.
    assert_eq!(k.log(None, 500).unwrap().len(), commits + 1);
    let yaml = fs::read_to_string(t.vault.root().join("tags/task.yaml")).unwrap();
    assert!(yaml.starts_with("name: task\ncolor: green\nproperties:\n  - {key: status, type: select, options: [Todo, Doing, Waiting, Done]}\n"));

    for bad in [
        json!({"type": "text"}),
        json!({"key": "a", "type": "nope"}),
        json!({"key": "a", "type": "select", "options": "Todo"}),
    ] {
        assert!(
            k.set_tag_properties(&Actor::Human, "task", std::slice::from_ref(&bad), NOW)
                .is_err(),
            "{bad}"
        );
    }
    let twice = [
        json!({"key": "a", "type": "text"}),
        json!({"key": "a", "type": "number"}),
    ];
    assert!(
        k.set_tag_properties(&Actor::Human, "task", &twice, NOW)
            .is_err()
    );
}

/// The window knows a property's key, type, options and formula; whatever else
/// its line in the file says stays when the list is saved.
#[test]
fn a_property_added_leaves_the_lines_of_the_others_as_they_are() {
    let (t, k) = open();
    let file = t.vault.root().join("tags/trip.yaml");
    let lines = "properties:\n  - {key: place, type: text, hint: Where to} # asked first\n  - {key: back, type: date, options: []}\n";
    fs::write(&file, format!("name: trip\n{lines}views: []\n")).unwrap();
    let props = [
        json!({"key": "place", "type": "text", "options": []}),
        json!({"key": "back", "type": "date", "options": []}),
        json!({"key": "status", "type": "select", "options": ["Todo", "Doing", "Done"]}),
    ];
    k.set_tag_properties(&Actor::Human, "trip", &props, NOW)
        .unwrap();
    let with = fs::read_to_string(&file).unwrap();
    assert!(with.contains(lines), "{with}");
    assert!(with.contains("  - {key: status, type: select, options: [Todo, Doing, Done]}\n"));

    // Taken away again, the file is as it was but for the one line.
    k.set_tag_properties(&Actor::Human, "trip", &props[..2], NOW)
        .unwrap();
    assert!(
        fs::read_to_string(&file)
            .unwrap()
            .contains("hint: Where to")
    );
}

/// A kanban drag updates the file and commits; views persist in the tag
/// YAML.
#[test]
fn a_kanban_move_is_one_commit_of_the_note_and_the_board_stays_in_the_yaml() {
    let (t, k) = open();
    let card = "inbox/look-at-json-canvas-spec.md";
    // The board, as the view bar saves it: grouped by status, coloured by priority.
    let views =
        [json!({"name": "Board", "type": "kanban", "group_by": "status", "color_by": "priority"})];
    k.set_tag_views(&Actor::Human, "task", &views, NOW).unwrap();
    k.commit_edits().unwrap();
    let yaml = fs::read_to_string(t.vault.root().join("tags/task.yaml")).unwrap();
    assert!(
        yaml.contains("  - {name: Board, type: kanban, group_by: status, color_by: priority}\n"),
        "{yaml}"
    );

    // Dragging the card from Todo to Doing: the board sends one property.
    let before = k.log(None, 500).unwrap().len();
    let mut change = serde_json::Map::new();
    change.insert("status".into(), json!("doing"));
    let note = k.update_props(&Actor::Human, card, &change, NOW).unwrap();
    assert!(
        note.text.contains("props:\n  status: Doing\n"),
        "{}",
        note.text
    );
    assert_eq!(
        fs::read_to_string(t.vault.root().join(card)).unwrap(),
        note.text
    );
    let log = k.log(None, 500).unwrap();
    assert_eq!(log.len(), before + 1, "one commit, at once");
    let changed = k.commit_changes(&log[0].id).unwrap();
    assert_eq!(
        changed.iter().map(|c| c.path.as_str()).collect::<Vec<_>>(),
        [card]
    );

    // A fresh engine on the same folder still has the board.
    drop(k);
    let again = Kasten::open(t.vault.root()).unwrap();
    let task = again
        .tag_schemas()
        .unwrap()
        .into_iter()
        .find(|s| s.name == "task")
        .unwrap();
    assert_eq!(task.views, views);
}
