//! The request for current Claude models: the API version, adaptive thinking
//! with an effort, the longest answer, the option that lets an edited history
//! through, and what happens when a reply is refused or runs out of room. All
//! from hand-written requests and streams; nothing is sent anywhere real.

use std::sync::atomic::AtomicBool;
use std::time::Duration;

use kasten_mcp::tools::specs;
use serde_json::{Value, json};

use super::http::{client, header, pieces, provider, serve};
use super::turns::{request, turn};
use super::{Fake, Seen, Step, block_on, vault};
use crate::chat::capabilities::{self, Applied, defaults_for};
use crate::chat::compact;
use crate::chat::event::EventKind;
use crate::chat::http::HttpModel;
use crate::chat::model::{Call, Image, Message, Model, Reply, Stop, ToolCall, ToolOutput};
use crate::chat::sse::SseParser;
use crate::chat::threads::Chats;
use crate::chat::turn as turn_loop;
use crate::chat::{anthropic, errors::FailKind};

const BINDING_BETA: &str = "thinking-binding-controls-2026-08-01";

/// (model, the effort it starts at)
const CLAUDE_5: [(&str, &str); 7] = [
    ("claude-fable-5-2", "high"),
    ("claude-mythos-5-2", "high"),
    ("claude-opus-5-5", "medium"),
    ("claude-opus-5", "high"),
    ("claude-sonnet-5-5", "high"),
    ("claude-haiku-5-5", "medium"),
    ("claude-fable-5-1", "high"),
];

const OLDER: [&str; 6] = [
    "claude-opus-4-8",
    "claude-opus-4-7",
    "claude-sonnet-4-6",
    "claude-haiku-4-5-20251001",
    "claude-3-5-sonnet-20241022",
    "model-large",
];

fn thread() -> Vec<Message> {
    let claude = Reply {
        text: "Looking.".to_owned(),
        calls: vec![ToolCall {
            id: "toolu_01".to_owned(),
            name: "list_tags".to_owned(),
            arguments: "{}".to_owned(),
        }],
        stop: Stop::Tools,
        blocks: Some(vec![
            json!({"type": "thinking", "thinking": "", "signature": "sig=="}),
            json!({"type": "text", "text": "Looking."}),
            json!({"type": "tool_use", "id": "toolu_01", "name": "list_tags", "input": {}}),
        ]),
        items: None,
    };
    vec![
        Message::User("Which tags do I use?".to_owned()),
        Message::UserImages {
            text: "And this picture?".to_owned(),
            images: vec![Image {
                id: "p1".to_owned(),
                name: "shot.png".to_owned(),
                mime: "image/png".to_owned(),
                data: "AAAA".to_owned(),
            }],
        },
        Message::Assistant(claude),
        Message::Results(vec![ToolOutput {
            id: "toolu_01".to_owned(),
            content: "{\"tags\":{}}".to_owned(),
            is_error: false,
            images: Vec::new(),
        }]),
        Message::User("Go on".to_owned()),
    ]
}

fn body_for(model: &str) -> Value {
    let tools = specs();
    let thread = thread();
    let call = Call {
        system: "Be brief.",
        messages: &thread,
        tools: &tools,
    };
    anthropic::body(model, 16_000, &call, &defaults_for(model))
}

#[test]
fn the_api_version_is_the_current_one() {
    assert_eq!(anthropic::VERSION, "2026-10-21");
}

#[test]
fn no_request_carries_sampling_fields_or_a_forced_tool() {
    for model in CLAUDE_5.iter().map(|m| m.0).chain(OLDER) {
        let body = body_for(model);
        for field in ["temperature", "top_p", "top_k", "tool_choice"] {
            assert!(body.get(field).is_none(), "{model} carries {field}");
        }
    }
}

#[test]
fn a_user_turn_has_no_cited_text_and_an_assistant_turn_no_document() {
    let messages = anthropic::messages(&thread());
    for message in &messages {
        for block in message["content"].as_array().unwrap() {
            match message["role"].as_str().unwrap() {
                "user" => assert!(
                    !(block["type"] == "text" && block.get("citations").is_some()),
                    "{block}"
                ),
                _ => assert_ne!(block["type"], "document", "{block}"),
            }
        }
    }
}

#[test]
fn each_claude_5_model_thinks_adaptively_at_its_own_effort_and_never_with_a_budget() {
    for (model, effort) in CLAUDE_5 {
        let body = body_for(model);
        assert_eq!(body["thinking"]["type"], "adaptive", "{model}");
        assert_eq!(body["output_config"], json!({"effort": effort}), "{model}");
        assert_eq!(body["max_tokens"], 64_000, "{model}");
        let text = body.to_string();
        assert!(!text.contains("budget_tokens"), "{model}");
        assert!(!text.contains("\"enabled\""), "{model}");
    }
}

