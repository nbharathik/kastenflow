//! The `animation` tool's calls in words for the person, as the chat shows them.

use serde_json::Value;

use crate::latex_words::Told;

/// The tool of this file.
pub const TOOL: &str = "animation";

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default().trim()
}

/// The animation as the person would name it: its title, else its file.
fn named(input: &Value) -> String {
    let title = text(input, "title");
    if !title.is_empty() {
        return format!("the animation “{title}”");
    }
    let file = text(input, "path").rsplit('/').next().unwrap_or("");
    match file.trim_end_matches(".animation.svg") {
        "" => "an animation".to_owned(),
        name => format!("the animation “{name}”"),
    }
}

/// What a call set out to do, in words that follow "Could not" or "Waiting for review:".
pub fn action(name: &str, input: &Value) -> Option<String> {
    if name != TOOL {
        return None;
    }
    Some(match text(input, "action") {
        "help" => "read how to write an animation".to_owned(),
        "make" => format!("make {}", named(input)),
        "change" => format!("change {}", named(input)),
        _ => format!("look at {}", named(input)),
    })
}

/// How a finished call went; none for a tool that is not of this file.
pub fn told(name: &str, input: &Value, value: &Value) -> Option<Told> {
    if name != TOOL {
        return None;
    }
    let what = named(input);
    let summary = match text(input, "action") {
        "help" => "Read how to write an animation".to_owned(),
        "make" => format!("Made {what}"),
        "change" => format!("Changed {what}"),
        _ => format!("Looked at {what}"),
    };
    let done = &value["result"];
    // On a slide the answer is the deck's, with the file under `animation`.
    let paths = [
        text(done, "in"),
        text(done, "path"),
        text(&done["animation"], "file"),
    ]
    .into_iter()
    .filter(|path| !path.is_empty())
    .map(str::to_owned)
    .collect();
    Some(Told { summary, paths })
}
