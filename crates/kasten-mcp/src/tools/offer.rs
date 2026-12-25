//! What the app's own chat is given: the few tools most requests need, and the
//! ones of a kind of work the conversation is about. It finds the others with
//! `find_tools`, as an agent over MCP does.

use kasten_core::Kasten;

use super::ToolSpec;
use super::finding::{arguments_words, is_misread, spec};
use crate::groups::{self, CORE, SLIDES};

/// The slide tools most changes to a deck need. There are some ninety: sent
/// together they would weigh more than everything else in a conversation.
const SLIDES_FIRST: [&str; 15] = [
    "slides_help",
    "list_decks",
    "get_deck",
    "get_slide",
    "create_deck",
    "build_deck",
    "deck_from_note",
    "add_slide",
    "delete_slides",
    "add_elements",
    "update_elements",
    "set_text",
    "set_notes",
    "lint_deck",
    "render_slide",
];

/// Tools of a group that a conversation about it seldom needs: a request has room
/// for so many tools, and `find_tools` has these when they are asked for.
const FOUND_LATER: [&str; 4] = [
    "rename_board",
    "move_board",
    "duplicate_board",
    "save_project_setup",
];

/// The few tools, then those of `groups` in the order given: what is the same
/// in every request comes first, so a provider can keep it.
pub fn offered(groups: &[&str]) -> Vec<ToolSpec> {
    let mut names: Vec<&str> = CORE.to_vec();
    for group in groups {
        let tools: &[&str] = if *group == SLIDES {
            &SLIDES_FIRST
        } else {
            groups::named(group).map_or(&[], |g| g.tools)
        };
        for tool in tools {
            if !names.contains(tool) && !FOUND_LATER.contains(tool) {
                names.push(tool);
            }
        }
    }
    names.into_iter().filter_map(spec).cloned().collect()
}

/// Whether a tool only looks, sent to the model or not.
pub fn only_reads(name: &str) -> bool {
    spec(name).is_some_and(|t| t.read_only)
}

/// The arguments a tool takes, when `error` says that the ones given could not be read.
pub fn told_arguments(name: &str, error: &str) -> Option<String> {
    is_misread(error).then(|| arguments_words(name))
}

/// The user's active skills in a line that names them, if there are any.
pub fn active_skills(k: &Kasten) -> Option<String> {
    groups::skills_for(k, "")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_chat_about_everything_stays_under_what_every_provider_takes() {
        let all: Vec<&str> = groups::GROUPS.iter().map(|g| g.name).collect();
        // OpenAI refuses a request with more than 128 tools, and the chat adds one of its own.
        assert!(offered(&all).len() < 127, "{}", offered(&all).len());
        assert_eq!(offered(&[]).len(), CORE.len());
        let slides = offered(&["slides", "boards"]);
        assert_eq!(slides.len(), CORE.len() + SLIDES_FIRST.len() + 7);
        assert_eq!(slides[0].name, offered(&[])[0].name);
        assert!(only_reads("lint_deck") && !only_reads("add_slide") && !only_reads("nothing"));
    }
}
