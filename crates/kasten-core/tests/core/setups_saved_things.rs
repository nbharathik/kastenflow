//! The whiteboards, decks and diagrams a saved setup keeps: what the dialog
//! offers, how they are held in the setup's folder, and what a new project
//! gets of them, with the links between its files leading to its own copies.

use std::fs;

use crate::change_sets::open;
use crate::common::NOW;
use crate::setups_saved::{commits, new, pages, read, tree};
use kasten_core::diagrams::Preview;
use kasten_core::history::Actor;
use kasten_core::{Kasten, SetupTarget};
use serde_json::Value;

const PAGE: &str = "projects/trip/pages/plan.md";
const BOARD: &str = "projects/trip/boards/map.canvas";
const DECK: &str = "projects/trip/decks/talk.deck";
const DIAGRAM: &str = "projects/trip/diagrams/route.drawio";

const PLAN: &str = "---\nid: 01K5ZK0000000000000000PLAN\ntitle: Plan\ntype: page\n---\nSeaside trip.\n![[route.drawio]]\n[[projects/trip/boards/map.canvas]] and [the talk](../decks/talk.deck) and [[projects/trip/pages/other]]\n";
const MAP: &str = r#"{"nodes": [
  {"id": "n1", "type": "file", "file": "projects/trip/pages/plan.md", "x": 0, "y": 0, "width": 300, "height": 200},
  {"id": "n2", "type": "file", "file": "assets/map.png", "x": 400, "y": 0, "width": 300, "height": 200},
  {"id": "n3", "type": "text", "text": "Seaside trip, see [[projects/trip/pages/plan]]", "x": 0, "y": 300, "width": 300, "height": 200}
], "edges": []}"#;
const TALK: &str = r#"{"format": "kasten-deck", "formatVersion": 1, "id": "d-4b1e0x9a", "title": "Seaside trip talk", "slides": [
  {"id": "s1", "elements": [{"id": "i1", "type": "image", "src": "projects/trip/diagrams/route.drawio.svg"}]}
]}"#;

const SVG: &str =
    "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"81px\" height=\"41px\"><defs/><g/></svg>";

