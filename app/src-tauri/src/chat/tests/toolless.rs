//! Services that take fewer tools, or none: what is sent to them, that a
//! model without tools still answers, and what a chat's requests add up to.

use std::sync::Arc;

use serde_json::{Value, json};

use super::flaky::{Taken, say, serve_acts};
use super::http::{client, provider};
use super::turns::request;
use super::{Scratch, Seen, block_on, vault};
use crate::chat::check::check;
use crate::chat::http::HttpModel;
use crate::chat::local::facts::Facts;
use crate::chat::model::Used;
use crate::chat::threads::{self, Chats, Profile};
use crate::chat::toolless::{CODE, NOTICE};
use crate::chat::{EventKind, Events, capabilities};

const REFUSED: &str = r#"{"error":{"message":"registry.ollama.ai/library/small does not support tools","type":"api_error"}}"#;

fn answer(words: &str) -> String {
    let chunk = json!({"choices": [{"delta": {"content": words}, "finish_reason": "stop"}]});
    let usage = json!({"choices": [], "usage": {"prompt_tokens": 100, "completion_tokens": 7,
        "prompt_tokens_details": {"cached_tokens": 40}}});
    format!("data: {chunk}\n\ndata: {usage}\n\ndata: [DONE]\n\n")
}

fn model(base: &str, facts: &Arc<Facts>) -> HttpModel {
    let provider = provider("openai", &format!("{base}/v1"));
    HttpModel::new(client(), &provider, None, "small")
        .unwrap()
        .with_facts(Arc::clone(facts))
}

fn tools_of(taken: &Taken) -> usize {
    let body: Value = serde_json::from_str(&taken.body).unwrap();
    body["tools"].as_array().map_or(0, Vec::len)
}

#[test]
fn a_model_that_refuses_tools_answers_without_them_and_it_is_remembered() {
    let v = vault();
    let chats = Chats::default();
    let facts = Arc::new(Facts::default());
    let (base, server) = serve_acts(vec![
        say(400, REFUSED),
        say(200, answer("Hello")),
        say(200, answer("Again")),
    ]);
    let ask = |text: &str| {
        let model = model(&base, &facts);
        let profile = Profile::of(&capabilities::of(&model));
        let seen = Seen::new();
        let events: Arc<dyn Events> = seen.clone();
        let sent = request("c1", text);
        let started =
            threads::send_with(&chats, Arc::clone(&v.kasten), events, model, sent, profile);
        block_on(started.unwrap().1);
        seen
    };
    let first = ask("Hi");
    assert_eq!(first.text(), "Hello");
    assert_eq!(first.last().kind, EventKind::Done);
    let notices = first.of(EventKind::Notice);
    assert_eq!(notices.len(), 1);
    assert_eq!(notices[0].text.as_deref(), Some(NOTICE));
    assert_eq!(notices[0].code.as_deref(), Some(CODE));

    // Known now: asked without tools at once, and not said again.
    let second = ask("And now?");
    assert_eq!(second.text(), "Again");
    assert!(second.of(EventKind::Notice).is_empty());
    let sum = second.of(EventKind::Used).last().unwrap().used;
    assert_eq!(
        sum,
        Some(Used {
            input: 200,
            output: 14,
            cached: 80,
            requests: 2
        })
    );

    let taken = server.join().unwrap();
    assert!(
        (1..=128).contains(&tools_of(&taken[0])),
        "{}",
        tools_of(&taken[0])
    );
    assert_eq!((tools_of(&taken[1]), tools_of(&taken[2])), (0, 0));
    assert!(taken[1].body.contains("You have no tools"));
}

#[test]
fn a_test_sends_what_a_chat_sends_and_tries_tools_again() {
    let facts = Arc::new(Facts::default());
    let (base, server) = serve_acts(vec![
        say(400, REFUSED),
        say(200, answer("OK")),
        say(200, answer("OK")),
    ]);
    let first = block_on(check(&model(&base, &facts), "small"));
    assert!(first.ok, "{}", first.message);
    assert!(first.message.contains(NOTICE), "{}", first.message);
    // The model was changed on its server: the next test finds out.
    let second = block_on(check(&model(&base, &facts), "small"));
    assert!(second.ok);
    assert!(!second.message.contains(NOTICE), "{}", second.message);
    let taken = server.join().unwrap();
    assert!(tools_of(&taken[0]) > 1);
    assert_eq!(tools_of(&taken[1]), 0);
    assert_eq!(tools_of(&taken[2]), tools_of(&taken[0]));
}

#[test]
fn what_a_chat_used_is_saved_with_it() {
    let v = vault();
    let dir = Scratch::new();
    let used = Used {
        input: 10,
        output: 2,
        cached: 0,
        requests: 1,
    };
    let root = v.kasten.root().display().to_string();
    let store = || Arc::new(crate::chat::store::Store::open(&dir.0, &root));
    let chats = Chats::default();
    chats.use_store(store(), None);
    let model = super::Fake::new(vec![]);
    let seen = Seen::new();
    super::turns::turn(&chats, &v, &model, &seen, request("c1", "Hi"));
    chats.add_used("c1", used);
    super::turns::turn(&chats, &v, &model, &seen, request("c1", "More"));

    let later = Chats::default();
    later.use_store(store(), None);
    assert!(later.ensure_loaded("c1", &v.kasten));
    assert_eq!(later.add_used("c1", Used::default()), used);
}
