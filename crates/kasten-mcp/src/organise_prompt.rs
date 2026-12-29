//! "Organise a project" as an MCP prompt: a request the person picks in their
//! assistant's own menu, already in words.

use kasten_core::Kasten;
use rmcp::model::{
    GetPromptRequestParams, GetPromptResult, Prompt, PromptArgument, PromptMessage, Role,
};

const ORGANISE: &str = "organise_project";
const ABOUT: &str = "Looks through a project and proposes one plan: what to merge, move, rename, split and link. You tick what you want.";

/// The prompt as `prompts/list` shows it.
pub(crate) fn prompt() -> Prompt {
    let project = PromptArgument::new("project")
        .with_description("The project's title")
        .with_required(true);
    Prompt::new(ORGANISE, Some(ABOUT), Some(vec![project])).with_title("Organise a project")
}

/// What the assistant is asked to do with the project that `which` names.
fn organise(which: &str) -> String {
    format!(
        "{which}

1. Read it with `project_outline`, and call `organise_project` with only the project: it answers what simple rules found (copies, broken links, empty pages, poor names). Use `find_tools` if you do not see these tools.
2. Read the pages you are not sure about with `read_note`. Leave locked pages alone.
3. Send one plan with `organise_project`: every change in `changes`, each with a `why` of a few words, and in `note` what the plan is after in one sentence.

Propose only what clearly makes the project easier to use, in my own words and names. Prefer merging to the trash. Change nothing with other tools: I look through the plan and tick what I want. Then tell me in two or three lines what the plan does and what you were not sure about."
    )
}

/// The prompt filled in, when it is the one asked for. With no project, or one
/// that is not there, the assistant is told to ask which.
pub(crate) fn answer(kasten: &Kasten, request: &GetPromptRequestParams) -> Option<GetPromptResult> {
    if request.name.trim() != ORGANISE {
        return None;
    }
    let project = request
        .arguments
        .as_ref()
        .and_then(|given| given.get("project")?.as_str())
        .map(str::trim)
        .unwrap_or_default();
    let which = match crate::tools::project_named(kasten, project) {
        Ok(title) => format!("Organise my KastenFlow project “{title}”."),
        Err(_) if project.is_empty() => {
            "Organise one of my KastenFlow projects. Ask me which one first.".to_owned()
        }
        Err(_) => format!(
            "Organise one of my KastenFlow projects. I called it “{project}”, but there is no such project: ask me which one I mean first."
        ),
    };
    let asked = PromptMessage::new_text(Role::User, organise(&which));
    Some(GetPromptResult::new(vec![asked]).with_description(ABOUT))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_prompt_names_only_tools_that_exist() {
        let text = organise("Trip");
        for word in [
            "project_outline",
            "organise_project",
            "read_note",
            "find_tools",
        ] {
            assert!(text.contains(&format!("`{word}`")), "{word}");
            assert!(
                crate::tools::specs().iter().any(|t| t.name == word),
                "{word}"
            );
        }
        assert_eq!(prompt().name, ORGANISE);
    }
}