#[test]
fn older_families_are_asked_as_they_always_were() {
    for model in OLDER {
        let body = body_for(model);
        assert_eq!(defaults_for(model), Applied::default(), "{model}");
        for field in ["thinking", "output_config"] {
            assert!(body.get(field).is_none(), "{model} carries {field}");
        }
        assert_eq!(body["max_tokens"], 16_000, "{model}");
    }
}

#[test]
fn the_option_that_lets_an_edited_history_through_is_for_the_claude_5_models_only() {
    for (model, _) in CLAUDE_5 {
        assert_eq!(
            body_for(model)["thinking"]["block_binding"],
            json!({"prefix_mismatch_behavior": "drop_block"}),
            "{model}"
        );
        assert_eq!(anthropic::beta(&defaults_for(model)), Some(BINDING_BETA));
    }
    for model in OLDER {
        assert!(body_for(model)["thinking"].is_null(), "{model}");
        assert_eq!(anthropic::beta(&defaults_for(model)), None, "{model}");
    }
}

/// Asks `model` once of a local server; what the server saw.
fn asked(model: &str) -> super::http::Asked {
    let (base, server) = serve(
        200,
        pieces(super::streams::CLAUDE, 64),
        Duration::from_millis(1),
    );
    let http = HttpModel::new(
        client(),
        &provider("anthropic", &base),
        Some("sk-test".into()),
        model,
    )
    .unwrap();
    let http = capabilities::apply(http, None, false).unwrap();
    let thread = [Message::User("Hello".to_owned())];
    let call = Call {
        system: "Be brief.",
        messages: &thread,
        tools: &[],
    };
    block_on(http.reply(&call, &|_| {}, &AtomicBool::new(false))).unwrap();
    server.join().unwrap()
}

#[test]
fn the_request_goes_out_with_the_current_version_and_the_beta_only_where_it_is_wanted() {
    let new = asked("claude-sonnet-5-5");
    assert_eq!(header(&new.head, "anthropic-version"), Some("2026-10-21"));
    assert_eq!(header(&new.head, "anthropic-beta"), Some(BINDING_BETA));
    assert_eq!(new.body["thinking"]["type"], "adaptive");
    assert_eq!(new.body["max_tokens"], 64_000);

    let old = asked("claude-sonnet-4-5");
    assert_eq!(header(&old.head, "anthropic-version"), Some("2026-10-21"));
    assert_eq!(header(&old.head, "anthropic-beta"), None);
    assert!(old.body.get("thinking").is_none());
}

fn thinking_block(n: usize) -> Value {
    json!({"type": "thinking", "thinking": format!("step {n}"), "signature": format!("sig{n}==")})
}

#[test]
fn leaving_old_results_out_never_edits_or_reorders_a_thinking_block() {
    let mut thread = vec![Message::User("Begin".to_owned())];
    let mut before = Vec::new();
    for n in 0..10 {
        let blocks = vec![
            thinking_block(n),
            json!({"type": "redacted_thinking", "data": format!("opaque{n}")}),
            json!({"type": "tool_use", "id": format!("c{n}"), "name": "read_note", "input": {}}),
        ];
        before.push(blocks.clone());
        thread.push(Message::Assistant(Reply {
            text: String::new(),
            calls: Vec::new(),
            stop: Stop::Tools,
            blocks: Some(blocks),
            items: None,
        }));
        thread.push(Message::Results(vec![ToolOutput {
            id: format!("c{n}"),
            content: "r".repeat(2_000),
            is_error: false,
            images: Vec::new(),
        }]));
    }
    assert!(
        compact::elide_stale(&mut thread, compact::KEEP_ROUNDS) > 0,
        "something was left out"
    );
    let after: Vec<Vec<Value>> = thread
        .iter()
        .filter_map(|m| match m {
            Message::Assistant(r) => r.blocks.clone(),
            _ => None,
        })
        .collect();
    assert_eq!(after, before);
}

const REFUSED: &str = "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_1\",\"type\":\"message\",\"role\":\"assistant\",\"content\":[],\"stop_reason\":null}}\n\nevent: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"thinking\",\"thinking\":\"\",\"signature\":\"\"}}\n\nevent: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"signature_delta\",\"signature\":\"sigA==\"}}\n\nevent: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\nevent: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"refusal\",\"stop_details\":{\"type\":\"refusal\",\"category\":\"cyber\",\"explanation\":null}},\"usage\":{\"output_tokens\":4}}\n\nevent: message_stop\ndata: {\"type\":\"message_stop\"}\n\n";

