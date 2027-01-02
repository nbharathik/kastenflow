//! The two tools that reach the ones an agent was not sent: `find_tools` says
//! what there is (by a group's name, by tools' names, or by what the agent
//! wants to do) and `use_tool` calls it. A program that reads tools in its own
//! process (`tools::call_full`) and the MCP server both go through here.

use kasten_core::{Kasten, Result};
use rmcp::model::{CallToolResult, ContentBlock};
use serde_json::{Map, Value, json};

use super::ToolSpec;
use crate::groups::{self, FINDERS, GROUPS, Group};
use crate::params_reshape::{FindToolsArgs, UseToolArgs};
use crate::plugins;

/// The most tools a search gives with their arguments; the next ones by name only.
const WITH_ARGUMENTS: usize = 5;
const BY_NAME: usize = 8;
/// A group whose tools together say no more than this (in bytes) comes with their arguments at once.
const WHOLE_GROUP: usize = 9_000;

/// The tools there are, each once, by name.
fn all() -> &'static [ToolSpec] {
    static ALL: std::sync::OnceLock<Vec<ToolSpec>> = std::sync::OnceLock::new();
    ALL.get_or_init(super::specs)
}

pub(crate) fn spec(name: &str) -> Option<&'static ToolSpec> {
    all().iter().find(|t| t.name == name)
}

/// Whether the vault offers the tool now: its plugin is on, and `request_smart_pages` only while smart pages are off.
fn offered(k: &Kasten, name: &str) -> bool {
    match plugins::owner_of(name) {
        Some(id) => plugins::is_on(k, id),
        None if name == "request_smart_pages" => !k.smart_enabled_anywhere(),
        None => true,
    }
}

/// The names of a group's tools that the vault offers.
pub(crate) fn names_of(k: &Kasten, group: &Group) -> Vec<&'static str> {
    all()
        .iter()
        .map(|t| t.name.as_str())
        .filter(|name| groups::of_tool(name).is_some_and(|g| g.name == group.name))
        .filter(|name| offered(k, name))
        .collect()
}

/// The first sentence of a description.
fn first_sentence(text: &str) -> &str {
    match text.find(". ") {
        Some(at) => &text[..=at],
        None => text,
    }
}

fn whole(tool: &ToolSpec) -> Value {
    json!({ "name": tool.name, "about": tool.description, "arguments": tool.input_schema })
}

fn brief(tool: &ToolSpec) -> Value {
    json!({ "name": tool.name, "about": first_sentence(&tool.description) })
}

/// The groups, for an agent that asks for nothing in particular.
fn list_groups(k: &Kasten) -> Value {
    let groups: Vec<Value> = GROUPS
        .iter()
        .map(|g| (g, names_of(k, g)))
        .filter(|(_, tools)| !tools.is_empty())
        .map(|(g, tools)| json!({ "group": g.name, "for": g.about, "tools": tools.len() }))
        .collect();
    json!({
        "groups": groups,
        "next": "Call find_tools with a group's name for its tools and how they are used together, or say in a few words what you want to do.",
    })
}

fn one_group(k: &Kasten, group: &Group) -> Value {
    let tools: Vec<&ToolSpec> = names_of(k, group).into_iter().filter_map(spec).collect();
    let config = k.config();
    let mut guide = groups::guide(
        group,
        config.plugin_enabled("diagrams"),
        config.plugin_enabled("latex"),
    );
    if let Some(skills) = groups::skills_for(k, group.name) {
        guide = format!("{skills}\n\n{guide}");
    }
    let full: Vec<Value> = tools.iter().map(|t| whole(t)).collect();
    let small = full.iter().map(|t| t.to_string().len()).sum::<usize>() <= WHOLE_GROUP;
    let mut out = json!({ "group": group.name });
    if !guide.trim().is_empty() {
        out["how"] = json!(guide.trim());
    }
    if small {
        out["tools"] = json!(full);
    } else {
        out["tools"] = Value::Array(tools.iter().map(|t| brief(t)).collect());
        out["next"] =
            json!("Call find_tools with the names of the ones you need to see their arguments.");
    }
    out
}

/// A word without its ending, so "merging pages" finds "merge a page".
fn stem(word: &str) -> String {
    let word = word.to_lowercase();
    for ending in ["ing", "es", "ed", "s", "e"] {
        if let Some(short) = word.strip_suffix(ending)
            && short.chars().count() >= 3
        {
            return short.to_owned();
        }
    }
    word
}

