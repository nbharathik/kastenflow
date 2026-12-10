//! `deck_script`: scripts saved beside a deck, so work can be run again and picked up in a later session. One tool with a
//! `kind` (list, read, save, edit, run, design_get, design_set, resume_set) keeps the list of tools short. The files are
//! the store's (`Store::script_files`, `script_save`): in a vault they are plain files in `<deck>.scripts/`, written
//! through the same agent ops as every other write. Running is in `script_run.rs`, patches in `script_edit.rs` and the
//! `@input` lines in `script_inputs.rs`.

use serde_json::{Value, json};

use super::script_edit::{self, MOST_EDITS};
pub(super) use super::script_inputs::inputs_of;
use super::script_starters;
use super::session::Agent;
use super::specs::{ToolSpec, deck_property, object};
use super::store::{Store, StoredScript};
use super::{ToolError, ToolOutput, ToolResult};
use crate::marks;

/// The design note and the resume note of a deck's folder.
pub const DESIGN_FILE: &str = "design.txt";
pub const RESUME_FILE: &str = "resume.txt";

const KINDS: [&str; 8] = [
    "list",
    "read",
    "save",
    "edit",
    "run",
    "design_get",
    "design_set",
    "resume_set",
];
/// The longest a script's name may be, and the most a saved file may weigh.
const MOST_NAME: usize = 48;
const MOST_BYTES: usize = 128 * 1024;

/// Whether `name` can name a script: letters, digits, spaces inside, `-` and `_`, at most 48 characters. A name is
/// also a file's name, and goes into a commit message, so nothing else is let through.
pub fn is_script_name(name: &str) -> bool {
    !name.is_empty()
        && name == name.trim()
        && name.chars().count() <= MOST_NAME
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '-' | '_'))
}

pub(super) fn specs() -> Vec<ToolSpec> {
    let description = "Scripts saved beside a deck: code that builds slides, run again at any time, with a design note and a resume note for the next session. kind: list, read (name), save (name + code, or starter), edit (name + edits), run (name: replaces only the slides it made before, keeps hand-made slides and edits, one undo, answers with lint), design_get, design_set, resume_set (text). get_deck shows the resume note. JavaScript, no network; `// @input name asset|note path` brings data in. slides_help has the builder and starters. Code an agent wrote waits for the person's \"Allow to run\".".to_owned();
    vec![ToolSpec {
        name: "deck_script".to_owned(),
        description,
        input_schema: object(
            json!({
                "deck": deck_property(),
                "kind": { "type": "string", "enum": KINDS },
                "name": { "type": "string", "description": "The script: letters, digits, spaces, - and _." },
                "code": { "type": "string" },
                "starter": { "type": "string", "enum": script_starters::NAMES },
                "edits": { "type": "array", "items": { "type": "object" }, "description": "[{find, replace}] (find occurs once) or [{lines: \"5-8\", replace}]." },
                "text": { "type": "string", "description": "The note." }
            }),
            &["kind"],
        ),
        read_only: false,
    }]
}

fn invalid(message: impl Into<String>) -> ToolError {
    ToolError::new(message)
}

/// The script's name from the arguments, checked.
pub(super) fn script_name(args: &Value) -> Result<String, ToolError> {
    let name = args
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|n| !n.is_empty())
        .ok_or_else(|| invalid("`name` is the script's name, such as `results`."))?;
    if !is_script_name(name) {
        return Err(invalid(format!(
            "`{name}` cannot name a script: use letters, digits, spaces, - and _, at most {MOST_NAME} characters."
        )));
    }
    Ok(name.to_owned())
}

/// The scripts and notes saved beside the deck.
pub(super) fn files(store: &mut dyn Store, deck: &str) -> Result<Vec<StoredScript>, ToolError> {
    Ok(store.script_files(deck)?)
}

/// What `// note:` on the first line of a script says it does.
pub(super) fn note_of(code: &str) -> Option<String> {
    code.lines()
        .next()
        .and_then(|line| line.trim().strip_prefix("// note:"))
        .map(|note| note.trim().to_owned())
        .filter(|note| !note.is_empty())
}

fn kind_of(args: &Value) -> &str {
    args.get("kind").and_then(Value::as_str).unwrap_or("")
}

