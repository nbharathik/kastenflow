//! Models on the person's own servers, against stand-ins on 127.0.0.1: what
//! each kind of server says of a model, which is never asked, the size and
//! the thread as Ollama's own chat takes them, and its answer read line by
//! line, also one that breaks off.

use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use serde_json::{Value, json};

use super::block_on;
use super::flaky::{Act, say, serve_acts};
use super::http::{client, header, provider};
use crate::chat::capabilities::{self, Applied, GenerationSettings, apply};
use crate::chat::errors::FailKind;
use crate::chat::http::HttpModel;
use crate::chat::local::ask::{self, OLLAMA_WINDOW};
use crate::chat::local::facts::{Facts, ModelFacts, Server};
use crate::chat::local::found::{lm_studio_at, ollama_at};
use crate::chat::local::ollama::{self, Lines, Stream};
use crate::chat::model::{Call, Failure, Image, Message, Model, Reply, Stop, ToolCall, ToolOutput};
use crate::chat::state::ChatState;
use crate::secrets::MemoryKeys;

fn show(window: u32, parameters: &str) -> Value {
    json!({
        "capabilities": ["completion", "tools"],
        "parameters": parameters,
        "model_info": {
            "general.architecture": "qwen3",
            "clip.context_length": 77,
            "qwen3.context_length": window
        }
    })
}

#[test]
fn ollama_says_what_a_model_can_and_how_much_it_reads() {
    let facts = ask::ollama_show(&show(131_072, "")).unwrap();
    assert_eq!(
        facts,
        ModelFacts {
            tools: Some(true),
            vision: Some(false),
            window: Some(OLLAMA_WINDOW),
            most: Some(131_072),
            server: Some(Server::Ollama),
        }
    );
    // The model file's own size, held to what the model can.
    let set = "stop \"<|end|>\"\nnum_ctx                        65536";
    assert_eq!(
        ask::ollama_show(&show(131_072, set)).unwrap().window,
        Some(65_536)
    );
    assert_eq!(
        ask::ollama_show(&show(8_192, set)).unwrap().window,
        Some(8_192)
    );
    // An old Ollama says nothing of tools; another server's error is no answer.
    let old = json!({"model_info": {"llama.context_length": 4096}});
    assert_eq!(ask::ollama_show(&old).unwrap().tools, None);
    assert_eq!(ask::ollama_show(&json!({"error": "no such page"})), None);
}

#[test]
fn lm_studio_and_vllm_say_how_much_a_model_reads() {
    let v0 = json!({"data": [
        {"id": "qwen/qwen3-4b", "type": "llm", "max_context_length": 40_960,
         "loaded_context_length": 8_192, "capabilities": ["tool_use"]},
        {"id": "gemma", "type": "vlm", "max_context_length": 131_072}
    ]});
    let qwen = ask::lm_studio_v0(&v0, "qwen/qwen3-4b").unwrap();
    assert_eq!((qwen.window, qwen.most), (Some(8_192), Some(40_960)));
    assert_eq!((qwen.tools, qwen.vision), (Some(true), Some(false)));
    let gemma = ask::lm_studio_v0(&v0, "gemma").unwrap();
    assert_eq!((gemma.window, gemma.vision), (Some(131_072), Some(true)));
    assert_eq!(gemma.tools, None);
    assert_eq!(ask::lm_studio_v0(&v0, "other"), None);

    let v1 = json!({"models": [{
        "key": "qwen/qwen3-4b", "max_context_length": 40_960,
        "loaded_instances": [{"id": "mine", "config": {"context_length": 16_384}}],
        "capabilities": {"vision": false, "trained_for_tool_use": true}
    }]});
    for name in ["qwen/qwen3-4b", "mine"] {
        let qwen = ask::lm_studio_v1(&v1, name).unwrap();
        assert_eq!((qwen.window, qwen.tools), (Some(16_384), Some(true)));
    }

    let list = json!({"data": [{"id": "llama", "max_model_len": 32_000}]});
    let llama = ask::vllm(&list, "llama").unwrap();
    assert_eq!((llama.window, llama.tools), (Some(32_000), None));
    assert_eq!(
        ask::vllm(&json!({"data": [{"id": "llama"}]}), "llama"),
        None
    );
}

