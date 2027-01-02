//! `limit` and `page_limit` say how many entries a view shows. They are checked
//! where views are saved: by `update_tag_schema` (a whole schema) and by
//! `set_tag_views`.

use crate::common;

use common::{NOW, dev_vault};
use kasten_core::Kasten;
use kasten_core::history::Actor;
use kasten_core::tags::schema_yaml;
use serde_json::{Value, json};

fn schema(view: Value) -> Value {
    json!({"properties": [{"key": "begin", "type": "date"}], "views": [view]})
}

#[test]
fn whole_numbers_all_and_absent_are_accepted_for_every_kind_of_view() {
    for kind in ["table", "kanban", "list", "gallery", "calendar"] {
        for number in [json!(1), json!(25), json!("all"), json!(null)] {
            let view = json!({"name": "V", "type": kind, "limit": number, "page_limit": number});
            assert!(schema_yaml("task", &schema(view)).is_ok(), "{kind}");
        }
    }
}

#[test]
fn anything_else_is_refused_with_a_sentence_naming_the_view_and_the_setting() {
    for key in ["limit", "page_limit"] {
        for bad in [
            json!(0),
            json!(-5),
            json!(2.5),
            json!("many"),
            json!(true),
            json!([10]),
        ] {
            let mut view = json!({"name": "Plan", "type": "table"});
            view[key] = bad;
            let err = schema_yaml("task", &schema(view)).unwrap_err().to_string();
            let named = format!("“Plan” has a {key} setting");
            assert!(err.contains(&named), "{err}");
        }
    }
}

#[test]
fn set_tag_views_checks_them_and_keeps_them() {
    let t = dev_vault();
    let k = Kasten::open(t.vault.root()).unwrap();
    k.start_history().unwrap();
    let file = t.vault.root().join("tags/task.yaml");
    let before = std::fs::read_to_string(&file).unwrap();
    let bad = json!({"name": "All", "type": "table", "limit": "many"});
    let err = k
        .set_tag_views(&Actor::Human, "task", std::slice::from_ref(&bad), NOW)
        .unwrap_err()
        .to_string();
    assert!(err.contains("limit"), "{err}");
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        before,
        "a refused change writes nothing"
    );

    let good = json!({"name": "All", "type": "table", "limit": 25, "page_limit": "all"});
    let saved = k
        .set_tag_views(&Actor::Human, "task", std::slice::from_ref(&good), NOW)
        .unwrap();
    assert_eq!(saved.views[0]["limit"], json!(25));
    assert_eq!(saved.views[0]["page_limit"], json!("all"));
}