pub(super) fn deck_script(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    match kind_of(args) {
        "list" => list(agent, store, args),
        "read" => read(agent, store, args),
        "save" => save(agent, store, args),
        "edit" => edit(agent, store, args),
        "run" => super::script_run::run(agent, store, args),
        "design_get" => note_get(agent, store, args),
        "design_set" => note_set(agent, store, args, DESIGN_FILE),
        "resume_set" => note_set(agent, store, args, RESUME_FILE),
        other => Err(invalid(format!(
            "`kind` is one of: {}{}.",
            KINDS.join(", "),
            if other.is_empty() {
                String::new()
            } else {
                format!(" (not `{other}`)")
            }
        ))),
    }
}

fn list(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let (_, deck) = agent.read(store, &name)?;
    let saved = files(store, &name)?;
    let mut scripts = Vec::new();
    let mut lines = Vec::new();
    for file in saved.iter().filter(|f| f.name.ends_with(".js")) {
        let script = file.name.trim_end_matches(".js");
        let made = deck
            .slides
            .iter()
            .filter(|s| marks::is_untouched(s, script))
            .count();
        let by_hand = deck
            .slides
            .iter()
            .filter(|s| marks::is_made_by(s, script) && !marks::is_untouched(s, script))
            .count();
        let last = deck
            .slides
            .iter()
            .filter_map(|s| marks::mark_of(s).filter(|m| m.name == script))
            .map(|m| m.at)
            .max();
        let note = note_of(&file.text);
        lines.push(format!(
            "{script}: {} bytes{}; {made} slides made, {by_hand} changed by hand",
            file.text.len(),
            note.as_ref().map_or(String::new(), |n| format!(", {n}"))
        ));
        scripts.push(json!({
            "name": script, "bytes": file.text.len(), "hash": file.hash, "note": note,
            "inputs": inputs_of(&file.text).map_or(0, |i| i.len()),
            "slidesMade": made, "changedByHand": by_hand, "lastRun": last,
        }));
    }
    let has = |file: &str| saved.iter().any(|f| f.name == file);
    lines.push(format!(
        "design note: {}; resume note: {}.",
        if has(DESIGN_FILE) { "yes" } else { "no" },
        if has(RESUME_FILE) { "yes" } else { "no" }
    ));
    Ok(ToolOutput {
        text: lines.join("\n"),
        data: Some(json!({
            "deck": name, "scripts": scripts,
            "design": has(DESIGN_FILE), "resume": has(RESUME_FILE),
            "starters": script_starters::NAMES,
        })),
        images: Vec::new(),
    })
}

fn found<'a>(
    saved: &'a [StoredScript],
    script: &str,
    file: &str,
) -> Result<&'a StoredScript, ToolError> {
    saved.iter().find(|f| f.name == file).ok_or_else(|| {
        let names: Vec<&str> = saved
            .iter()
            .filter(|f| f.name.ends_with(".js"))
            .map(|f| f.name.trim_end_matches(".js"))
            .collect();
        invalid(format!(
            "There is no saved script `{script}`. {}",
            if names.is_empty() {
                "This deck has none: kind save makes one.".to_owned()
            } else {
                format!("The scripts are: {}.", names.join(", "))
            }
        ))
    })
}

fn read(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let script = script_name(args)?;
    let saved = files(store, &name)?;
    let file = found(&saved, &script, &format!("{script}.js"))?;
    let numbered: Vec<String> = file
        .text
        .lines()
        .enumerate()
        .map(|(i, line)| format!("{:>3}  {line}", i + 1))
        .collect();
    let inputs = inputs_of(&file.text).unwrap_or_default();
    Ok(ToolOutput {
        text: numbered.join("\n"),
        data: Some(json!({
            "deck": name, "name": script, "code": file.text, "hash": file.hash,
            "note": note_of(&file.text),
            "inputs": inputs.iter().map(|i| json!({ "name": i.name, "value": i.value })).collect::<Vec<_>>(),
        })),
        images: Vec::new(),
    })
}

/// Saves `text` as `file` of the deck's folder, against what the store holds now; says what became of it.
fn put(
    store: &mut dyn Store,
    deck: &str,
    file: &str,
    text: &str,
) -> Result<(&'static str, String), ToolError> {
    if text.len() > MOST_BYTES {
        return Err(invalid(format!(
            "`{file}` would be {} KB; a saved script or note is at most {} KB.",
            text.len() / 1024,
            MOST_BYTES / 1024
        )));
    }
    let saved = files(store, deck)?;
    let held = saved.iter().find(|f| f.name == file);
    if let Some(held) = held
        && held.text == text
    {
        return Ok(("unchanged", held.hash.clone()));
    }
    let base = held.map_or("", |f| f.hash.as_str()).to_owned();
    let hash = store.script_save(deck, file, text, &base)?;
    Ok((if held.is_some() { "saved" } else { "created" }, hash))
}