fn decode(stream: &str) -> (String, Reply) {
    let mut sse = SseParser::default();
    let mut decoder = anthropic::Stream::default();
    let mut events = sse.push(stream.as_bytes());
    events.extend(sse.finish());
    let mut text = String::new();
    for event in &events {
        text.extend(decoder.event(event).unwrap());
    }
    (text, decoder.reply(false))
}

#[test]
fn a_refusal_says_in_plain_words_what_it_was_about_and_the_reply_keeps_that() {
    let (shown, reply) = decode(REFUSED);
    assert_eq!(reply.stop, Stop::Refusal);
    assert!(reply.calls.is_empty());
    for words in [&shown, &reply.text] {
        assert!(words.contains("declined"), "{words}");
        assert!(words.contains("computer security"), "{words}");
        assert!(!words.contains("cyber"), "{words}");
    }
    // A category nobody here knows yet is named as it came.
    let (shown, _) = decode(&REFUSED.replace("cyber", "new_kind"));
    assert!(shown.contains("new_kind"), "{shown}");
    // Without details it still says so.
    let (shown, _) = decode(&REFUSED.replace(
        ",\"stop_details\":{\"type\":\"refusal\",\"category\":\"cyber\",\"explanation\":null}",
        "",
    ));
    assert!(shown.contains("declined"), "{shown}");
    // Words the model itself wrote stay the only words.
    let said = REFUSED.replace(
        "event: message_delta",
        "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":1,\"content_block\":{\"type\":\"text\",\"text\":\"I can't help with that.\"}}\n\nevent: message_delta",
    );
    let (shown, reply) = decode(&said);
    assert_eq!(shown, "I can't help with that.");
    assert_eq!(reply.text, shown);
}

#[test]
fn a_refused_reply_is_left_out_of_the_next_request() {
    let (_, refused) = decode(REFUSED);
    let thread = vec![
        Message::User("First".to_owned()),
        Message::Assistant(refused),
        Message::User("Second".to_owned()),
    ];
    let messages = anthropic::messages(&thread);
    assert_eq!(messages.len(), 1, "{messages:?}");
    assert_eq!(messages[0]["role"], "user");
    let texts: Vec<_> = messages[0]["content"]
        .as_array()
        .unwrap()
        .iter()
        .map(|b| b["text"].as_str().unwrap())
        .collect();
    assert_eq!(texts, ["First", "Second"]);
}

#[test]
fn a_refused_reply_never_runs_its_calls_but_stays_in_the_thread() {
    let v = vault();
    let chats = Chats::default();
    let model = Fake::new(vec![Step::Reply(
        "I will not do that.",
        vec![("create_note", json!({"type": "card", "title": "Nope"}))],
        Stop::Refusal,
    )]);
    let seen = Seen::new();
    turn(&chats, &v, &model, &seen, request("c1", "Do something"));
    let last = seen.last();
    assert_eq!(last.kind, EventKind::Error);
    assert_eq!(last.error_kind, Some(FailKind::Refused));
    assert!(seen.of(EventKind::Tool).is_empty(), "no call ran");
    assert_eq!(model.sent().len(), 1);

    // The next message in the thread: the refused reply is in what the turn
    // holds, and the provider's request builder drops it.
    let model = Fake::new(vec![Step::Reply("Fine.", vec![], Stop::End)]);
    let seen = Seen::new();
    turn(&chats, &v, &model, &seen, request("c1", "Something else"));
    let sent = &model.sent()[0];
    assert!(
        sent.iter().any(
            |m| matches!(m, Message::Assistant(r) if r.stop == Stop::Refusal && r.calls.is_empty())
        ),
        "kept in the thread: {sent:?}"
    );
    let wire = anthropic::messages(sent);
    assert!(wire.iter().all(|m| m["role"] == "user"), "{wire:?}");
}

#[test]
fn a_reply_that_ran_into_the_length_limit_never_runs_its_calls() {
    let v = vault();
    let chats = Chats::default();
    // A call that came whole, but in an answer the limit cut short.
    let model = Fake::new(vec![
        Step::Reply(
            "Making it.",
            vec![("create_note", json!({"type": "card", "title": "Whole"}))],
            Stop::Length,
        ),
        Step::Reply("In smaller pieces.", vec![], Stop::End),
    ]);
    let seen = Seen::new();
    turn(&chats, &v, &model, &seen, request("c1", "Make a card"));
    assert_eq!(seen.last().kind, EventKind::Done);
    assert!(seen.of(EventKind::Tool).is_empty(), "nothing ran");
    let second = &model.sent()[1];
    assert_eq!(
        second.last(),
        Some(&Message::User(turn_loop::SMALLER.to_owned()))
    );
    assert!(matches!(&second[1], Message::Assistant(r) if r.calls.is_empty()));
}
