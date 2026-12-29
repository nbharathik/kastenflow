//! Stickies become notes, and notes stickies, in one change: places, colours
//! and connections stay, one undo takes it back, and nothing written is lost.
//! And boards made from templates.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::board::BoardChange;
use kasten_core::history::Actor;
use kasten_core::{BoardApplied, Kasten};
use serde_json::Value;

const BOARD: &str = "projects/photo-organiser/boards/plan.canvas";
const TEXT: &str = r##"{
  "nodes": [
    {"id": "a", "type": "text", "text": "Buy clay\nThe red one", "x": 0, "y": 0, "width": 200, "height": 100, "color": "3", "other": {"app": 1}},
    {"id": "b", "type": "text", "text": "Fire the kiln", "x": 300, "y": 0, "width": 200, "height": 100},
    {"id": "c", "type": "text", "text": " ", "x": 600, "y": 0, "width": 200, "height": 100}
  ],
  "edges": [
    {"id": "e", "fromNode": "a", "toNode": "b", "label": "then"}
  ],
  "x-kasten": {"title": "Plan", "shape": {"b": "ellipse"}}
}
"##;

fn open() -> (common::TempVault, Kasten) {
    let t = dev_vault();
    fs::create_dir_all(t.vault.root().join("projects/photo-organiser/boards")).unwrap();
    fs::write(t.vault.root().join(BOARD), TEXT).unwrap();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    (t, k)
}

fn apply(k: &Kasten, change: BoardChange) -> BoardApplied {
    k.board_apply(&Actor::Human, BOARD, &[change], NOW).unwrap()
}

fn ids(ids: &[&str]) -> Vec<String> {
    ids.iter().map(|id| (*id).to_owned()).collect()
}

fn canvas(t: &common::TempVault) -> Value {
    serde_json::from_str(&fs::read_to_string(t.vault.root().join(BOARD)).unwrap()).unwrap()
}

#[test]
fn stickies_become_notes_where_they_stood_and_one_step_takes_it_back() {
    let (t, k) = open();
    let applied = apply(
        &k,
        BoardChange::Note {
            ids: ids(&["a", "b", "c"]),
            todo: false,
        },
    );
    let notes = &applied.turned.notes;
    assert_eq!(notes.len(), 2, "the empty sticky stays a sticky");
    assert!(notes[0].path.starts_with("projects/photo-organiser/cards/"));
    let first = k.read(&notes[0].path).unwrap();
    assert_eq!(first.meta.title, "Buy clay");
    assert!(first.text.trim_end().ends_with("The red one"));
    let is = canvas(&t);
    let was: Value = serde_json::from_str(TEXT).unwrap();
    assert_eq!(is["edges"], was["edges"]);
    let a = &is["nodes"][0];
    assert_eq!(a["file"], notes[0].path.as_str());
    for key in ["id", "x", "y", "width", "height", "color", "other"] {
        assert_eq!(a[key], was["nodes"][0][key], "{key}");
    }
    assert!(a.get("text").is_none());
    assert_eq!(applied.board.nodes[0].title.as_deref(), Some("Buy clay"));

    // Back, but one of them was written in since: that note stays.
    let kept = t.vault.root().join(&notes[1].path);
    let more = fs::read_to_string(&kept).unwrap() + "More words\n";
    fs::write(&kept, more).unwrap();
    apply(
        &k,
        BoardChange::Swap {
            nodes: applied.turned.nodes.clone(),
            made: notes.clone(),
        },
    );
    assert_eq!(canvas(&t), was);
    assert!(!t.vault.root().join(&notes[0].path).exists());
    assert!(kept.exists());
    assert_eq!(k.list_trash().unwrap().len(), 1);
}

#[test]
fn a_to_do_is_ticked_off_like_any_other_and_a_note_can_be_a_sticky_again() {
    let (t, k) = open();
    let applied = apply(
        &k,
        BoardChange::Note {
            ids: ids(&["a"]),
            todo: true,
        },
    );
    let path = &applied.turned.notes[0].path;
    assert!(k.read(path).unwrap().text.contains("- [ ] Buy clay\n"));
    let back = apply(&k, BoardChange::Unnote { ids: ids(&["a"]) });
    let a = &canvas(&t)["nodes"][0];
    assert_eq!(a["text"], "Buy clay\n\nThe red one");
    assert_eq!(a["type"], "text");
    // The note itself is not touched.
    assert!(t.vault.root().join(path).exists());
    assert_eq!(back.turned.nodes[0]["file"], path.as_str());
    assert!(
        k.board_apply(
            &Actor::Human,
            BOARD,
            &[BoardChange::Note {
                ids: ids(&["c"]),
                todo: false
            }],
            NOW
        )
        .is_err()
    );
}

#[test]
fn a_board_starts_from_a_template_and_can_be_kept_as_one() {
    let (t, k) = open();
    let human = Actor::Human;
    let shipped = k.board_templates().unwrap();
    assert_eq!(shipped.len(), 5);
    for template in &shipped {
        let path = k
            .create_board_from(&human, "Mine", None, &template.id, NOW)
            .unwrap();
        let board = k.board(&path).unwrap();
        assert_eq!(board.title, "Mine");
        assert_eq!(board.nodes, template.board.nodes, "{}", template.id);
    }
    let before = k.boards().unwrap().len();
    let own = k
        .save_board_template(&human, BOARD, "My plan", NOW)
        .unwrap();
    assert_eq!(own, "templates/boards/my-plan.canvas");
    // It is a template and not one of the boards.
    assert_eq!(k.boards().unwrap().len(), before);
    let listed = k.board_templates().unwrap();
    assert_eq!(
        listed.last().map(|t| (t.id.as_str(), t.own)),
        Some((own.as_str(), true))
    );
    let path = k
        .create_board_from(&human, "Next", None, &own, NOW)
        .unwrap();
    let text = fs::read_to_string(t.vault.root().join(path)).unwrap();
    assert!(
        text.contains("\"other\""),
        "what another app keeps comes along"
    );
    assert!(k.create_board_from(&human, "No", None, BOARD, NOW).is_err());
}