fn save(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let starter = args.get("starter").and_then(Value::as_str);
    let code = match (args.get("code").and_then(Value::as_str), starter) {
        (Some(code), _) if !code.trim().is_empty() => code.to_owned(),
        (_, Some(starter)) => script_starters::starter(starter)
            .ok_or_else(|| {
                invalid(format!(
                    "There is no starter `{starter}`. The starters are: {}.",
                    script_starters::NAMES.join(", ")
                ))
            })?
            .to_owned(),
        _ => {
            return Err(invalid(
                "`code` is the script, or `starter` names one to copy.",
            ));
        }
    };
    let script = match (args.get("name"), starter) {
        (None | Some(Value::Null), Some(starter)) => starter.to_owned(),
        _ => script_name(args)?,
    };
    // A script whose inputs cannot be read is told now, not at its first run.
    let inputs = inputs_of(&code)?;
    let (status, hash) = put(store, &name, &format!("{script}.js"), &code)?;
    Ok(ToolOutput::json(json!({
        "deck": name, "name": script, "status": status, "hash": hash,
        "note": note_of(&code), "inputs": inputs.len(),
        "next": "kind run runs it; kind edit changes it by a small patch.",
    })))
}

fn edit(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let script = script_name(args)?;
    let edits = args
        .get("edits")
        .and_then(Value::as_array)
        .filter(|e| !e.is_empty() && e.len() <= MOST_EDITS)
        .ok_or_else(|| invalid(format!("`edits` is a list of 1 to {MOST_EDITS} patches: {{find, replace}} or {{lines: \"5-8\", replace}}.")))?;
    let saved = files(store, &name)?;
    let file = format!("{script}.js");
    let held = found(&saved, &script, &file)?;
    let text = script_edit::apply(&held.text, edits)?;
    let inputs = inputs_of(&text)?;
    let (status, hash) = put(store, &name, &file, &text)?;
    Ok(ToolOutput::json(json!({
        "deck": name, "name": script, "status": status, "hash": hash,
        "edits": edits.len(), "inputs": inputs.len(),
    })))
}

fn note_get(agent: &mut Agent, store: &mut dyn Store, args: &Value) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let saved = files(store, &name)?;
    let design = saved
        .iter()
        .find(|f| f.name == DESIGN_FILE)
        .map(|f| f.text.clone());
    Ok(ToolOutput {
        text: design.clone().unwrap_or_else(|| {
            "This deck has no design note yet: design_set saves one.".to_owned()
        }),
        data: Some(json!({ "deck": name, "design": design })),
        images: Vec::new(),
    })
}

fn note_set(agent: &mut Agent, store: &mut dyn Store, args: &Value, file: &str) -> ToolResult {
    let name = agent.deck_name(store, args)?;
    let text = args
        .get("text")
        .and_then(Value::as_str)
        .filter(|t| !t.trim().is_empty())
        .ok_or_else(|| invalid("`text` is the note, in a few lines."))?;
    let (status, hash) = put(store, &name, file, text)?;
    Ok(ToolOutput::json(
        json!({ "deck": name, "file": file, "status": status, "hash": hash }),
    ))
}

/// The note the last session left for the next one, when the deck has one. `get_deck` shows it.
pub(super) fn resume_of(store: &mut dyn Store, deck: &str) -> Option<String> {
    store
        .script_files(deck)
        .ok()?
        .into_iter()
        .find(|f| f.name == RESUME_FILE)
        .map(|f| f.text)
        .filter(|t| !t.trim().is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_is_a_plain_file_name_and_nothing_that_could_pass_for_a_commit_line() {
        for fine in ["results", "one two", "a-b_c", "Q3 2026"] {
            assert!(is_script_name(fine), "{fine}");
        }
        for bad in ["", " a", "a ", "a/b", "a.b", "a\nb", "é"] {
            assert!(!is_script_name(bad), "{bad:?}");
        }
        assert!(!is_script_name(&"x".repeat(49)));
        assert!(is_script_name(&"x".repeat(48)));
    }
}