fn stems(text: &str) -> Vec<String> {
    /// Words that tell one tool from another in no request.
    const EMPTY: [&str; 24] = [
        "a", "an", "and", "the", "to", "of", "in", "on", "for", "with", "my", "me", "all", "it",
        "is", "how", "do", "can", "from", "into", "this", "that", "use", "tool",
    ];
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty() && !EMPTY.contains(&w.to_lowercase().as_str()))
        .map(stem)
        .collect()
}

/// How well a tool answers the words asked for: its name counts most, then its first sentence, then what its group is for.
fn score(tool: &ToolSpec, wanted: &[String]) -> usize {
    let name = stems(&tool.name);
    let lead = stems(first_sentence(&tool.description));
    let rest = stems(&tool.description);
    let group = groups::of_tool(&tool.name).map_or_else(Vec::new, |g| {
        let mut words = stems(g.about);
        words.extend(stems(g.name));
        words
    });
    wanted
        .iter()
        .map(|w| {
            if name.contains(w) {
                9
            } else if lead.contains(w) {
                5
            } else if rest.contains(w) {
                2
            } else {
                usize::from(group.contains(w))
            }
        })
        .sum()
}

fn searched(k: &Kasten, query: &str) -> Value {
    let wanted = stems(query);
    let mut found: Vec<(usize, &ToolSpec)> = all()
        .iter()
        .filter(|t| !FINDERS.contains(&t.name.as_str()) && offered(k, &t.name))
        .map(|t| (score(t, &wanted), t))
        .filter(|(score, _)| *score > 1)
        .collect();
    found.sort_by(|(x, a), (y, b)| y.cmp(x).then_with(|| a.name.cmp(&b.name)));
    if found.is_empty() {
        let mut out = list_groups(k);
        out["found"] = json!(format!("No tool matches “{query}”. These are the groups."));
        return out;
    }
    let tools: Vec<Value> = found
        .iter()
        .take(WITH_ARGUMENTS)
        .map(|(_, t)| whole(t))
        .collect();
    let mut out = json!({ "tools": tools });
    let more: Vec<Value> = found
        .iter()
        .skip(WITH_ARGUMENTS)
        .take(BY_NAME)
        .map(|(_, t)| json!(t.name))
        .collect();
    if !more.is_empty() {
        out["also"] = json!(more);
    }
    if let Some(group) = groups::of_tool(&found[0].1.name) {
        out["next"] = json!(format!(
            "Call them with use_tool. find_tools “{}” says how the tools of that group are used together.",
            group.name
        ));
    }
    out
}

pub(crate) fn find_tools(k: &Kasten, a: FindToolsArgs) -> Result<Value> {
    let query = a.query.as_deref().map_or("", str::trim);
    if query.is_empty() {
        return Ok(list_groups(k));
    }
    if let Some(group) = groups::named(query)
        && !names_of(k, group).is_empty()
    {
        return Ok(one_group(k, group));
    }
    // Names of tools, one or several.
    let words: Vec<&str> = query
        .split(|c: char| c == ',' || c.is_whitespace())
        .filter(|w| !w.is_empty())
        .collect();
    if words.iter().all(|w| w.contains('_') || spec(w).is_some()) {
        let mut tools = Vec::new();
        let mut unknown = Vec::new();
        for word in words {
            match (spec(word), plugins::owner_of(word)) {
                (Some(_), Some(id)) if !plugins::is_on(k, id) => {
                    unknown.push(format!("{word}: {}", plugins::off_sentence(k, id)));
                }
                (Some(tool), _) => tools.push(whole(tool)),
                (None, _) => unknown.push(format!("{word}: there is no such tool")),
            }
        }
        if !tools.is_empty() || !unknown.is_empty() {
            let mut out = json!({ "tools": tools });
            if !unknown.is_empty() {
                out["not_there"] = json!(unknown);
            }
            return Ok(out);
        }
    }
    Ok(searched(k, query))
}

/// The tool `use_tool` was asked for and its arguments, or why it cannot be used. Some models send the arguments as text.
pub fn unwrapped(args: Value) -> std::result::Result<(String, Map<String, Value>), String> {
    let asked: UseToolArgs = super::parse(args)?;
    let name = asked.tool.trim().to_owned();
    let arguments = match asked.arguments {
        Value::Null => Map::new(),
        Value::Object(map) => map,
        Value::String(text) if text.trim().is_empty() => Map::new(),
        Value::String(text) => serde_json::from_str(&text)
            .map_err(|_| "The arguments of the tool are an object, not text".to_owned())?,
        _ => return Err("The arguments of the tool are an object".to_owned()),
    };
    if name == "use_tool" {
        return Err("use_tool calls another tool: name that one".to_owned());
    }
    Ok((name, arguments))
}

