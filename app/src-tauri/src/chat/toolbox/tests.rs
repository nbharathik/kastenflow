use super::*;

const OPENAI: Limits = Limits {
    count: Some(MOST_TOOLS),
    window: 128_000,
};

fn names(tools: &ToolBox) -> Vec<&str> {
    tools.sent().iter().map(|t| t.name.as_str()).collect()
}

/// A thread about everything a chat can be about.
fn everything() -> Vec<Message> {
    let about = "<slide x><board x><diagram x><latex x>";
    vec![Message::User(format!("<context>{about}</context> Tidy"))]
}

#[test]
fn never_more_tools_than_the_service_takes() {
    for look in [false, true] {
        for thread in [Vec::new(), everything()] {
            let tools = ToolBox::new(&thread, OPENAI, look);
            let mut once = names(&tools);
            assert!(once.len() <= MOST_TOOLS, "{}", once.len());
            for needed in ["search", "read_note", plan::TOOL] {
                assert!(once.contains(&needed), "{needed}");
            }
            once.sort_unstable();
            once.dedup();
            assert_eq!(once.len(), tools.sent().len(), "a tool is sent twice");
        }
    }
}

#[test]
fn a_small_window_keeps_most_of_itself_for_the_chat() {
    for window in [4_096, 8_192, 32_768] {
        let limits = Limits {
            count: Some(MOST_TOOLS),
            window,
        };
        for look in [false, true] {
            let tools = ToolBox::new(&everything(), limits, look);
            let weighs: usize = tools.sent().iter().map(weight).sum();
            assert!(weighs <= window / 2, "{window}: {weighs}");
            assert!(names(&tools).contains(&"search"), "{window}");
            // What was left out can still be found and run.
            assert_eq!(names(&tools).contains(&"use_tool"), !look, "{window}");
        }
    }
}

#[test]
fn a_chat_that_only_looks_has_no_tool_that_writes() {
    let writes: Vec<String> = kasten_mcp::tools::specs()
        .into_iter()
        .filter(|t| !t.read_only)
        .map(|t| t.name)
        .collect();
    // It could run any other.
    assert!(writes.contains(&"use_tool".to_owned()) && writes.contains(&"append".to_owned()));
    let tools = ToolBox::new(&everything(), OPENAI, true);
    assert!(names(&tools).contains(&"read_note"));
    for name in &writes {
        assert!(!names(&tools).contains(&name.as_str()), "{name}");
        assert!(tools.get(name).is_none(), "{name}");
        assert!(tools.refusal(name).contains("Look only"));
    }
}

#[test]
fn a_tool_that_was_not_sent_may_be_run() {
    let tools = ToolBox::new(&[], OPENAI, false);
    assert!(!names(&tools).contains(&"merge_cells"));
    assert!(tools.get("merge_cells").is_some());
    assert!(tools.get("no_such_tool").is_none());
}