fn write(k: &Kasten, path: &str, text: &str) {
    let file = k.root().join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

/// A vault with the project "Seaside trip" that has one of each, and a deck in a folder of a folder.
fn trip() -> (crate::common::TempVault, Kasten) {
    let (t, k, _s) = open();
    write(
        &k,
        "projects/trip/_project.md",
        "---\ntitle: Seaside trip\ntype: project\n---\nHome\n",
    );
    write(&k, PAGE, PLAN);
    write(
        &k,
        "projects/trip/pages/other.md",
        "---\ntitle: Other\ntype: page\n---\n",
    );
    write(&k, BOARD, MAP);
    write(&k, DECK, TALK);
    write(&k, "projects/trip/decks/old/draft.deck", TALK);
    let made = k
        .create_diagram_drawn(&Actor::Human, "route", Some("trip"), None, NOW)
        .unwrap();
    assert_eq!(made, DIAGRAM);
    let blank = k.diagram(DIAGRAM).unwrap();
    k.save_diagram(
        &Actor::Human,
        DIAGRAM,
        &blank.xml,
        Some(SVG),
        &blank.hash,
        NOW,
    )
    .unwrap();
    k.commit_edits().unwrap();
    k.rescan(NOW.millis).unwrap();
    k.commit_external().unwrap();
    (t, k)
}

fn save(k: &Kasten, keep: &[&str]) -> kasten_core::SavedSetup {
    k.save_project_setup(&Actor::Human, "trip", "", "Trip kit", &pages(keep), NOW)
        .unwrap()
}

#[test]
fn the_dialog_is_told_what_there_is_with_what_lies_directly_in_the_project_ticked() {
    let (_t, k) = trip();
    let source = k.preview_project_setup("trip").unwrap();
    let things: Vec<(&str, &str, &str, bool)> = source
        .things
        .iter()
        .map(|t| (t.kind, t.path.as_str(), t.title.as_str(), t.included))
        .collect();
    assert_eq!(
        things,
        [
            ("board", BOARD, "map", true),
            (
                "deck",
                "projects/trip/decks/old/draft.deck",
                "Seaside trip talk",
                false
            ),
            ("deck", DECK, "Seaside trip talk", true),
            ("diagram", DIAGRAM, "route", true),
        ]
    );
}

#[test]
fn they_are_held_apart_from_the_vaults_own_and_one_undo_takes_them_back() {
    let (_t, k) = trip();
    let before = tree(k.root());
    let (boards, decks, diagrams) = (
        k.boards().unwrap().len(),
        k.decks().unwrap().len(),
        k.diagrams().unwrap().len(),
    );
    let at = commits(&k);
    let saved = save(&k, &[PAGE, BOARD, DECK, DIAGRAM]);
    assert_eq!(commits(&k), at + 1, "one commit");
    let mut written = saved.written.clone();
    written.sort();
    assert_eq!(
        written,
        [
            "templates/setups/trip-kit.yaml",
            "templates/setups/trip-kit/boards/map.canvas.txt",
            "templates/setups/trip-kit/decks/talk.deck.txt",
            "templates/setups/trip-kit/diagrams/route.drawio.svg.txt",
            "templates/setups/trip-kit/diagrams/route.drawio.txt",
            "templates/setups/trip-kit/pages/plan.md",
        ]
    );
    // None shows among the person's own.
    assert_eq!(k.boards().unwrap().len(), boards);
    assert_eq!(k.decks().unwrap().len(), decks);
    assert_eq!(k.diagrams().unwrap().len(), diagrams);
    let all = k.list_setups().unwrap();
    let mine = all.iter().find(|s| s.id == saved.id).unwrap();
    assert_eq!(
        mine.files,
        [
            "boards/map.canvas",
            "decks/talk.deck",
            "diagrams/route.drawio",
            "pages/plan.md"
        ]
    );
    assert_eq!(
        mine.summary,
        "1 page, 1 whiteboard, 1 deck and 1 diagram saved from one of your projects."
    );
    k.undo_commit(&saved.commit.unwrap(), NOW).unwrap();
    assert_eq!(tree(k.root()), before);
}

#[test]
fn a_new_project_gets_its_own_with_links_between_them() {
    let (_t, k) = trip();
    let saved = save(&k, &[PAGE, BOARD, DECK, DIAGRAM]);
    let before = tree(k.root());
    let done = k
        .apply_setup(&Actor::Human, &saved.id, &new("Rome \"25\""), NOW)
        .unwrap();
    let root = k.root();
    let dir = done
        .project_path
        .strip_suffix("/_project.md")
        .unwrap()
        .to_owned();
    assert_eq!(done.home, format!("{dir}/pages/plan.md"));

    let page = read(root, &format!("{dir}/pages/plan.md"));
    assert!(
        page.contains(&format!("![[{dir}/diagrams/route.drawio]]")),
        "{page}"
    );
    assert!(
        page.contains(&format!("[[{dir}/boards/map.canvas]]")),
        "{page}"
    );
    // This one is right as it is; the page that was not kept is still the old one.
    assert!(page.contains("[the talk](../decks/talk.deck)"), "{page}");
    assert!(page.contains("[[projects/trip/pages/other]]"), "{page}");
    assert!(!page.contains("{{"), "{page}");

    let board: Value =
        serde_json::from_str(&read(root, &format!("{dir}/boards/map.canvas"))).unwrap();
    assert_eq!(board["nodes"][0]["file"], format!("{dir}/pages/plan.md"));
    assert_eq!(board["nodes"][1]["file"], "assets/map.png");
    assert_eq!(
        board["nodes"][2]["text"],
        format!("Rome \"25\", see [[{dir}/pages/plan]]")
    );

    let deck: Value = serde_json::from_str(&read(root, &format!("{dir}/decks/talk.deck"))).unwrap();
    let id = deck["id"].as_str().unwrap();
    assert!(
        id.starts_with("d-") && id.len() == 10 && id != "d-4b1e0x9a",
        "{id}"
    );
    assert_eq!(deck["title"], "Rome \"25\" talk");
    assert_eq!(
        deck["slides"][0]["elements"][0]["src"],
        format!("{dir}/diagrams/route.drawio.svg")
    );

    // A diagram and its picture byte for byte, so the picture still fits its source.
    let copy = format!("{dir}/diagrams/route.drawio");
    assert_eq!(read(root, &copy), read(root, DIAGRAM));
    assert_eq!(k.diagram(&copy).unwrap().preview, Preview::Fresh);

    k.undo_commit(&done.commit.unwrap(), NOW).unwrap();
    assert_eq!(tree(root), before, "one undo takes the project back");
}

#[test]
fn what_an_existing_project_has_is_never_replaced() {
    let (_t, k) = trip();
    let saved = save(&k, &[BOARD, DECK, DIAGRAM]);
    write(
        &k,
        "projects/rome/_project.md",
        "---\ntitle: Rome\ntype: project\n---\n",
    );
    write(
        &k,
        "projects/rome/boards/map.canvas",
        "{\"nodes\":[],\"edges\":[]}",
    );
    write(&k, "projects/rome/diagrams/route.drawio", "<mxfile/>");
    k.rescan(NOW.millis).unwrap();
    let target = SetupTarget::Existing {
        folder: "rome".to_owned(),
    };
    let done = k
        .apply_setup(&Actor::Human, &saved.id, &target, NOW)
        .unwrap();
    assert_eq!(done.written, ["projects/rome/decks/talk.deck"]);
    assert_eq!(
        done.kept,
        [
            "projects/rome/boards/map.canvas",
            "projects/rome/diagrams/route.drawio",
            // The picture goes with its source, or not at all.
            "projects/rome/diagrams/route.drawio.svg",
        ]
    );
    assert_eq!(
        read(k.root(), "projects/rome/diagrams/route.drawio"),
        "<mxfile/>"
    );
}

#[test]
fn what_cannot_be_kept_is_refused_by_name() {
    let (_t, k) = trip();
    let refused = |keep: &str| {
        k.save_project_setup(&Actor::Human, "trip", "", "Kit", &pages(&[keep]), NOW)
            .unwrap_err()
            .to_string()
    };
    write(&k, "projects/trip/boards/bad.canvas", "not a board");
    write(
        &k,
        "projects/trip/boards/filled.canvas",
        "{\"nodes\":[{\"id\":\"a\",\"type\":\"text\",\"text\":\"{{project}}\",\"x\":0,\"y\":0,\"width\":1,\"height\":1}],\"edges\":[]}",
    );
    assert!(refused("projects/trip/boards/bad.canvas").contains("cannot be read"));
    assert!(refused("projects/trip/boards/filled.canvas").contains("{{project}}"));
    assert!(refused("projects/trip/boards/gone.canvas").contains("no longer there"));
    assert!(refused("projects/other/boards/x.canvas").contains("not in this project"));
    assert!(refused("projects/trip/../other/x.deck").contains("not in this project"));
}

#[test]
fn a_hand_made_setup_may_only_name_plain_files_of_each_kind() {
    let (_t, k) = trip();
    for (list, text) in [
        ("boards: [../../../x.canvas]", "{\"nodes\":[]}"),
        ("boards: [boards/x.deck]", "{\"nodes\":[]}"),
        ("decks: [decks/x.deck]", "not a deck"),
        ("diagrams: [diagrams/x.drawio]", "<html/>"),
    ] {
        write(
            &k,
            "templates/setups/mine.yaml",
            &format!("name: Mine\n{list}\n"),
        );
        for file in ["boards/x.deck", "decks/x.deck", "diagrams/x.drawio"] {
            write(&k, &format!("templates/setups/mine/{file}.txt"), text);
        }
        let err = k
            .apply_setup(&Actor::Human, "saved:mine", &new("X"), NOW)
            .unwrap_err();
        let said = err.to_string();
        assert!(
            said.contains("may not use") || said.contains("cannot be read"),
            "{list}: {said}"
        );
        assert!(!k.root().join("projects/x").exists());
    }
}
