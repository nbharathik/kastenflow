//! A plan with nonsense in it is refused part by part, each with its reason,
//! and the rest of it stands.

use std::fs;

use kasten_core::Kasten;
use kasten_core::plan::{Checked, MAX_CHANGES};
use serde_json::{Value, json};

use crate::change_sets::snapshot;
use crate::plan_apply::{PROJECT, at, check, everything, garden, page, plan, ready};

/// Why the change `id` is refused; empty when it stands.
fn why(checked: &Checked, id: &str) -> String {
    let stand = checked.stands.iter().find(|s| s.id == id).unwrap();
    stand.refused.clone().unwrap_or_default()
}

/// Checks `changes` and that each is refused with words that hold what is
/// beside it; "" for one that stands.
fn told(k: &Kasten, changes: Value, wanted: &[&str]) -> Checked {
    let checked = check(k, changes);
    assert_eq!(checked.stands.len(), wanted.len());
    for (stand, words) in checked.stands.iter().zip(wanted) {
        let why = stand.refused.clone().unwrap_or_default();
        assert!(
            why.contains(words) && why.is_empty() == words.is_empty(),
            "{}: “{why}” and not “{words}”",
            stand.id
        );
    }
    checked
}

#[test]
fn a_plan_that_makes_sense_stands_and_checking_writes_nothing() {
    let (t, k, _) = garden();
    let before = snapshot(t.vault.root());
    let checked = check(&k, everything());
    assert!(
        checked.stands.iter().all(|s| s.refused.is_none()),
        "{checked:#?}"
    );
    let nest = checked.stands.iter().find(|s| s.id == "nest").unwrap();
    assert_eq!(nest.needs, ["hub"]);
    assert!(checked.plan.seen.contains_key(&at("empty")));
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn pages_that_are_not_there_or_not_in_the_project() {
    let (_t, k, _) = garden();
    told(
        &k,
        json!([
            {"do": "trash", "path": at("ghost")},
            {"do": "tag", "path": "library/welcome-to-kasten.md", "add": ["x"]},
            {"do": "link", "path": at("seeds"), "to": "library/welcome-to-kasten.md"},
            {"do": "nest", "path": at("seeds"), "parent": at("ghost")},
            {"do": "merge", "into": at("seeds"), "from": ["library/welcome-to-kasten.md"]},
            {"do": "trash", "path": "projects/garden/_project.md"},
            {"do": "move", "path": at("shed"), "project": "nowhere"},
            {"do": "nest", "path": at("shed"), "parent": "new:nothing"},
            {"do": "trash", "path": "../outside.md"}
        ]),
        &[
            "no page",
            "not in this project",
            "",
            "no page",
            "not in this project",
            "own page",
            "nowhere",
            "nothing",
            "no page",
        ],
    );
    assert!(k.check_plan(&Default::default()).is_err(), "no project");
}

#[test]
fn two_moves_of_one_page_and_two_names() {
    let (_t, k, _) = garden();
    let checked = told(
        &k,
        json!([
            {"id": "a", "do": "move", "path": at("seeds"), "project": null},
            {"id": "b", "do": "nest", "path": at("seeds"), "parent": at("tools")},
            {"id": "c", "do": "merge", "into": at("tools"), "from": [at("seeds")]},
            {"id": "d", "do": "trash", "path": at("seeds")},
            {"id": "e", "do": "rename", "path": at("tools"), "title": "One"},
            {"id": "f", "do": "rename", "path": at("tools"), "title": "Two"},
            {"id": "g", "do": "tag", "path": at("tools"), "add": ["x"]}
        ]),
        &["", "already", "already", "already", "", "already", ""],
    );
    // A refused change does not stand in the way of the next one.
    assert_eq!(why(&checked, "a"), "");
    told(
        &k,
        json!([
            {"do": "move", "path": at("seeds"), "project": "nowhere"},
            {"do": "nest", "path": at("seeds"), "parent": at("tools")}
        ]),
        &["nowhere", ""],
    );
}

#[test]
fn loops_of_nests_also_through_several_changes() {
    let (t, k, _) = garden();
    told(
        &k,
        json!([
            {"do": "nest", "path": at("tools"), "parent": at("shed")},
            {"do": "nest", "path": at("seeds"), "parent": at("seeds")}
        ]),
        &["inside itself", "inside itself"],
    );
    told(
        &k,
        json!([
            {"do": "nest", "path": at("seeds"), "parent": at("watering")},
            {"do": "nest", "path": at("watering"), "parent": at("empty")},
            {"do": "nest", "path": at("empty"), "parent": at("seeds")}
        ]),
        &["", "", "inside itself"],
    );
    told(
        &k,
        json!([
            {"id": "a", "do": "new_page", "title": "A", "parent": "new:b"},
            {"id": "b", "do": "new_page", "title": "B", "parent": "new:a"},
            {"id": "c", "do": "new_page", "title": "C", "parent": at("empty")},
            {"id": "d", "do": "nest", "path": at("empty"), "parent": "new:c"}
        ]),
        &["B", "inside itself", "", "inside itself"],
    );
    // Turning a page and its sub-page round is no loop: one needs the other.
    let turned = json!([
        {"id": "a", "do": "nest", "path": at("tools"), "parent": at("shed")},
        {"id": "b", "do": "nest", "path": at("shed")}
    ]);
    let checked = told(&k, turned.clone(), &["", ""]);
    assert_eq!(checked.stands[0].needs, ["b"]);
    let done = crate::plan_apply::apply(&k, turned, &["a", "b"]);
    assert_eq!(done.made.len(), 2);
    let tools = fs::read_to_string(t.vault.root().join(at("tools"))).unwrap();
    assert!(tools.contains("parent: SHED"), "{tools}");
}

#[test]
fn a_page_that_goes_takes_nothing_with_it() {
    let (_t, k, _) = garden();
    told(
        &k,
        json!([
            {"do": "merge", "into": at("seeds"), "from": [at("seeds")]},
            {"do": "merge", "into": at("empty"), "from": [at("seeds-copy")]},
            {"do": "trash", "path": at("empty")},
            {"do": "nest", "path": at("watering"), "parent": at("empty")},
            {"do": "trash", "path": at("tools")},
            {"do": "link", "path": at("todo"), "to": at("empty")}
        ]),
        &[
            "itself",
            "goes to the trash",
            "",
            "goes to the trash",
            "It has a sub-page",
            "goes to the trash",
        ],
    );
    // With its sub-page out of the way it can go, and needs that change.
    let checked = told(
        &k,
        json!([
            {"id": "bin", "do": "trash", "path": at("tools")},
            {"id": "out", "do": "nest", "path": at("shed"), "parent": at("seeds")}
        ]),
        &["", ""],
    );
    assert_eq!(checked.stands[0].needs, ["out"]);
}

#[test]
fn locked_pages_and_pages_kept_from_ai_are_left_alone_and_counted() {
    let (t, k, _) = garden();
    page(
        &t,
        "vault",
        "Vault",
        "locked: true\n",
        "See [[Watering]].\n",
    );
    let hidden = t.vault.root().join("projects/garden/pages/.own");
    fs::create_dir_all(&hidden).unwrap();
    fs::write(hidden.join("diary.md"), "---\ntitle: Diary\n---\nMine.\n").unwrap();
    ready(&k);
    let checked = told(
        &k,
        json!([
            {"do": "tag", "path": at("vault"), "add": ["x"]},
            {"do": "nest", "path": at("seeds"), "parent": at("vault")},
            {"do": "rename", "path": at("watering"), "title": "Water"},
            {"do": "link", "path": at("seeds"), "to": at("vault")},
            {"do": "trash", "path": "projects/garden/pages/.own/diary.md"},
            {"do": "link", "path": at("seeds"), "to": "projects/garden/pages/.own/diary.md"}
        ]),
        &[
            "locked",
            "locked",
            "locked",
            "",
            "is kept from AI",
            "is kept from AI",
        ],
    );
    assert_eq!(checked.locked, 1);
    let said = serde_json::to_string(&checked.stands).unwrap();
    assert!(!said.contains("Diary") && !said.contains("diary"), "{said}");
}

#[test]
fn needs_that_nobody_knows_and_what_cannot_be_made_with_them() {
    let (_t, k, _) = garden();
    told(
        &k,
        json!([
            {"id": "a", "do": "trash", "path": at("empty"), "needs": ["zz"]},
            {"id": "b", "do": "tag", "path": at("seeds"), "add": ["x"], "needs": ["a"]},
            {"id": "c", "do": "tag", "path": at("tools"), "add": ["x"], "needs": ["d"]},
            {"id": "d", "do": "tag", "path": at("todo"), "add": ["x"]}
        ]),
        &["zz", "Empty", "", ""],
    );
}

#[test]
fn names_layouts_and_words_that_cannot_be() {
    let (_t, k, _) = garden();
    told(
        &k,
        json!([
            {"do": "rename", "path": at("seeds"), "title": "  "},
            {"do": "rename", "path": at("tools"), "title": "a [b]"},
            {"do": "new_page", "title": ""},
            {"do": "layout", "path": at("seeds"), "layout": "smart"},
            {"do": "layout", "path": at("tools"), "layout": "sideways"},
            {"do": "tag", "path": at("tools")},
            {"do": "split", "path": at("seeds"), "level": 2},
            {"do": "link", "path": at("seeds"), "to": at("tools"), "words": "carrots"},
            {"do": "fix_link", "path": at("notes-2"), "target": "Nobody", "to": at("tools")},
            {"do": "fix_link", "path": at("todo"), "target": "Seeds", "to": at("tools")},
            {"do": "lift_tasks", "path": at("todo"), "tasks": ["Sell pots"], "into": at("seeds")}
        ]),
        &[
            "title",
            "title",
            "title",
            "smart",
            "layout",
            "tag",
            "heading",
            "carrots",
            "Nobody",
            "already",
            "Sell pots",
        ],
    );
}

#[test]
fn a_plan_too_long_or_for_no_project_is_refused_whole_and_ids_are_made_unique() {
    let (_t, k, _) = garden();
    let one = json!({"do": "tag", "path": at("seeds"), "add": ["x"]});
    let many = plan(Value::Array(vec![one.clone(); MAX_CHANGES + 1]));
    assert!(k.check_plan(&many).is_err());
    let mut elsewhere = plan(json!([]));
    elsewhere.project = "nowhere".into();
    assert!(k.check_plan(&elsewhere).is_err());
    elsewhere.project = format!("../projects/{PROJECT}");
    assert!(k.check_plan(&elsewhere).is_err());
    let mut twin = one.clone();
    twin["id"] = json!("c1");
    let checked = check(&k, json!([one, twin.clone(), twin]));
    let mut ids: Vec<&str> = checked.stands.iter().map(|s| s.id.as_str()).collect();
    ids.sort_unstable();
    ids.dedup();
    assert_eq!(ids.len(), 3);
    assert_eq!(k.check_plan(&checked.plan).unwrap(), checked);
}
