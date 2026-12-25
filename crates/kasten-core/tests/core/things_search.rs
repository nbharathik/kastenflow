//! Search finds the words on boards and in diagrams, and the hit names the
//! very thing that says them.

use crate::common;

use std::fs;

use common::{NOW, dev_vault};
use kasten_core::history::Actor;
use kasten_core::{Kasten, ThingHit};

const XML: &str = "<mxfile><diagram id=\"p1\" name=\"One\"><mxGraphModel><root><mxCell id=\"0\"/><mxCell id=\"1\" parent=\"0\"/><mxCell id=\"kiln\" value=\"&lt;b&gt;Quokka&lt;/b&gt; kiln\" style=\"html=1;\" vertex=\"1\" parent=\"1\"><mxGeometry width=\"80\" height=\"40\" as=\"geometry\"/></mxCell></root></mxGraphModel></diagram></mxfile>";

fn board(text: &str) -> String {
    format!(
        "{{\"nodes\":[{{\"id\":\"s1\",\"type\":\"text\",\"text\":\"{text}\",\"x\":0,\"y\":0,\"width\":200,\"height\":100}},\
         {{\"id\":\"g1\",\"type\":\"group\",\"label\":\"Wombat corner\",\"x\":0,\"y\":0,\"width\":900,\"height\":900}}],\
         \"edges\":[{{\"id\":\"e1\",\"fromNode\":\"g1\",\"toNode\":\"s1\",\"label\":\"leads to numbats\"}}]}}"
    )
}

fn nodes(hits: &[ThingHit]) -> Vec<Option<&str>> {
    hits.iter().map(|h| h.node.as_deref()).collect()
}

#[test]
fn the_words_on_a_board_lead_to_the_thing_that_says_them() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let path = "library/animals.canvas";
    fs::write(t.vault.root().join(path), board("A platypus, café")).unwrap();

    let hits = k.search_things("platyp", 10).unwrap();
    assert_eq!(nodes(&hits), [Some("s1")], "{hits:?}");
    assert_eq!(
        (hits[0].path.as_str(), hits[0].kind.as_str()),
        (path, "board")
    );
    // Accents do not matter, sections and connections count, and every word is needed.
    assert_eq!(nodes(&k.search_things("cafe", 10).unwrap()), [Some("s1")]);
    assert_eq!(nodes(&k.search_things("wombat", 10).unwrap()), [Some("g1")]);
    assert_eq!(
        nodes(&k.search_things("numbats", 10).unwrap()),
        [Some("g1")]
    );
    assert!(k.search_things("platypus wombat", 10).unwrap().is_empty());
    // The board itself by its title.
    assert!(
        k.search_things("animals", 10)
            .unwrap()
            .iter()
            .any(|h| h.node.is_none() && h.path == path)
    );

    // Changed, the old words are gone and the new are found.
    fs::write(t.vault.root().join(path), board("An echidna instead")).unwrap();
    assert!(k.search_things("platypus", 10).unwrap().is_empty());
    assert_eq!(
        nodes(&k.search_things("echidna", 10).unwrap()),
        [Some("s1")]
    );

    // Trashed, nothing of it is.
    k.trash(&Actor::Human, path, NOW).unwrap();
    assert!(k.search_things("echidna", 10).unwrap().is_empty());
}

#[test]
fn a_diagram_is_found_by_its_labels_and_filters_narrow() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    let root = t.vault.root();
    let mine = "projects/photo-organiser/boards/quokka.canvas";
    fs::write(root.join("library/firing.drawio"), XML).unwrap();
    fs::write(root.join(mine), board("Quokka notes")).unwrap();
    // Templates and the app's own folders are not searched.
    fs::create_dir_all(root.join("templates")).unwrap();
    fs::write(root.join("templates/t.canvas"), board("Quokka template")).unwrap();
    fs::create_dir_all(root.join(".trash/x")).unwrap();
    fs::write(root.join(".trash/x/t.canvas"), board("Quokka gone")).unwrap();

    let all = k.search_things("quokka", 10).unwrap();
    assert!(
        all.iter()
            .all(|h| h.path == mine || h.path == "library/firing.drawio"),
        "{all:?}"
    );
    let drawn = k.search_things("quokka type:diagram", 10).unwrap();
    assert_eq!(nodes(&drawn), [Some("kiln")]);
    assert_eq!(drawn[0].snippet, "Quokka kiln");
    let place = drawn[0].place.as_ref().unwrap();
    assert!(place.page == 0 && place.width > 0 && place.height > 0);
    assert!(all.iter().all(|h| h.path != mine || h.place.is_none()));
    assert!(
        k.search_things("quokka project:photo-organiser", 10)
            .unwrap()
            .iter()
            .all(|h| h.path == mine)
    );
    assert!(k.search_things("quokka tag:idea", 10).unwrap().is_empty());
    assert!(k.search_things("quokka type:card", 10).unwrap().is_empty());
}
