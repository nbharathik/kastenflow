//! An animation in a bundle: it comes whole, because a bundle is taken in again, with the
//! files its inputs name, and it follows them when one comes in under another name.

use kasten_core::animation;
use kasten_core::history::Actor;
use kasten_core::import::ImportOptions;

use super::project::{Dest, FOLDER, trip};
use crate::bibliography::support::{Fresh, NOW, fresh};

const BARS: &str = "assets/bars.animation.svg";
const CSV: &str = "month,sales\nMay,7\n";

fn bars() -> String {
    let settings = serde_json::json!({"title": "Bars", "inputs": [
        {"name": "sales", "kind": "table", "asset": "assets/sales.csv", "note": "kept"},
        {"name": "goal", "kind": "number", "value": "3"},
    ]});
    animation::write(&animation::NewAnimation {
        settings: settings.as_object().unwrap().clone(),
        code: "text(\"assets/sales.csv\");".to_owned(),
        still: None,
    })
    .unwrap()
}

fn bundle() -> (Fresh, Dest) {
    let f = trip();
    f.put(
        "projects/trip/pages/bars.md",
        "---\ntitle: Bars\ntype: page\n---\n![bars](../../../assets/bars.animation.svg)\n",
    );
    f.put(BARS, &bars());
    f.put("assets/sales.csv", CSV);
    f.reindex();
    f.k.commit_external().unwrap();
    let dest = Dest::new();
    f.k.export_project(FOLDER, &dest.dir, NOW).unwrap();
    (f, dest)
}

fn import(into: &Fresh, from: &Dest) {
    into.k
        .import(&Actor::Human, &from.dir, &ImportOptions::default(), NOW)
        .unwrap();
}

#[test]
fn it_comes_whole_with_the_files_its_inputs_name() {
    let (_source, bundle) = bundle();
    assert_eq!(bundle.text(BARS), bars());
    assert_eq!(bundle.text("assets/sales.csv"), CSV);
    let into = fresh();
    import(&into, &bundle);
    assert_eq!(into.text(BARS), bars(), "byte for byte");
    assert_eq!(into.text("assets/sales.csv"), CSV);
}

#[test]
fn its_inputs_follow_a_file_that_comes_in_under_another_name() {
    let (_source, bundle) = bundle();
    let into = fresh();
    into.put("assets/sales.csv", "month,sales\nMay,1\n");
    into.reindex();
    into.k.commit_external().unwrap();
    import(&into, &bundle);
    assert_eq!(into.text("assets/sales-2.csv"), CSV);
    let read = animation::read(&into.text(BARS)).unwrap();
    assert_eq!(
        read.inputs()[0].asset.as_deref(),
        Some("assets/sales-2.csv")
    );
    assert_eq!(read.settings["inputs"][0]["note"], "kept");
    assert_eq!(read.settings["inputs"][1]["value"], "3");
    assert_eq!(read.code, animation::read(&bars()).unwrap().code);
}
