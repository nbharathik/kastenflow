//! The tools a turn is sent: the few most requests need, the plan, and those
//! of the kinds of work the conversation holds something of (a deck, a board,
//! a diagram, a LaTeX file the person attached). The model finds the others
//! with `find_tools`. A provider refuses a request with too many, and every
//! one sent is read, and paid for, at every step.

use kasten_mcp::tools::{ToolSpec, offered};

use super::model::Message;
use super::plan;

/// What an attached piece of context begins with, and the tools for it.
const ABOUT: [(&str, &str); 5] = [
    ("<slide ", "slides"),
    ("<deck ", "slides"),
    ("<board ", "boards"),
    ("<diagram ", "diagrams"),
    ("<latex ", "latex"),
];

/// The kinds of work the thread is about, in the order they came up, so what
/// was sent before stays as it was and a new kind is added after it.
fn groups(messages: &[Message]) -> Vec<&'static str> {
    let mut found = Vec::new();
    for text in messages.iter().filter_map(Message::user_text) {
        for (tag, group) in ABOUT {
            if text.contains(tag) && !found.contains(&group) {
                found.push(group);
            }
        }
    }
    found
}

pub fn tools(messages: &[Message]) -> Vec<ToolSpec> {
    let groups = groups(messages);
    let mut tools = offered(&groups);
    // The plan stands with the few, before what a conversation adds.
    tools.insert(offered(&[]).len(), plan::spec());
    tools
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(tools: &[ToolSpec]) -> Vec<&str> {
        tools.iter().map(|t| t.name.as_str()).collect()
    }

    #[test]
    fn a_question_is_sent_few_tools_and_a_slide_brings_its_own() {
        let mut thread = vec![Message::User("What did I plan for May?".to_owned())];
        let few = tools(&thread);
        let few = names(&few);
        assert!(few.len() < 40, "{few:?}");
        for name in ["search", "edit_page", "find_tools", "use_tool", plan::TOOL] {
            assert!(few.contains(&name), "{name}");
        }
        thread.push(Message::User(
            "<context>\n<slide deck=\"library/a.deck\" id=\"s1\">\n</slide>\n</context>".to_owned(),
        ));
        let more = tools(&thread);
        let more = names(&more);
        assert!(more.contains(&"update_elements") && !more.contains(&"latex_edit"));
        assert_eq!(
            more[..few.len()],
            few[..],
            "what was sent before comes first"
        );
    }

    #[test]
    fn a_thread_about_everything_is_never_too_much_for_a_provider() {
        let all = ABOUT.map(|(tag, _)| format!("{tag}x>")).concat();
        assert!(tools(&[Message::User(all)]).len() < 128);
    }
}
