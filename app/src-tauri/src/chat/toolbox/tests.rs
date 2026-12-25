use super::*;
use crate::chat::model::{Reply, Stop};

const OPENAI: Limits = Limits {
    count: Some(MOST_TOOLS),
    window: 128_000,
};

fn names(tools: &ToolBox) -> Vec<String> {
    tools.sent().into_iter().map(|t| t.name).collect()
}

fn catalogue() -> Vec<ToolSpec> {
    kasten_mcp::tools::specs()
        .into_iter()
        .filter(|tool| !FOR_AGENTS.contains(&tool.name.as_str()))
        .collect()
}

#[test]
fn never_more_tools_than_the_service_takes_whatever_is_found() {
    let tools = ToolBox::new(catalogue(), OPENAI, false);
    let sent = names(&tools);
    assert!(sent.len() <= MOST_TOOLS / 2 + 1, "{}", sent.len());
    for needed in ["search", "read_note", "append", plan::TOOL, FIND] {
        assert!(sent.iter().any(|n| n == needed), "{needed}");
    }
    for group in groups::names(&catalogue()) {
        tools.find(&json!({ "group": group })).unwrap();
        let sent = names(&tools);
        assert!(sent.len() <= MOST_TOOLS, "{group}: {}", sent.len());
        let mut once = sent.clone();
        once.sort();
        once.dedup();
        assert_eq!(once.len(), sent.len(), "a tool is sent twice");
        assert_eq!(
            sent[..5],
            names(&ToolBox::new(catalogue(), OPENAI, false))[..5]
        );
    }
}

#[test]
fn a_service_without_a_limit_gets_them_all_and_needs_no_search() {
    let limits = Limits {
        count: None,
        window: 200_000,
    };
    let tools = ToolBox::new(catalogue(), limits, false);
    assert_eq!(tools.sent().len(), catalogue().len() + 1);
    assert!(!names(&tools).contains(&FIND.to_owned()));
}

#[test]
fn no_tool_runs_another_by_name() {
    for look in [false, true] {
        let tools = ToolBox::new(kasten_mcp::tools::specs(), OPENAI, look);
        assert!(tools.get("use_tool").is_none());
        assert!(tools.find(&json!({"query": "use tool"})).is_ok());
        assert!(!names(&tools).contains(&"use_tool".to_owned()));
    }
}

#[test]
fn a_small_window_keeps_most_of_itself_for_the_chat() {
    for window in [4_096, 8_192, 32_768] {
        let limits = Limits {
            count: Some(MOST_TOOLS),
            window,
        };
        let tools = ToolBox::new(catalogue(), limits, false);
        tools.find(&json!({"group": "slides"})).unwrap();
        let weighs: usize = tools.sent().iter().map(weight).sum();
        assert!(weighs <= window / 2, "{window}: {weighs}");
        assert!(names(&tools).contains(&"search".to_owned()), "{window}");
    }
}

#[test]
fn words_find_a_tool_and_what_was_used_is_there_in_the_next_turn() {
    let tools = ToolBox::new(catalogue(), OPENAI, false);
    assert!(!names(&tools).contains(&"merge_cells".to_owned()));
    let said = tools
        .find(&json!({"query": "merge the table cells"}))
        .unwrap();
    assert!(said.contains("merge_cells"), "{said}");
    assert!(names(&tools).contains(&"merge_cells".to_owned()));
    assert!(tools.find(&json!({"query": "zzz"})).is_err());
    assert!(tools.find(&json!({})).is_err());

    let later = ToolBox::new(catalogue(), OPENAI, false);
    let call = |name: &str, arguments: &str| ToolCall {
        id: "1".to_owned(),
        name: name.to_owned(),
        arguments: arguments.to_owned(),
    };
    later.recall(&[Message::Assistant(Reply {
        text: String::new(),
        calls: vec![
            call("latex_build", "{}"),
            call(FIND, r#"{"query":"merge cells"}"#),
        ],
        stop: Stop::Tools,
        blocks: None,
        items: None,
    })]);
    let sent = names(&later);
    assert!(sent.contains(&"latex_build".to_owned()));
    assert!(sent.contains(&"merge_cells".to_owned()));
}

#[test]
fn what_a_message_attaches_brings_its_tools() {
    let tools = ToolBox::new(catalogue(), OPENAI, false);
    let text = "<context>\n<diagram path=\"a\">x</diagram>\n</context>\n\nTidy it";
    tools.recall(&[Message::User(text.to_owned())]);
    assert!(names(&tools).contains(&"diagram_edit".to_owned()));
}

#[test]
fn a_chat_that_only_looks_has_no_tool_that_writes() {
    let writes: Vec<String> = catalogue()
        .into_iter()
        .filter(|t| !t.read_only)
        .map(|t| t.name)
        .collect();
    assert!(writes.contains(&"append".to_owned()));
    for limits in [
        OPENAI,
        Limits {
            count: None,
            window: 1_000_000,
        },
    ] {
        let tools = ToolBox::new(catalogue(), limits, true);
        for group in ["notes", "slides", "boards"] {
            let _ = tools.find(&json!({ "group": group }));
        }
        let sent = names(&tools);
        assert!(sent.contains(&"read_note".to_owned()));
        for name in &writes {
            assert!(!sent.contains(name), "{name}");
            assert!(tools.get(name).is_none(), "{name}");
            assert!(tools.refusal(name).contains("Look only"));
        }
    }
}

#[test]
fn every_tool_of_the_core_exists() {
    let mut known: Vec<String> = catalogue().into_iter().map(|t| t.name).collect();
    known.push(plan::TOOL.to_owned());
    for name in groups::CORE {
        assert!(known.iter().any(|k| k == name), "{name}");
    }
}
