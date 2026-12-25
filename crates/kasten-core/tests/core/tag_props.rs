//! Changing a tag's properties with nothing lost: a new name for a property or
//! an option reaches every note and every file that names it, a new type keeps
//! what it can and says what it cannot, and Undo takes it all back.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use crate::common;

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;
use kasten_core::tag_props::{PropertyChange, RenamedOption, RenamedProperty};
use serde_json::{Value, json};

const TAG: &str = "# Films I want to see\r\nname: film\r\nproperties:\r\n  - {key: status, type: select, options: [Todo, Seen], mine: 1} # by hand\r\n  - {key: stars, type: number}\r\n  - {key: again, type: formula, formula: \"if_empty( status, \\\"status?\\\")\"}\r\nviews:\r\n  - {name: Board, type: kanban, group_by: status, color_by: status}\r\n  # mine\r\n  - {name: All, type: table, columns: [status, stars], filter: [{key: status, op: is, value: Todo}], sort: [{key: status, dir: asc}], calcs: {status: count}, widths: {status: 90}}\r\n";

const FILES: [(&str, &str); 7] = [
    ("tags/film.yaml", TAG),
    (
        "library/heat.md",
        "---\r\nid: HEAT\r\ntitle: Heat\r\ntags: [film]\r\nupdated: 2026-01-01\r\nprops:\r\n  # said by Ana\r\n  status:  Todo   # soon\r\n  stars: many\r\n  other: status\r\n---\r\nstatus: Todo\r\n",
    ),
    (
        "library/ran.md",
        "---\nid: RAN\ntitle: Ran\ntags: [Film]\nprops: {status: Seen, stars: 5}\n---\nBody\n",
    ),
    (
        "library/solaris.md",
        "---\ntitle: Solaris\ntags: [film]\nprops:\n  status: Seen\n  state: USSR\n---\nBody\n",
    ),
    (
        "library/trailer.md",
        "---\ntitle: Trailer\ntags: [clip-note]\nprops:\n  status: Todo\n---\nNot a film\n",
    ),
    (
        "views/films.yaml",
        "format: 1\nname: Films\n# mine\nquery: \"#film ana\"\nfilter:\n  - {key: status, op: is, value: Todo}\nsort:\n  - {key: stars, dir: desc}\n",
    ),
    (
        "tags/night.yaml",
        "name: night\nproperties:\n  - {key: films, type: relation}\n  - {key: stars, type: formula, formula: \"sum(films.stars)\"}\n",
    ),
];

fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    for (path, text) in FILES {
        let file = t.vault.root().join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn read(t: &common::TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap()
}

/// Every file of the vault but the app's own.
fn all(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(dir: &Path, root: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            let rel = path
                .strip_prefix(root)
                .unwrap()
                .to_string_lossy()
                .into_owned();
            if rel.starts_with(".git") || rel.starts_with(".kasten") {
                continue;
            }
            if path.is_dir() {
                walk(&path, root, out);
            } else {
                out.insert(rel, fs::read(&path).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, root, &mut out);
    out
}

fn renamed(from: &str, to: &str) -> RenamedProperty {
    RenamedProperty {
        from: from.to_owned(),
        to: to.to_owned(),
    }
}

/// `status` called `state` and its option Todo called "To do".
fn new_names() -> PropertyChange {
    PropertyChange {
        properties: vec![
            json!({"key": "state", "type": "select", "options": ["To do", "Seen"]}),
            json!({"key": "stars", "type": "number", "options": []}),
            json!({"key": "again", "type": "formula", "options": [], "formula": "if_empty( status, \"status?\")"}),
        ],
        renamed: vec![renamed("status", "state")],
        options: vec![RenamedOption {
            key: "state".to_owned(),
            from: "Todo".to_owned(),
            to: "To do".to_owned(),
        }],
    }
}

#[test]
fn a_new_name_reaches_every_note_and_file_and_changes_nothing_else() {
    let (t, k) = open();
    let before = all(t.vault.root());
    let change = new_names();
    let plan = k.plan_tag_properties("film", &change).unwrap();
    assert_eq!(all(t.vault.root()), before, "a plan writes nothing");
    assert_eq!((plan.notes, plan.views, plan.formulas), (2, 2, 1));
    assert_eq!(plan.collections, ["Films"]);
    let state = &plan.properties[0];
    assert_eq!(
        (state.key.as_str(), state.changed, state.notes),
        ("state", 2, 3)
    );
    assert_eq!(state.was.as_deref(), Some("status"));
    assert_eq!(
        state.clashes,
        ["Solaris"],
        "a state it has already is not lost"
    );

    let done = k
        .change_tag_properties(&Actor::Human, "film", &change, NOW)
        .unwrap();
    assert_eq!(
        (done.notes, &done.properties),
        (plan.notes, &plan.properties)
    );
    assert_eq!(done.schema, plan.schema);

    assert_eq!(
        read(&t, "library/heat.md"),
        FILES[1]
            .1
            .replace("  status:  Todo   #", "  state: To do   #")
    );
    assert_eq!(
        read(&t, "library/ran.md"),
        FILES[2].1.replace("{status", "{state")
    );
    assert_eq!(read(&t, "library/solaris.md"), FILES[3].1);
    assert_eq!(read(&t, "library/trailer.md"), FILES[4].1);
    let tag = TAG
        .replace(
            "{key: status, type: select, options: [Todo, Seen], mine: 1}",
            "{key: state, type: select, options: [To do, Seen], mine: 1}",
        )
        .replace("if_empty( status,", "if_empty( state,")
        .replace(
            "group_by: status, color_by: status",
            "group_by: state, color_by: state",
        )
        .replace("[status, stars]", "[state, stars]")
        .replace(
            "key: status, op: is, value: Todo",
            "key: state, op: is, value: To do",
        )
        .replace("{key: status, dir", "{key: state, dir")
        .replace(
            "{status: count}, widths: {status: 90}",
            "{state: count}, widths: {state: 90}",
        );
    assert_eq!(read(&t, "tags/film.yaml"), tag);
    assert_eq!(
        read(&t, "views/films.yaml"),
        FILES[5].1.replace(
            "key: status, op: is, value: Todo",
            "key: state, op: is, value: To do"
        )
    );

    let log = k.log(None, 1).unwrap();
    assert_eq!(
        log[0].summary,
        "properties: #film, status → state (2 notes)"
    );
    assert_eq!(done.commit.as_deref(), Some(log[0].id.as_str()));
    k.undo_commit(&log[0].id, NOW).unwrap();
    assert_eq!(all(t.vault.root()), before, "one undo takes it all back");
}

#[test]
fn a_number_other_tags_add_up_is_followed_and_a_name_a_formula_cannot_say_is_refused() {
    let (t, k) = open();
    let mut change = PropertyChange {
        properties: vec![
            json!({"key": "status", "type": "select", "options": ["Todo", "Seen"]}),
            json!({"key": "rating", "type": "number"}),
            json!({"key": "again", "type": "formula", "formula": "count(rating)"}),
        ],
        renamed: vec![renamed("stars", "rating")],
        options: vec![],
    };
    k.change_tag_properties(&Actor::Human, "film", &change, NOW)
        .unwrap();
    assert!(read(&t, "tags/night.yaml").contains("sum(films.rating)"));

    let before = all(t.vault.root());
    change.properties[1] = json!({"key": "my rating", "type": "number"});
    change.renamed = vec![renamed("rating", "my rating")];
    let refused = k.change_tag_properties(&Actor::Human, "film", &change, NOW);
    assert!(
        refused
            .unwrap_err()
            .to_string()
            .contains("“again” works with “rating”")
    );
    assert_eq!(all(t.vault.root()), before);
}

#[test]
fn a_new_type_keeps_what_it_can_and_names_what_it_cannot() {
    let (t, k) = open();
    let change = PropertyChange {
        properties: vec![
            json!({"key": "status", "type": "multi_select", "options": ["Todo", "Seen"]}),
            json!({"key": "stars", "type": "select", "options": []}),
        ],
        ..PropertyChange::default()
    };
    let done = k
        .change_tag_properties(&Actor::Human, "film", &change, NOW)
        .unwrap();
    let find = |key: &str| done.properties.iter().find(|p| p.key == key).unwrap();
    assert_eq!(find("stars").added_options, ["many", "5"]);
    assert!(find("again").removed);
    assert!(read(&t, "library/heat.md").contains("  status: [Todo]   # soon\r\n"));
    assert!(read(&t, "library/ran.md").contains("stars: \"5\"\n"));

    // Back to a number: "many" is none, so it stays and is named.
    let change = PropertyChange {
        properties: vec![
            json!({"key": "status", "type": "multi_select", "options": ["Todo"]}),
            json!({"key": "stars", "type": "number"}),
        ],
        ..PropertyChange::default()
    };
    let plan = k.plan_tag_properties("film", &change).unwrap();
    let stars = plan.properties.iter().find(|p| p.key == "stars").unwrap();
    assert_eq!((stars.changed, stars.unfit), (1, 1));
    assert_eq!(stars.examples[0].value, Value::from("many"));
    let status = plan.properties.iter().find(|p| p.key == "status").unwrap();
    assert_eq!(status.gone_options[0].name, "Seen");
    assert_eq!(status.gone_options[0].notes, 2);
    k.change_tag_properties(&Actor::Human, "film", &change, NOW)
        .unwrap();
    assert!(read(&t, "library/heat.md").contains("  stars: many\r\n"));
    assert!(read(&t, "library/ran.md").contains("stars: 5\n"));
}

#[test]
fn a_note_of_two_tags_keeps_the_old_name_the_other_tag_gives() {
    let (t, k) = open();
    fs::write(
        t.vault.root().join("tags/clip-note.yaml"),
        "name: clip-note\nproperties:\n  - {key: status, type: text}\n",
    )
    .unwrap();
    let both = "---\ntitle: Both\ntags: [film, clip-note]\nprops:\n  status: Seen\n---\n";
    fs::write(t.vault.root().join("library/both.md"), both).unwrap();
    let done = k
        .change_tag_properties(&Actor::Human, "film", &new_names(), NOW)
        .unwrap();
    assert_eq!(done.properties[0].shared, 1);
    assert_eq!(
        read(&t, "library/both.md"),
        both.replace("  status: Seen\n", "  status: Seen\n  state: Seen\n")
    );
}

#[test]
fn an_agent_and_a_change_out_of_date_are_refused() {
    let (t, k) = open();
    let before = all(t.vault.root());
    let mut change = new_names();
    change.renamed = vec![renamed("gone", "state")];
    assert!(
        k.change_tag_properties(&Actor::Human, "film", &change, NOW)
            .is_err()
    );
    assert_eq!(all(t.vault.root()), before);
}
