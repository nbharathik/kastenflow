//! Checking an animation through the mailbox: what is asked, and what is held
//! back before anything is sent.

use kasten_core::animation::{self, NewAnimation};
use kasten_core::bridge::{AnimationPayload, Call, GeneratorInputText};
use serde_json::{Map, json};

fn payload(code: &str) -> AnimationPayload {
    let text = animation::write(&NewAnimation {
        settings: Map::from_iter([("title".to_owned(), json!("A circle"))]),
        code: code.to_owned(),
        still: None,
    })
    .unwrap();
    AnimationPayload {
        text,
        inputs: vec![GeneratorInputText {
            name: "sales".to_owned(),
            text: "month,total\nJan,3\n".to_owned(),
        }],
    }
}

#[test]
fn the_request_names_its_place_and_nothing_outside_the_vault() {
    let at = |place: Option<&str>| Call::CheckAnimation {
        place: place.map(str::to_owned),
    };
    let call = at(Some("library/talk.deck"));
    assert!(Call::KINDS.contains(&call.kind()));
    assert_eq!(Call::parse(call.kind(), &call.params()).unwrap(), call);
    assert_eq!(call.doc(), "library/talk.deck");
    assert!(call.check().is_ok() && at(None).check().is_ok());
    assert_eq!(
        Call::parse("check_animation", &json!({})).unwrap(),
        at(None)
    );
    for bad in ["../outside.deck", "/etc/passwd", ".kasten/x"] {
        assert!(at(Some(bad)).check().is_err(), "{bad}");
    }
}

#[test]
fn what_is_no_animation_or_too_large_is_never_sent() {
    assert!(payload("play(create(circle()));").check().is_ok());
    let mut other = payload("x();");
    other.text = "<svg xmlns=\"http://www.w3.org/2000/svg\"/>".to_owned();
    assert!(other.check().is_err());
    let mut heavy = payload("x();");
    heavy.inputs[0].text = "x".repeat(8 * 1024 * 1024);
    let why = heavy.check().unwrap_err().to_string();
    assert!(why.contains("sales"), "{why}");
    let mut many = payload("x();");
    many.inputs = vec![many.inputs[0].clone(); 31];
    assert!(many.check().is_err());
}