/// `unwrapped`, for a tool the vault offers; its name as a list has it.
pub(crate) fn asked_for(
    k: &Kasten,
    a: UseToolArgs,
) -> std::result::Result<(String, Map<String, Value>), String> {
    let (name, arguments) = unwrapped(json!({ "tool": a.tool, "arguments": a.arguments }))?;
    if spec(&name).is_none() {
        return Err(no_such(&name));
    }
    match plugins::owner_of(&name) {
        Some(id) if !plugins::is_on(k, id) => Err(plugins::off_sentence(k, id)),
        _ => {
            let arguments = crate::blanks::left_out(&name, arguments);
            Ok((name, arguments))
        }
    }
}

/// What is said about a name no tool has, with the names most like it.
pub(crate) fn no_such(name: &str) -> String {
    let wanted = stems(&name.replace('_', " "));
    let mut near: Vec<(usize, &str)> = all()
        .iter()
        .map(|t| (score(t, &wanted), t.name.as_str()))
        // More than half of the words must fit: a wrong tool named is worse than none.
        .filter(|(score, _)| *score * 2 > 9 * wanted.len())
        .filter(|(score, _)| *score >= 9)
        .collect();
    near.sort_by(|a, b| b.cmp(a));
    let near: Vec<&str> = near.into_iter().take(3).map(|(_, name)| name).collect();
    if near.is_empty() {
        format!("tool not found: {name}. find_tools finds one by what it does")
    } else {
        format!("tool not found: {name}. Did you mean {}?", near.join(", "))
    }
}

/// Whether a tool said that its arguments could not be read.
pub(crate) fn is_misread(message: &str) -> bool {
    message.starts_with("failed to deserialize parameters")
}

pub(crate) fn misread(result: &CallToolResult) -> bool {
    result.is_error == Some(true)
        && result
            .content
            .first()
            .and_then(|c| c.as_text())
            .is_some_and(|t| is_misread(&t.text))
}

/// The arguments a tool takes, said with an error, so the next call is right.
pub(crate) fn arguments_words(name: &str) -> String {
    spec(name).map_or_else(String::new, |t| {
        format!("The arguments of {name}: {}", t.input_schema)
    })
}

/// In one text with the error: some programs show an agent only the first.
pub(crate) fn with_arguments_of(name: &str, mut result: CallToolResult) -> CallToolResult {
    let error = result
        .content
        .first()
        .and_then(|c| c.as_text())
        .map_or("", |t| t.text.as_str());
    let told = format!("{error}\n\n{}", arguments_words(name));
    result.content = vec![ContentBlock::text(told)];
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn best(query: &str) -> Vec<&'static str> {
        let wanted = stems(query);
        let mut found: Vec<(usize, &str)> = all()
            .iter()
            .filter(|t| !FINDERS.contains(&t.name.as_str()))
            .map(|t| (score(t, &wanted), t.name.as_str()))
            .collect();
        found.sort_by(|(x, a), (y, b)| y.cmp(x).then_with(|| a.cmp(b)));
        found.into_iter().take(5).map(|(_, name)| name).collect()
    }

    #[test]
    fn a_tool_is_found_by_what_one_wants_to_do() {
        for (query, tool) in [
            ("merge two notes", "merge_notes"),
            ("split a long page into sub-pages", "split_page"),
            ("find duplicate notes", "find_duplicates"),
            ("make a slide deck", "create_deck"),
            ("add a comment", "add_comment"),
            ("resolving comments", "resolve_comment"),
            ("make a whiteboard", "create_board"),
            ("new project", "create_project"),
            ("bring a note back from the trash", "restore_note"),
            ("flowchart diagram", "diagram_new"),
            ("change the icon of a page", "set_note_meta"),
            ("export a deck to powerpoint", "export_pptx"),
        ] {
            let found = best(query);
            if spec(tool).is_some() {
                assert!(found.contains(&tool), "{query}: {found:?}");
            }
        }
    }

    #[test]
    fn a_tool_that_is_named_wrongly_is_told_with_the_nearest() {
        assert!(no_such("merge_pages").contains("merge_notes"));
        assert_eq!(
            unwrapped(json!({"tool": "capture", "arguments": "{\"markdown\": \"x\"}"})).unwrap(),
            (
                "capture".to_owned(),
                json!({"markdown": "x"}).as_object().unwrap().clone()
            )
        );
        assert!(unwrapped(json!({"tool": "use_tool"})).is_err());
    }
}
