//! A page hidden after a chat read it: what goes out from then on no longer
//! holds it, and the thread keeps no text of it for the model.

use serde_json::json;

use super::turns::{request, turn};
use super::veil::{CARD, ROADMAP, TITLE, WORDS, chip, hide, silent, with_words};
use super::{Fake, Seen, Step};
use crate::chat::EventKind;
use crate::chat::model::{Message, Reply, Stop, ToolCall, ToolOutput};
use crate::chat::threads::Chats;
use crate::chat::veil;

fn answer(text: &str, calls: Vec<ToolCall>, thinking: &str) -> Message {
    let mut blocks = vec![json!({"type": "thinking", "thinking": thinking, "signature": "s"})];
    blocks.push(json!({"type": "text", "text": text}));
    for call in &calls {
        blocks.push(json!({"type": "tool_use", "id": call.id, "name": call.name, "input": call.input().unwrap()}));
    }
    Message::Assistant(Reply {
        text: text.to_owned(),
        calls,
        stop: Stop::End,
        blocks: Some(blocks),
        items: None,
    })
}

fn call(id: &str, args: serde_json::Value) -> ToolCall {
    ToolCall {
        id: id.to_owned(),
        name: "read_note".to_owned(),
        arguments: args.to_string(),
    }
}

fn result(id: &str, content: String) -> Message {
    Message::Results(vec![ToolOutput {
        id: id.to_owned(),
        content,
        is_error: false,
        images: vec![],
    }])
}

fn blocks_of(message: &Message) -> bool {
    matches!(message, Message::Assistant(reply) if reply.blocks.is_some())
}

#[test]
fn a_page_hidden_later_leaves_the_chat() {
    let v = with_words();
    let model = Fake::new(vec![
        Step::Reply("", vec![("read_note", json!({"note": CARD}))], Stop::Tools),
        Step::Reply("Read it.", vec![], Stop::End),
        Step::Reply("Fine.", vec![], Stop::End),
        Step::Reply("Fine.", vec![], Stop::End),
    ]);
    let (chats, seen) = (Chats::default(), Seen::new());
    let mut first = request("c1", "Read these");
    first.context = vec![
        chip("note", &[CARD]),
        chip("note", &[ROADMAP]),
        chip("search", &["duplicate"]),
    ];
    turn(&chats, &v, &model, &seen, first);
    let before = format!("{:?}", model.sent()[1]);
    assert_eq!(before.matches(WORDS).count(), 2, "chip and tool: {before}");
    hide(&v, CARD);
    turn(&chats, &v, &model, &seen, request("c1", "Go on"));
    let after = format!("{:?}", model.sent()[2]);
    silent(&after);
    assert!(
        after.contains("now hidden from AI") && after.contains("photo-organiser-roadmap"),
        "{after}"
    );
    let kept = format!("{:?}", chats.messages("c1").unwrap());
    assert!(!kept.contains(WORDS));
    // Said once, not at every message.
    turn(&chats, &v, &model, &seen, request("c1", "And on"));
    let told = seen.of(EventKind::Notice);
    assert_eq!(
        told.iter()
            .filter(|e| e.code.as_deref() == Some("hidden"))
            .count(),
        1
    );
}

#[test]
fn results_lose_what_is_about_the_page_and_later_thinking_goes() {
    let v = with_words();
    hide(&v, CARD);
    let now = v.kasten.veil();
    let listed =
        json!({"results": [{"path": CARD, "text": WORDS}, {"path": ROADMAP, "text": "kept"}]})
            .to_string();
    let cut = format!(
        "{{\"path\":\"{CARD}\",\"text\":\"{WORDS} and more\n[Cut: the result had 9 characters.]"
    );
    let mut messages = vec![
        Message::User("Hello".to_owned()),
        answer("Before.", vec![], "nothing yet"),
        answer("", vec![call("a", json!({"query": "x"}))], "a search"),
        result("a", listed),
        answer(
            "",
            vec![call("b", json!({"notes": [CARD]}))],
            "now it knows",
        ),
        result("b", format!("Some words: {WORDS}")),
        answer("", vec![call("c", json!({"query": "y"}))], "it knows more"),
        result("c", cut),
    ];
    assert!(veil::forget(&now, &mut messages));
    let text = format!("{messages:?}");
    assert!(!text.contains(WORDS) && text.contains("kept"), "{text}");
    assert!(
        blocks_of(&messages[1]) && blocks_of(&messages[2]),
        "what came before stays as it was"
    );
    assert!(!blocks_of(&messages[4]) && !blocks_of(&messages[6]));
    assert!(!veil::forget(&now, &mut messages), "it has gone for good");
    let sent = veil::outgoing(&now, &messages);
    silent(&format!("{sent:?}"));
    // Every call still has its result.
    assert!(
        matches!(&sent[4], Message::Assistant(r) if r.calls[0].id == "b" && r.calls[0].arguments == r#"{"hidden":true}"#)
    );
}

#[test]
fn thinking_that_names_the_page_does_not_go_and_other_thinking_goes_as_it_came() {
    let v = with_words();
    hide(&v, CARD);
    let now = v.kasten.veil();
    let messages = [
        answer(&format!("See [[{TITLE}]]"), vec![], "plain"),
        answer("Hm.", vec![], &format!("they mean {TITLE}")),
    ];
    let sent = veil::outgoing(&now, &messages);
    silent(&format!("{sent:?}"));
    assert!(blocks_of(&sent[0]) && !blocks_of(&sent[1]));
    assert!(format!("{sent:?}").contains("plain"));
}

#[test]
fn a_summary_made_from_a_page_goes_with_it() {
    let v = with_words();
    let read = result("a", json!({"path": CARD, "text": WORDS}).to_string());
    let drawn = veil::pages_in(&[read]).unwrap();
    assert!(drawn.contains(CARD));
    let mut messages = vec![crate::chat::compact::summary_message(
        &format!("It says {WORDS}\n\n{drawn}"),
        &[],
        "",
        &[],
    )];
    let plain = v.kasten.veil();
    assert!(!veil::forget(&plain, &mut messages));
    hide(&v, CARD);
    assert!(veil::forget(&v.kasten.veil(), &mut messages));
    silent(&format!("{messages:?}"));
    assert!(crate::chat::compact::is_summary(&messages[0]));
}

#[test]
fn numbers_of_an_earlier_run_name_no_page() {
    let mut messages = vec![
        Message::User("See [[hidden page 4]]".to_owned()),
        answer("In hidden page 4.", vec![], "hidden page 4 it is"),
        answer("Yes.", vec![], "plain"),
    ];
    veil::stale_numbers(&mut messages);
    assert!(!format!("{messages:?}").contains("page 4"));
    assert!(!blocks_of(&messages[1]) && blocks_of(&messages[2]));
}