#[test]
fn only_a_server_of_the_persons_own_is_asked() {
    for url in [
        "https://api.openai.com/v1/chat/completions",
        "https://llm.example/v1/chat/completions",
        "http://8.8.8.8/v1/chat/completions",
    ] {
        assert_eq!(ask::origin(url), None, "{url}");
        let facts = Facts::default();
        let known = block_on(ask::known(&facts, &client(), url, "m", Some("sk")));
        assert_eq!(known, ModelFacts::default());
        assert!(ask::ollama_chat(url).is_none());
    }
    assert_eq!(
        ask::ollama_chat("http://192.168.1.20:11434/v1/chat/completions").as_deref(),
        Some("http://192.168.1.20:11434/api/chat")
    );
}

#[test]
fn a_server_is_asked_once_with_its_key_and_one_that_is_away_is_remembered() {
    let (base, server) = serve_acts(vec![
        say(404, "{}"),
        say(404, "{}"),
        say(404, "{}"),
        say(
            200,
            r#"{"data": [{"id": "llama", "max_model_len": 32000}]}"#,
        ),
    ]);
    let url = format!("{base}/v1/chat/completions");
    let facts = Facts::default();
    let ask = || {
        block_on(ask::known(
            &facts,
            &client(),
            &url,
            "llama",
            Some("sk-mine"),
        ))
    };
    assert_eq!(ask().server, Some(Server::Vllm));
    assert_eq!(ask().window, Some(32_000));
    let taken = server.join().unwrap();
    let lines: Vec<_> = taken
        .iter()
        .map(|t| t.head.lines().next().unwrap().to_owned())
        .collect();
    assert_eq!(
        lines,
        [
            "POST /api/show HTTP/1.1",
            "GET /api/v0/models HTTP/1.1",
            "GET /api/v1/models HTTP/1.1",
            "GET /v1/models HTTP/1.1"
        ]
    );
    assert!(
        taken
            .iter()
            .all(|t| header(&t.head, "authorization") == Some("Bearer sk-mine"))
    );
    // The server is gone now: what it said is still known.
    facts.ask_again(&base, "llama");
    assert_eq!(ask().window, Some(32_000));
}

const LINES: &str = concat!(
    r#"{"message":{"role":"assistant","content":"","thinking":"Hm, "},"done":false}"#,
    "\n",
    r#"{"message":{"role":"assistant","content":"Grüße, "},"done":false}"#,
    "\n",
    r#"{"message":{"role":"assistant","content":"here."},"done":false}"#,
    "\n",
    r#"{"message":{"role":"assistant","content":"","tool_calls":[{"function":{"name":"search","arguments":{"query":"a"}}}]},"done":false}"#,
    "\n",
    r#"{"message":{"role":"assistant","content":""},"done":true,"done_reason":"stop","prompt_eval_count":26,"eval_count":9}"#,
    "\n",
);

fn read(text: &str, size: usize) -> (Stream, Option<String>) {
    let (mut lines, mut stream) = (Lines::default(), Stream::default());
    let mut events = Vec::new();
    for chunk in text.as_bytes().chunks(size) {
        events.extend(lines.push(chunk));
    }
    events.extend(lines.finish());
    let failed = events.iter().find_map(|e| stream.event(e).err());
    (stream, failed)
}

#[test]
fn an_answer_is_read_line_by_line_however_it_is_cut() {
    for size in [1, 7, 4096] {
        let (stream, failed) = read(LINES, size);
        assert_eq!(failed, None);
        assert!(stream.ended() && stream.complete() && stream.call_done());
        let used = stream.used().unwrap();
        assert_eq!((used.input, used.output, used.requests), (26, 9, 1));
        let reply = stream.reply(false);
        assert_eq!(reply.text, "Grüße, here.");
        assert_eq!(reply.stop, Stop::Tools);
        assert_eq!(reply.calls[0].name, "search");
        assert_eq!(reply.calls[0].input().unwrap(), json!({"query": "a"}));
        assert!(reply.calls[0].id.starts_with("call_"));
    }
    let (long, _) = read(
        "{\"message\":{\"content\":\"x\"},\"done\":true,\"done_reason\":\"length\"}",
        9,
    );
    assert_eq!(long.reply(false).stop, Stop::Length);
    let (half, _) = read(&LINES[..LINES.len() / 3], 50);
    assert!(!half.complete() && half.used().is_none());
    let (stream, failed) = read("{\"error\":\"model runner has stopped\"}\n", 5);
    assert_eq!(failed.as_deref(), Some("model runner has stopped"));
    assert!(stream.error().is_some());

    let mut endless = Lines::default();
    for _ in 0..5 {
        assert!(endless.push(&vec![b'x'; 1 << 20]).is_empty());
    }
    assert!(endless.overflowed() && endless.finish().is_empty());
}

