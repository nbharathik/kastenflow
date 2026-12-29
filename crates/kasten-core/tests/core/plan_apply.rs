//! Applying a plan for a project: only what was ticked is made, all of it or
//! none, as one commit that one undo takes back to the byte.

use std::fs;

use kasten_core::Kasten;
use kasten_core::agent::Session;
use kasten_core::history::Actor;
use kasten_core::plan::{Applied, Checked, Plan};
use serde_json::{Value, json};

use crate::batch_person::commits;
use crate::change_sets::{open, snapshot};
use crate::common::{NOW, TempVault};

pub const PROJECT: &str = "garden";

pub fn at(name: &str) -> String {
    format!("projects/{PROJECT}/pages/{name}.md")
}

/// Writes a page of the project as its bytes are to be; `more` goes into the header.
pub fn page(t: &TempVault, name: &str, title: &str, more: &str, body: &str) {
    let id = name.replace('-', "").to_uppercase();
    let text =
        format!("---\nid: {id}\ntitle: {title}\ntype: page\nx-own: [1,  2]\n{more}---\n{body}");
    let file = t.vault.root().join(at(name));
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

pub fn text(t: &TempVault, path: &str) -> String {
    fs::read_to_string(t.vault.root().join(path)).unwrap()
}

/// A project with pages to put in order.
pub fn garden() -> (TempVault, Kasten, Session) {
    let (t, k, s) = open();
    let root = t.vault.root();
    fs::create_dir_all(root.join("projects/garden/pages")).unwrap();
    fs::write(
        root.join("projects/garden/_project.md"),
        "---\nid: GARDEN\ntitle: Garden\ntype: project\n---\nSee [[Seeds]] and [[Notes 2]].\n",
    )
    .unwrap();
    page(&t, "seeds", "Seeds", "", "Beans and peas.\n");
    page(
        &t,
        "seeds-copy",
        "Seeds again",
        "tags: [spring]\n",
        "Beans  and more.\n",
    );
    page(
        &t,
        "notes-2",
        "Notes 2",
        "",
        "The watering plan is in [[Watring]].\n",
    );
    page(
        &t,
        "watering",
        "Watering",
        "",
        "Lead.\n\n## Morning\n\nEarly.\n\n## Evening\n\nLate, see [[Seeds]].\n",
    );
    page(&t, "tools", "Tools", "", "A spade.\n");
    page(&t, "shed", "Shed", "parent: TOOLS\n", "Dry.\n");
    page(&t, "empty", "Empty", "", "");
    page(
        &t,
        "todo",
        "Rough",
        "",
        "Words.\n\n- [ ] Buy soil\n  - [ ] ten bags\n- [x] Sell pots\n- [ ] Call [[Seeds|them]]\n\nEnd.\n",
    );
    ready(&k);
    (t, k, s)
}

/// The vault as it is on disk, indexed and in History.
pub fn ready(k: &Kasten) {
    k.reindex().unwrap();
    k.commit_external().unwrap();
}

pub fn plan(changes: Value) -> Plan {
    serde_json::from_value(json!({ "project": PROJECT, "changes": changes })).unwrap()
}

pub fn check(k: &Kasten, changes: Value) -> Checked {
    k.check_plan(&plan(changes)).unwrap()
}

pub fn ids(names: &[&str]) -> Vec<String> {
    names.iter().map(|n| (*n).to_owned()).collect()
}

/// Checks the changes and applies those ticked, as the person.
pub fn apply(k: &Kasten, changes: Value, ticked: &[&str]) -> Applied {
    let checked = check(k, changes);
    for stand in &checked.stands {
        assert_eq!(stand.refused, None, "{stand:?}");
    }
    k.apply_plan(&Actor::Human, &checked.plan, &ids(ticked), NOW)
        .unwrap()
}

/// One change of every kind.
pub fn everything() -> Value {
    json!([
        {"id": "hub", "do": "new_page", "title": "Basics", "body": "Start here."},
        {"id": "nest", "do": "nest", "path": at("seeds"), "parent": "new:hub"},
        {"id": "out", "do": "nest", "path": at("shed")},
        {"id": "away", "do": "move", "path": at("tools"), "project": null},
        {"id": "name", "do": "rename", "path": at("todo"), "title": "Errands"},
        {"id": "tag", "do": "tag", "path": at("watering"), "add": ["water"]},
        {"id": "join", "do": "merge", "into": at("seeds"), "from": [at("seeds-copy")]},
        {"id": "cut", "do": "split", "path": at("watering"), "level": 2},
        {"id": "bin", "do": "trash", "path": at("empty")},
        {"id": "link", "do": "link", "path": at("watering"), "to": at("seeds"), "words": "Lead"},
        {"id": "fix", "do": "fix_link", "path": at("notes-2"), "target": "Watring", "to": at("watering")},
        {"id": "lift", "do": "lift_tasks", "path": at("todo"), "tasks": ["Buy soil"], "into": "new:hub"},
        {"id": "look", "do": "layout", "path": at("seeds"), "layout": "sections"}
    ])
}

const ALL: [&str; 13] = [
    "hub", "nest", "out", "away", "name", "tag", "join", "cut", "bin", "link", "fix", "lift",
    "look",
];

#[test]
fn only_what_was_ticked_is_made() {
    let (t, k, _) = garden();
    let before = snapshot(t.vault.root());
    let done = apply(&k, everything(), &["tag", "bin"]);
    assert_eq!(done.made, ids(&["tag", "bin"]));
    assert!(done.left.is_empty(), "{:?}", done.left);
    assert_eq!(done.trashed.len(), 1);
    assert_eq!(done.trashed[0].title, "Empty");
    assert_eq!(done.trashed[0].path, at("empty"));
    let after = snapshot(t.vault.root());
    let changed: Vec<&String> = before
        .iter()
        .filter(|(path, bytes)| after.get(*path) != Some(*bytes))
        .map(|(path, _)| path)
        .collect();
    assert_eq!(changed, [&at("empty"), &at("watering")]);
    assert_eq!(after.len(), before.len(), "the empty page is in the trash");
}

#[test]
fn every_kind_of_change_is_made_as_one_commit_and_one_undo_restores_every_byte() {
    let (t, k, _) = garden();
    let before = snapshot(t.vault.root());
    let count = commits(&k);
    let done = apply(&k, everything(), &ALL);
    assert_eq!(done.made, ids(&ALL));
    assert_eq!(commits(&k), count + 1);

    let hub = text(&t, &at("basics"));
    assert!(
        hub.contains("Start here.\n\n- [ ] Buy soil\n  - [ ] ten bags\n"),
        "{hub}"
    );
    let seeds = text(&t, &at("seeds"));
    assert!(
        seeds.contains("parent: ") && seeds.contains("layout: sections"),
        "{seeds}"
    );
    assert!(
        seeds.contains("x-own: [1,  2]\n") && seeds.contains("spring"),
        "{seeds}"
    );
    assert!(
        seeds.contains("Beans and peas.\n\n## Seeds again\n\nBeans  and more.\n"),
        "{seeds}"
    );
    assert!(!text(&t, &at("shed")).contains("parent:"));
    assert!(t.vault.root().join("library/tools.md").is_file());
    let errands = text(&t, &at("todo"));
    assert!(errands.contains("title: Errands"), "{errands}");
    assert!(
        errands.ends_with(
            "Words.\n\n- [[Basics]]\n- [x] Sell pots\n- [ ] Call [[Seeds|them]]\n\nEnd.\n"
        ),
        "{errands}"
    );
    let watering = text(&t, &at("watering"));
    assert!(
        watering.ends_with("[[Seeds|Lead]].\n\n[[Morning]]\n\n[[Evening]]\n"),
        "{watering}"
    );
    assert!(text(&t, &at("evening")).contains("Late, see [[Seeds]]."));
    assert!(text(&t, &at("notes-2")).contains("is in [[Watering]]."));

    let undone = k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn a_failure_at_any_step_puts_every_byte_back() {
    let (t, k, _) = garden();
    let before = snapshot(t.vault.root());
    let count = commits(&k);
    let checked = check(&k, everything());
    for steps in [0, 1, 3, 5, 8, 11] {
        k.fail_batch_after(steps);
        let err = k
            .apply_plan(&Actor::Human, &checked.plan, &ids(&ALL), NOW)
            .unwrap_err();
        assert!(err.to_string().contains("Nothing of the plan"), "{err}");
        assert_eq!(snapshot(t.vault.root()), before, "after {steps} steps");
        assert_eq!(commits(&k), count);
    }
    // And the next try, with nothing in the way, makes all of it.
    let done = k
        .apply_plan(&Actor::Human, &checked.plan, &ids(&ALL), NOW)
        .unwrap();
    assert_eq!(done.made.len(), ALL.len());
}

#[test]
fn what_needs_an_unticked_change_is_left_out_and_says_so() {
    let (t, k, _) = garden();
    let done = apply(&k, everything(), &["nest", "lift", "tag"]);
    assert_eq!(done.made, ids(&["tag"]));
    let left: Vec<&str> = done.left.iter().map(|l| l.id.as_str()).collect();
    assert_eq!(left, ["nest", "lift"]);
    assert!(done.left[0].why.contains("Basics"), "{}", done.left[0].why);
    assert!(!text(&t, &at("seeds")).contains("parent"));
    assert!(text(&t, &at("todo")).contains("Buy soil"));
}

#[test]
fn a_page_changed_since_the_plan_was_made_is_not_touched_and_is_named() {
    let (t, k, _) = garden();
    let checked = check(&k, everything());
    let file = t.vault.root().join(at("watering"));
    let typed = text(&t, &at("watering")).replace("Lead.", "Lead, and more.");
    fs::write(&file, &typed).unwrap();
    k.reindex().unwrap();
    let again = k.check_plan(&checked.plan).unwrap();
    let tag = again.stands.iter().find(|s| s.id == "tag").unwrap();
    assert_eq!(tag.changed, [at("watering")]);
    assert_eq!(again.plan.seen, checked.plan.seen, "what was seen stays so");
    let done = k
        .apply_plan(
            &Actor::Human,
            &checked.plan,
            &ids(&["tag", "cut", "bin"]),
            NOW,
        )
        .unwrap();
    assert_eq!(done.made, ids(&["bin"]));
    assert_eq!(done.left.len(), 2);
    assert!(
        done.left[0].why.contains("“Watering” changed"),
        "{:?}",
        done.left
    );
    assert_eq!(fs::read_to_string(file).unwrap(), typed);
}

#[test]
fn a_plan_that_never_saw_a_page_does_not_touch_it() {
    let (t, k, _) = garden();
    let before = snapshot(t.vault.root());
    let raw = plan(json!([{"id": "bin", "do": "trash", "path": at("empty")}]));
    let done = k
        .apply_plan(&Actor::Human, &raw, &ids(&["bin", "nope"]), NOW)
        .unwrap();
    assert!(done.made.is_empty() && done.commit.is_none(), "{done:?}");
    assert_eq!(done.left.len(), 2);
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn nothing_ticked_changes_nothing() {
    let (t, k, _) = garden();
    let before = snapshot(t.vault.root());
    let count = commits(&k);
    let done = apply(&k, everything(), &[]);
    assert!(done.made.is_empty() && done.left.is_empty() && done.commit.is_none());
    assert_eq!((snapshot(t.vault.root()), commits(&k)), (before, count));
}

#[test]
fn merging_splitting_and_renaming_in_one_tree_goes_back_whole() {
    let (t, k, _) = garden();
    page(&t, "beds", "Beds", "parent: WATERING\n", "One bed.\n");
    ready(&k);
    let before = snapshot(t.vault.root());
    // Shed leaves Tools so that Tools can go; Watering is cut, renamed and
    // put inside Seeds with its sub-pages, all named by the paths of now.
    let changes = json!([
        {"id": "join", "do": "merge", "into": at("watering"), "from": [at("tools")]},
        {"id": "deep", "do": "nest", "path": at("shed"), "parent": at("beds")},
        {"id": "cut", "do": "split", "path": at("watering"), "headings": ["Evening"]},
        {"id": "name", "do": "rename", "path": at("watering"), "title": "Water"},
        {"id": "in", "do": "nest", "path": at("watering"), "parent": at("seeds")}
    ]);
    let checked = check(&k, changes.clone());
    assert_eq!(checked.stands[0].needs, ["deep"], "found, not said");
    let all = ["join", "deep", "cut", "name", "in"];
    let done = apply(&k, changes, &all);
    assert_eq!(done.made, ids(&all));
    let water = text(&t, &at("water"));
    assert!(
        water.contains("[[Evening]]") && water.contains("## Tools\n\nA spade."),
        "{water}"
    );
    assert!(text(&t, &at("shed")).contains("parent: BEDS"));
    let undone = k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn a_page_goes_to_the_trash_only_when_every_sub_page_has_a_place() {
    let (t, k, _) = garden();
    page(&t, "rake", "Rake", "parent: TOOLS\n", "Old.\n");
    page(&t, "fork", "Fork", "parent: TOOLS\n", "New.\n");
    ready(&k);
    let before = snapshot(t.vault.root());
    let bin = json!({"id": "bin", "do": "trash", "path": at("tools")});
    let out = json!({"id": "out", "do": "nest", "path": at("shed")});
    let old = json!({"id": "old", "do": "trash", "path": at("rake")});
    let new = json!({"id": "new", "do": "nest", "path": at("fork"), "parent": at("shed")});

    let alone = check(&k, json!([bin]));
    let why = alone.stands[0].refused.as_deref().unwrap();
    assert!(why.starts_with("It has 3 sub-pages"), "{why}");
    let some = check(&k, json!([bin, out, old]));
    let why = some.stands[0].refused.as_deref().unwrap();
    assert!(why.starts_with("It has a sub-page"), "{why}");

    let all = json!([bin, out, old, new]);
    let checked = check(&k, all.clone());
    let mut needs = checked.stands[0].needs.clone();
    needs.sort();
    assert_eq!(needs, ["new", "old", "out"]);
    // One of them unticked: the page stays, the others are made.
    let done = apply(&k, all.clone(), &["bin", "out", "old"]);
    assert_eq!(done.made, ids(&["out", "old"]));
    assert_eq!(done.left[0].id, "bin");
    assert!(t.vault.root().join(at("tools")).is_file());
    k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert_eq!(snapshot(t.vault.root()), before);

    let done = apply(&k, all, &["bin", "out", "old", "new"]);
    let mut gone: Vec<&str> = done.trashed.iter().map(|p| p.title.as_str()).collect();
    gone.sort_unstable();
    assert_eq!(gone, ["Rake", "Tools"], "every page that went is named");
    for stays in ["shed", "fork"] {
        assert!(t.vault.root().join(at(stays)).is_file(), "{stays}");
    }
    k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn sub_pages_of_a_merged_page_never_go_to_the_trash_with_it() {
    let (t, k, _) = garden();
    let join = json!({"id": "join", "do": "merge", "into": at("seeds"), "from": [at("tools")]});
    let out = json!({"id": "out", "do": "nest", "path": at("shed")});
    let alone = check(&k, json!([join]));
    let why = alone.stands[0].refused.as_deref().unwrap();
    assert!(why.contains("“Tools” has a sub-page"), "{why}");
    let both = json!([join, out]);
    assert_eq!(check(&k, both.clone()).stands[0].needs, ["out"]);
    let done = apply(&k, both.clone(), &["join"]);
    assert!(done.made.is_empty(), "{done:?}");
    let done = apply(&k, both, &["join", "out"]);
    assert_eq!(done.trashed.len(), 1);
    assert_eq!(done.trashed[0].title, "Tools");
    assert!(!text(&t, &at("shed")).contains("parent:"));
}

#[test]
fn windows_line_ends_and_unknown_header_keys_stay() {
    let (t, k, _) = garden();
    let crlf = |t: &TempVault, name: &str| {
        let file = t.vault.root().join(at(name));
        let bytes = fs::read_to_string(&file).unwrap().replace('\n', "\r\n");
        fs::write(file, bytes).unwrap();
    };
    for name in ["todo", "seeds", "watering", "empty", "notes-2"] {
        crlf(&t, name);
    }
    ready(&k);
    let before = snapshot(t.vault.root());
    let changes = json!([
        {"id": "lift", "do": "lift_tasks", "path": at("todo"), "tasks": ["Buy soil"], "into": at("empty")},
        {"id": "link", "do": "link", "path": at("seeds"), "to": at("tools")},
        {"id": "fix", "do": "fix_link", "path": at("notes-2"), "target": "watring", "to": at("watering")},
        {"id": "cut", "do": "split", "path": at("watering"), "level": 2},
        {"id": "name", "do": "rename", "path": at("seeds"), "title": "Seed list"}
    ]);
    let done = apply(&k, changes, &["lift", "link", "fix", "cut", "name"]);
    for name in ["todo", "seed-list", "watering", "empty", "notes-2"] {
        let now = text(&t, &at(name));
        assert!(now.contains("x-own: [1,  2]\r\n"), "{now}");
        assert_eq!(
            now.matches('\n').count(),
            now.matches("\r\n").count(),
            "{name}: {now:?}"
        );
    }
    assert!(text(&t, &at("empty")).ends_with("- [ ] Buy soil\r\n  - [ ] ten bags\r\n"));
    let undone = k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    assert_eq!(snapshot(t.vault.root()), before);
}

#[test]
fn a_page_history_does_not_hold_is_left_alone() {
    let (t, k, _) = garden();
    let ignore = t.vault.root().join(".gitignore");
    let list = fs::read_to_string(&ignore).unwrap_or_default();
    fs::write(&ignore, format!("{list}\n/projects/garden/pages/own.md\n")).unwrap();
    page(&t, "own", "Own", "", "Mine alone, see [[Tools]].\n");
    ready(&k);
    let own = text(&t, &at("own"));
    let done = apply(
        &k,
        json!([
            {"id": "tag", "do": "tag", "path": at("own"), "add": ["x"]},
            {"id": "name", "do": "rename", "path": at("tools"), "title": "Spades"},
            {"id": "bin", "do": "trash", "path": at("empty")}
        ]),
        &["tag", "name", "bin"],
    );
    assert_eq!(done.made, ids(&["bin"]));
    assert!(
        done.left.iter().all(|l| l.why.contains("History")),
        "{:?}",
        done.left
    );
    assert_eq!(text(&t, &at("own")), own);
}

#[test]
fn three_hundred_changes_take_seconds() {
    let (t, k, _) = garden();
    for n in 0..300 {
        let body = format!("Page {n}, see [[Sheet {}]].\n", (n + 1) % 300);
        page(&t, &format!("sheet-{n}"), &format!("Sheet {n}"), "", &body);
    }
    ready(&k);
    let before = snapshot(t.vault.root());
    let sheet = |n: usize| at(&format!("sheet-{n}"));
    let mut changes = vec![json!({"do": "new_page", "title": "Hub", "id": "hub"})];
    for n in 0..299 {
        changes.push(match n % 5 {
            0 => json!({"do": "nest", "path": sheet(n), "parent": "new:hub"}),
            1 => json!({"do": "rename", "path": sheet(n), "title": format!("Leaf {n}")}),
            2 => json!({"do": "tag", "path": sheet(n), "add": ["leaf"]}),
            3 => json!({"do": "merge", "into": sheet(n - 1), "from": [sheet(n)]}),
            _ => json!({"do": "trash", "path": sheet(n)}),
        });
    }
    let checked = check(&k, Value::Array(changes));
    let all: Vec<String> = checked.stands.iter().map(|s| s.id.clone()).collect();
    let start = std::time::Instant::now();
    let done = k
        .apply_plan(&Actor::Human, &checked.plan, &all, NOW)
        .unwrap();
    let took = start.elapsed();
    assert_eq!(done.made.len(), 300, "{:?}", done.left);
    println!("300 changes took {took:?}");
    assert!(took.as_secs() < 60, "{took:?}");
    let undone = k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert!(undone.conflict.is_none(), "{undone:?}");
    assert_eq!(snapshot(t.vault.root()), before);
}
