//! The `studio` tool's calls in words for the person, as the chat shows them: "Changed the file “app.js” of the Studio
//! “Trip”", and what a call set out to do. One tool with a `kind`, so the words go by the kind.

use kasten_core::note_name::without_ending;
use serde_json::Value;

use crate::latex_words::Told;

/// The tool of this file.
pub const TOOL: &str = "studio";

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default().trim()
}

fn count(n: usize, what: &str) -> String {
    format!("{n} {what}{}", if n == 1 { "" } else { "s" })
}

/// A Studio or file as the person would name it: its last part, quoted.
fn named(reference: &str, default: &str) -> String {
    let last = without_ending(reference.trim().trim_end_matches('/'))
        .rsplit('/')
        .next()
        .unwrap_or("");
    if last.is_empty() {
        default.to_owned()
    } else {
        format!("“{last}”")
    }
}

/// What a call set out to do, in words that follow "Could not" or "Waiting for review:".
pub fn action(name: &str, input: &Value) -> Option<String> {
    if name != TOOL {
        return None;
    }
    let studio = named(text(input, "project"), "the Studio");
    let file = named(text(input, "path"), "the file");
    Some(match text(input, "kind") {
        "help" => "read how to make a Studio".to_owned(),
        "create" => format!(
            "make the Studio {}",
            named(text(input, "title"), "a new one")
        ),
        "files" => format!("list the files of the Studio {studio}"),
        "read" => format!("read the file {file} of the Studio {studio}"),
        "write" => match input["files"].as_array() {
            Some(list) if list.len() > 1 => {
                format!(
                    "change {} of the Studio {studio}",
                    count(list.len(), "file")
                )
            }
            _ => format!("change the file {file} of the Studio {studio}"),
        },
        "manifest" => format!("check the manifest of the Studio {studio}"),
        "lint" => format!("check the Studio {studio}"),
        _ => format!("work on the Studio {studio}"),
    })
}

/// How a finished call went (`value` is what the tool answered); none for a tool that is not of this file.
pub fn told(name: &str, input: &Value, value: &Value) -> Option<Told> {
    if name != TOOL {
        return None;
    }
    let project = text(value, "project");
    let studio = named(
        if project.is_empty() {
            text(input, "project")
        } else {
            project
        },
        "the Studio",
    );
    let own = |path: &str| -> Vec<String> {
        (!path.is_empty())
            .then(|| path.to_owned())
            .into_iter()
            .collect()
    };
    let (summary, paths) = match text(input, "kind") {
        "help" => ("Read how to make a Studio".to_owned(), vec![]),
        "create" => {
            let done = &value["result"];
            let title = named(
                text(done, "title"),
                &named(text(input, "title"), "a new one"),
            );
            (format!("Made the Studio {title}"), own(text(done, "page")))
        }
        "files" => {
            let files = value["files"].as_array().map_or(0, Vec::len);
            (
                format!("Listed the {} of the Studio {studio}", count(files, "file")),
                vec![],
            )
        }
        "read" => (
            format!(
                "Read the file {} of the Studio {studio}",
                named(text(value, "path"), "the file")
            ),
            vec![],
        ),
        "write" => match value["results"].as_array() {
            Some(results) => {
                let made = results.iter().filter(|r| r.get("error").is_none()).count();
                let stopped = value["stopped"] == Value::Bool(true);
                (
                    format!(
                        "Changed {} of the Studio {studio}{}",
                        count(made, "file"),
                        if stopped {
                            " (one was refused, so the rest were not tried)"
                        } else {
                            ""
                        }
                    ),
                    own(project),
                )
            }
            None => (
                format!(
                    "Changed the file {} of the Studio {studio}",
                    named(text(value, "file"), &named(text(input, "path"), "the file"))
                ),
                own(project),
            ),
        },
        "manifest" => (
            if value["ok"] == Value::Bool(true) {
                format!("The manifest of the Studio {studio} reads")
            } else {
                format!("The manifest of the Studio {studio} has problems")
            },
            vec![],
        ),
        "lint" => {
            let errors = value["errors"].as_u64().unwrap_or(0) as usize;
            (
                format!("Checked the Studio {studio}: {}", count(errors, "error")),
                vec![],
            )
        }
        _ => (format!("Worked on the Studio {studio}"), vec![]),
    };
    Some(Told { summary, paths })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn calls_read_as_a_person_would_say_them_and_none_shows_the_tool_name() {
        let input = json!({"kind": "write", "project": "trip", "path": "app/app.js"});
        assert_eq!(
            action("studio", &input).as_deref(),
            Some("change the file “app.js” of the Studio “trip”")
        );
        let studio = json!({"kind": "write", "project": "trip", "path": "app/app.js"});
        let saved =
            json!({"status": "done", "file": "app/app.js", "project": "projects/trip/trip.md"});
        let told = told("studio", &studio, &saved).unwrap();
        assert_eq!(
            told.summary,
            "Changed the file “app.js” of the Studio “trip”"
        );
        assert_eq!(told.paths, ["projects/trip/trip.md"]);
        let several = json!({"results": [{"file": "a"}, {"error": "no"}], "stopped": true});
        assert!(
            super::told("studio", &studio, &several)
                .unwrap()
                .summary
                .starts_with("Changed 1 file of the Studio")
        );
        for kind in [
            "help", "create", "files", "read", "write", "manifest", "lint",
        ] {
            let said = action("studio", &json!({"kind": kind})).unwrap();
            let done = super::told("studio", &json!({"kind": kind}), &json!({})).unwrap();
            assert!(
                !said.contains('_') && !done.summary.contains('_'),
                "{kind}: {said} / {}",
                done.summary
            );
        }
        assert!(action("search", &json!({})).is_none());
        assert!(super::told("search", &json!({}), &json!({})).is_none());
    }
}