#[test]
fn the_thread_goes_to_ollama_as_it_takes_it() {
    let picture = Image {
        id: "p".into(),
        name: "a.png".into(),
        mime: "image/png".into(),
        data: "QUJD".into(),
    };
    let call = |id: &str, arguments: &str| ToolCall {
        id: id.into(),
        name: "search".into(),
        arguments: arguments.into(),
    };
    let thread = [
        Message::UserImages {
            text: "What is this?".into(),
            images: vec![picture],
        },
        Message::Assistant(Reply {
            text: String::new(),
            calls: vec![call("1", r#"{"query":"a"}"#), call("2", "{broken")],
            stop: Stop::Tools,
            blocks: None,
            items: None,
        }),
        Message::Results(vec![ToolOutput {
            id: "2".into(),
            content: "no such note".into(),
            is_error: true,
            images: vec![],
        }]),
    ];
    assert_eq!(
        json!(ollama::messages("Be brief.", &thread)),
        json!([
            {"role": "system", "content": "Be brief."},
            {"role": "user", "content": "What is this?", "images": ["QUJD"]},
            {"role": "assistant", "content": "", "tool_calls": [
                {"function": {"name": "search", "arguments": {"query": "a"}}},
                {"function": {"name": "search", "arguments": {}}}
            ]},
            {"role": "tool", "content": "Error: no such note", "tool_name": "search"}
        ])
    );
}

fn ask_model(model: &HttpModel) -> Result<Reply, Box<Failure>> {
    let thread = [Message::User("Hello".to_owned())];
    let call = Call {
        system: "",
        messages: &thread,
        tools: &[],
    };
    block_on(model.reply(&call, &|_| {}, &AtomicBool::new(false))).map_err(Box::new)
}

/// A model at a stand-in server, known to the app's state as any other is.
fn known_model(base: &str, settings: Option<GenerationSettings>) -> HttpModel {
    let state = ChatState::new(Arc::new(MemoryKeys::default()));
    let provider = provider("openai", &format!("{base}/v1"));
    let model = HttpModel::new(client(), &provider, None, "qwen3").unwrap();
    let model = block_on(state.knowing(model));
    apply(model, settings.as_ref(), false).unwrap()
}

#[test]
fn ollama_is_told_how_much_to_read_and_the_persons_size_wins() {
    let own = GenerationSettings {
        context_tokens: Some(16_384),
        temperature: Some(0.5),
        ..GenerationSettings::default()
    };
    for (settings, tokens) in [(None, OLLAMA_WINDOW), (Some(own), 16_384)] {
        let (base, server) = serve_acts(vec![
            say(200, show(131_072, "").to_string()),
            say(200, LINES),
        ]);
        let temperature = settings.as_ref().and_then(|s| s.temperature);
        let model = known_model(&base, settings);
        assert_eq!(capabilities::of(&model).context_window, OLLAMA_WINDOW);
        assert_eq!(ask_model(&model).unwrap().text, "Grüße, here.");
        let taken = server.join().unwrap();
        assert!(taken[1].head.starts_with("POST /api/chat "));
        let body = taken[1].json();
        assert_eq!(body["options"]["num_ctx"], tokens);
        assert_eq!(body["options"]["num_predict"], 4096);
        assert_eq!(body["options"]["temperature"].as_f64(), temperature);
        assert_eq!(body["stream"], true);
        assert!(body.get("tools").is_none());
    }
}

#[test]
fn an_answer_that_breaks_off_is_asked_for_again_and_an_error_is_said() {
    let (base, server) = serve_acts(vec![
        say(200, show(4_096, "").to_string()),
        Act::Trail(LINES[..150].to_owned()),
        say(200, LINES),
    ]);
    let reply = ask_model(&known_model(&base, None)).unwrap();
    assert_eq!(reply.text, "Grüße, here.");
    assert_eq!(server.join().unwrap().len(), 3);

    let (base, server) = serve_acts(vec![
        say(200, show(4_096, "").to_string()),
        say(200, "{\"error\":\"the model needs more memory\"}\n"),
    ]);
    let failure = ask_model(&known_model(&base, None)).unwrap_err();
    server.join().unwrap();
    assert_ne!(failure.kind, FailKind::Connection);
    let said = format!("{} {:?}", failure.message, failure.detail);
    assert!(said.contains("the model needs more memory"), "{said}");
}

#[test]
fn a_size_is_checked_against_what_the_model_can_read() {
    let caps = |url: &str, facts: ModelFacts| {
        let model = HttpModel::new(client(), &provider("openai", url), None, "m").unwrap();
        capabilities::of(&model.with_known(facts))
    };
    let facts = ModelFacts {
        tools: Some(false),
        vision: Some(true),
        window: Some(8_192),
        most: Some(40_960),
        server: Some(Server::LmStudio),
    };
    let local = caps("http://localhost:1234/v1", facts);
    assert!(local.window_known && local.vision && local.vision_known);
    assert_eq!((local.context_window, local.tools), (8_192, Some(false)));
    assert_eq!(local.context_range.unwrap().max, 40_960);
    let unknown = caps("http://localhost:1234/v1", ModelFacts::default());
    assert!(!unknown.window_known);
    let range = unknown.context_range.unwrap();
    assert_eq!((range.min, range.max), (2_048, 1_000_000));
    let official = caps("https://api.openai.com/v1", ModelFacts::default());
    assert_eq!(official.context_range, None);

    let sized = |tokens, url: &str| {
        let model = HttpModel::new(client(), &provider("openai", url), None, "m").unwrap();
        let settings = GenerationSettings {
            context_tokens: Some(tokens),
            ..GenerationSettings::default()
        };
        apply(model.with_known(facts), Some(&settings), false).map(|m| m.applied().context)
    };
    assert_eq!(sized(40_960, "http://localhost:1234/v1"), Ok(Some(40_960)));
    let refused = sized(40_961, "http://localhost:1234/v1").unwrap_err();
    assert!(refused.contains("between 2048 and 40960"), "{refused}");
    assert!(sized(8_192, "https://api.openai.com/v1").is_err());
    assert_eq!(Applied::default().context, None);
}

#[test]
fn a_running_server_is_found_with_the_models_that_can_chat() {
    let tags = json!({"models": [
        {"name": "old:7b", "modified_at": "2025-01-01T00:00:00Z", "size": 9, "details": {"family": "llama"}},
        {"name": "nomic-embed-text:latest", "modified_at": "2025-05-01T00:00:00Z", "details": {"family": "nomic-bert"}},
        {"name": "new:4b", "modified_at": "2025-04-01T00:00:00Z", "size": 3, "details": {"family": "gemma"}}
    ]});
    // Neither says more of its models here, so the newest comes first.
    let (base, server) = serve_acts(vec![
        say(200, tags.to_string()),
        say(404, "{}"),
        say(404, "{}"),
    ]);
    let found = block_on(ollama_at(&client(), &base)).unwrap();
    assert_eq!(found.models.unwrap(), ["new:4b", "old:7b"]);
    assert_eq!(found.base_url, Some("http://localhost:11434/v1"));
    server.join().unwrap();

    let (base, server) = serve_acts(vec![
        say(200, r#"{"models": [{"name": "a:1b"}]}"#),
        say(200, show(4_096, "").to_string()),
    ]);
    let found = block_on(ollama_at(&client(), &base)).unwrap();
    assert_eq!(found.models.unwrap(), ["a:1b"]);
    server.join().unwrap();

    let (base, server) = serve_acts(vec![say(200, r#"{"models": []}"#)]);
    let found = block_on(ollama_at(&client(), &base)).unwrap();
    assert_eq!(found.models.unwrap(), Vec::<String>::new());
    server.join().unwrap();

    let list = r#"{"data": [{"id": "text-embedding-nomic"}, {"id": "qwen/qwen3-4b"}]}"#;
    let (base, server) = serve_acts(vec![say(200, list)]);
    let found = block_on(lm_studio_at(&client(), &base)).unwrap();
    assert_eq!(found.models.unwrap(), ["qwen/qwen3-4b"]);
    server.join().unwrap();
}
