//! Animations: the file as `fixtures/animations/cases.json` describes it (the
//! app's own reader is held to the same cases), and every op with its one
//! entry in history, its undo, and what happens when something is in the way.

use std::fs;
use std::path::PathBuf;

use serde_json::{Map, Value, json};

use crate::common::{NOW, TempVault, dev_vault};
use kasten_core::Kasten;
use kasten_core::animation::{self, AnimationEdit, NewAnimation};
use kasten_core::history::Actor;

const ME: &Actor = &Actor::Human;

fn folder() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/animations")
}

fn file(name: &str) -> String {
    fs::read_to_string(folder().join(name)).unwrap()
}

fn cases(kind: &str) -> Vec<Value> {
    let all: Value = serde_json::from_str(&file("cases.json")).unwrap();
    let cases = all[kind].as_array().unwrap().clone();
    assert!(!cases.is_empty(), "{kind}");
    cases
}

fn text<'a>(case: &'a Value, key: &str) -> &'a str {
    case[key].as_str().unwrap()
}

fn change(case: &Value) -> AnimationEdit {
    serde_json::from_value(case["edit"].clone()).unwrap()
}

fn open() -> (TempVault, Kasten) {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn ball(title: &str) -> NewAnimation {
    let settings: Map<String, Value> = json!({ "title": title }).as_object().unwrap().clone();
    NewAnimation {
        settings,
        code: "play(create(circle()));".into(),
        still: None,
    }
}

fn code(words: &str) -> AnimationEdit {
    AnimationEdit {
        code: Some(words.into()),
        ..AnimationEdit::default()
    }
}

#[test]
fn a_new_file_is_written_as_the_app_writes_it() {
    for case in cases("new") {
        let new = NewAnimation {
            settings: case["settings"].as_object().unwrap().clone(),
            code: text(&case, "code").into(),
            still: case["still"].as_str().map(str::to_owned),
        };
        let expected = file(text(&case, "gives"));
        assert_eq!(animation::write(&new).unwrap(), expected, "{case}");
    }
}

#[test]
fn a_file_is_read_whole_with_the_settings_nobody_knows() {
    for case in cases("read") {
        let read = animation::read(&file(text(&case, "file"))).unwrap();
        assert_eq!(read.code, text(&case, "code"));
        assert_eq!(read.still, text(&case, "still"));
        assert_eq!(Value::Object(read.settings), case["settings"]);
        assert_eq!(
            json!([read.width, read.height]),
            json!([case["width"], case["height"]])
        );
    }
}

#[test]
fn where_a_table_was_read_does_not_change_what_a_still_is_drawn_from() {
    let read = animation::read(&file("from-page.animation.svg")).unwrap();
    assert!(read.is_drawn());
    assert_eq!(read.inputs()[0].from.as_ref().unwrap()["kind"], "table");
    // A kind of source nobody knows is kept, and its input still counts.
    assert_eq!(read.inputs().len(), 3);
}

#[test]
fn a_change_rewrites_its_own_part_and_no_other_byte() {
    for case in cases("edits") {
        let edited = animation::edit(&file(text(&case, "file")), &change(&case)).unwrap();
        assert_eq!(edited, file(text(&case, "gives")), "{}", case["name"]);
    }
}

#[test]
fn broken_and_hostile_files_and_changes_are_refused() {
    for name in cases("refused") {
        let name = name.as_str().unwrap();
        assert!(animation::read(&file(name)).is_err(), "{name}");
    }
    for case in cases("refusedEdits") {
        let before = file(text(&case, "file"));
        assert!(
            animation::edit(&before, &change(&case)).is_err(),
            "{}",
            case["name"]
        );
    }
    let long = code(&"x".repeat(animation::limits::CODE + 1));
    assert!(animation::edit(&file("ball.animation.svg"), &long).is_err());
}

#[test]
fn a_still_keeps_only_what_a_drawing_needs() {
    for case in cases("stills") {
        let edit = AnimationEdit {
            still: Some(text(&case, "still").into()),
            ..AnimationEdit::default()
        };
        let edited = animation::edit(&file("ball.animation.svg"), &edit).unwrap();
        // An element without content may be written with one tag or with two.
        let one = |s: &str| s.replace("></rect>", "/>");
        assert_eq!(
            one(&animation::read(&edited).unwrap().still),
            one(text(&case, "gives"))
        );
    }
}

#[test]
fn the_ready_examples_are_read_and_written_byte_for_byte() {
    let gallery = folder().join("../../packages/animation/gallery");
    let mut seen = 0;
    for entry in fs::read_dir(gallery).unwrap().flatten() {
        let path = entry.path();
        let name = path.display().to_string();
        if !animation::is_path(&name) {
            continue;
        }
        let before = fs::read_to_string(&path).unwrap();
        let read = animation::read(&before).unwrap();
        assert!(read.is_drawn(), "{name}");
        let again = NewAnimation {
            settings: read.settings,
            code: read.code,
            still: Some(read.still),
        };
        assert!(animation::write(&again).unwrap() == before, "{name}");
        seen += 1;
    }
    assert!(seen >= 16);
}

#[test]
fn an_animation_is_made_changed_and_undone_one_entry_at_a_time() {
    let (t, k) = open();
    let made = k.create_animation(ME, &ball("A ball"), NOW).unwrap();
    assert_eq!(made.path, "assets/a-ball.animation.svg");
    assert_eq!(k.animations().len(), 1);
    assert_eq!(k.asset(&made.path).unwrap().width, Some(960));
    // The same name again is another file, never the first one changed.
    let mut other = ball("A ball");
    other.code.push(' ');
    let second = k.create_animation(ME, &other, NOW).unwrap();
    assert_eq!(second.path, "assets/a-ball-2.animation.svg");

    let edited = k
        .edit_animation(ME, &made.path, &code("wait(2);"), Some(&made.hash), NOW)
        .unwrap();
    assert!(edited.text.contains("wait(2);") && !edited.text.contains("circle()"));
    let log = k.log(None, 1).unwrap();
    assert_eq!(
        log[0].message.lines().next(),
        Some("animation: edit A ball")
    );
    // The sidecar speaks of the file as it is now.
    let info = k.asset(&made.path).unwrap();
    assert_eq!(info.bytes, edited.text.len() as u64);
    assert!(info.described);

    k.undo_commit(&log[0].id, NOW).unwrap();
    assert_eq!(k.animation(&made.path).unwrap().text, made.text);
    assert_eq!(
        k.verify()
            .unwrap()
            .problems
            .iter()
            .filter(|p| p.kind == "animation")
            .count(),
        0
    );
    drop(t);
}

#[test]
fn a_change_made_on_an_old_reading_loses_nothing() {
    let (_t, k) = open();
    let made = k.create_animation(ME, &ball("A ball"), NOW).unwrap();
    k.edit_animation(ME, &made.path, &code("first();"), Some(&made.hash), NOW)
        .unwrap();
    let late = k.edit_animation(ME, &made.path, &code("second();"), Some(&made.hash), NOW);
    assert!(late.is_err());
    assert!(k.animation(&made.path).unwrap().text.contains("first();"));
}

#[test]
fn a_change_that_is_refused_leaves_the_file_and_its_history_alone() {
    let (_t, k) = open();
    let made = k.create_animation(ME, &ball("A ball"), NOW).unwrap();
    let entries = k.log(None, 50).unwrap().len();
    assert!(
        k.edit_animation(ME, &made.path, &code("\u{7}"), None, NOW)
            .is_err()
    );
    // A change to what it already is makes no entry either.
    k.edit_animation(ME, &made.path, &code("play(create(circle()));"), None, NOW)
        .unwrap();
    assert_eq!(k.animation(&made.path).unwrap(), made);
    assert_eq!(k.log(None, 50).unwrap().len(), entries);
}

#[test]
fn a_new_title_keeps_the_file_where_pages_find_it() {
    let (_t, k) = open();
    let made = k.create_animation(ME, &ball("A ball"), NOW).unwrap();
    let edit = AnimationEdit {
        settings: Some(json!({ "title": "A wheel" }).as_object().unwrap().clone()),
        ..AnimationEdit::default()
    };
    let renamed = k.edit_animation(ME, &made.path, &edit, None, NOW).unwrap();
    assert_eq!(renamed.path, made.path);
    assert_eq!(k.animations()[0].title, "A wheel");
    let log = k.log(None, 1).unwrap();
    assert_eq!(
        log[0].message.lines().next(),
        Some("rename: A ball → A wheel")
    );
}

#[test]
fn the_trash_takes_the_file_with_its_sidecar_and_gives_both_back() {
    let (t, k) = open();
    let made = k.create_animation(ME, &ball("A ball"), NOW).unwrap();
    let card = t
        .vault
        .root()
        .join("assets/.meta/a-ball.animation.svg.json");
    let described = fs::read(&card).unwrap();
    // The way every other file goes to the trash.
    let trashed = k.trash(ME, &made.path, NOW).unwrap();
    assert!(k.animations().is_empty() && !card.exists());
    let listed = k.list_trash().unwrap();
    assert!(
        listed
            .iter()
            .any(|x| x.trashed == trashed && x.title == "A ball")
    );

    // Its old name was given away meanwhile: it comes back beside it.
    let mut other = ball("A ball");
    other.code.push(' ');
    k.create_animation(ME, &other, NOW).unwrap();
    let back = k.restore_animation(ME, &trashed).unwrap();
    assert_ne!(back, made.path);
    assert_eq!(k.animation(&back).unwrap().text, made.text);
    assert!(k.asset(&back).unwrap().described);

    let log = k.log(None, 1).unwrap();
    k.undo_commit(&log[0].id, NOW).unwrap();
    assert!(k.list_trash().unwrap().iter().any(|x| x.trashed == trashed));
    let again = k.restore_animation(ME, &trashed).unwrap();
    assert_eq!(k.animation(&again).unwrap().text, made.text);
    let name = again.rsplit('/').next().unwrap();
    let moved = t.vault.root().join(format!("assets/.meta/{name}.json"));
    assert_eq!(fs::read(moved).unwrap(), described);
}

#[test]
fn the_check_of_the_vault_names_a_broken_one_and_a_missing_file() {
    let (t, k) = open();
    let mut new = ball("A chart");
    new.settings.insert(
        "inputs".into(),
        json!([{ "name": "sales", "kind": "table", "asset": "assets/gone.csv" }]),
    );
    let made = k.create_animation(ME, &new, NOW).unwrap();
    let broken = "assets/broken.animation.svg";
    fs::write(t.vault.root().join(broken), "<svg>").unwrap();
    let report = k.verify().unwrap();
    let found: Vec<_> = report
        .problems
        .iter()
        .filter(|p| p.kind == "animation")
        .collect();
    assert_eq!(found.len(), 2);
    assert!(found.iter().any(|p| p.path.as_deref() == Some(broken)));
    assert!(
        found
            .iter()
            .any(|p| p.path.as_deref() == Some(&made.path) && p.detail.contains("assets/gone.csv"))
    );
    // A list leaves it out, and it is not touched.
    assert_eq!(k.animations().len(), 1);
    assert_eq!(
        fs::read_to_string(t.vault.root().join(broken)).unwrap(),
        "<svg>"
    );
}

#[test]
fn a_path_out_of_assets_is_no_animation() {
    let (_t, k) = open();
    for path in [
        "a.animation.svg",
        "assets/../a.animation.svg",
        "assets/a.svg",
        "/etc/a.animation.svg",
        "assets/.meta/a.animation.svg.json",
    ] {
        assert!(k.animation(path).is_err(), "{path}");
        assert!(k.edit_animation(ME, path, &code("x"), None, NOW).is_err());
        assert!(k.trash_animation(ME, path, NOW).is_err(), "{path}");
    }
    assert!(
        k.restore_animation(ME, ".trash/../assets/a.animation.svg")
            .is_err()
    );
}
