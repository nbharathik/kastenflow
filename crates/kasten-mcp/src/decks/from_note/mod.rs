//! `deck_from_note`, the one deck tool only Kasten has: a deck from a note in
//! the vault, and from the notes it links to when asked; or from several notes,
//! each a section of the deck. Every note named is found and read before
//! anything is made: one that may not be read refuses the whole call.
//!
//! The note's headings become slides, with the note's list on the slide and
//! its prose in the speaker notes; its pictures become picture slides placed
//! at their own proportions; the citation keys it uses that the vault's `.bib`
//! files know become the footers of the slides. The deck is built in memory
//! with the tools an agent calls itself (`create_deck`, `place_image`,
//! `add_citation` in `update_elements`) and then made in the vault in one
//! write, so it is one commit in the caller's session, held to the same limits
//! as any other deck an agent makes, and one proposal when it has to wait for
//! review. Lint is run on the deck as it is in the vault.

mod body;
mod outline;
mod plan;
mod storyboard;
mod text;

use kasten_core::Kasten;
use serde::Deserialize;
use serde_json::{Value, json};
use slides_core::agent::{
    Agent, MemoryStore, Store, ToolError, ToolOutput, ToolResult, ToolSpec, with_glance,
};
use slides_core::lint::DESIGN;
use slides_core::page::StoryEntry;

use super::store::KastenStore;
use crate::tools::locked;
use plan::{Plan, Source};

/// The arguments of the tool.
#[derive(Debug, Deserialize)]
struct Options {
    #[serde(default)]
    note: String,
    /// Several notes, in the order of the talk, in place of `note`.
    #[serde(default)]
    notes: Option<Vec<String>>,
    #[serde(default)]
    include_linked: bool,
    #[serde(default)]
    theme: Option<String>,
    #[serde(default)]
    title: Option<String>,
    /// Whether a small picture of the slides comes back with the answer.
    #[serde(default = "yes")]
    picture: bool,
    /// Answer the slides the note would make as a storyboard, and make nothing.
    #[serde(default)]
    draft: bool,
    /// The heading level a storyboard is cut at (1 to 6); 0 or absent for the level that suits the note.
    #[serde(default)]
    split: u8,
    /// A storyboard, drafted and changed: the deck is made from it.
    #[serde(default)]
    storyboard: Option<Vec<StoryEntry>>,
}

fn yes() -> bool {
    true
}

/// The most notes one deck is made from.
const MOST_NOTES: usize = 20;

impl Options {
    /// The notes asked for, as the caller named them.
    fn named(&self) -> Result<Vec<&str>, ToolError> {
        let missing = || {
            ToolError::new(
                "`note` names the note to make the deck from: its title, its path (such as projects/talk/pages/plan.md) or its id. For several, give them as `notes`.",
            )
        };
        let Some(notes) = &self.notes else {
            return match self.note.trim() {
                "" => Err(missing()),
                _ => Ok(vec![&self.note]),
            };
        };
        if !self.note.trim().is_empty() {
            return Err(ToolError::new(
                "Give one note as `note` or several as `notes`, not both.",
            ));
        }
        if notes.is_empty() || notes.iter().any(|n| n.trim().is_empty()) {
            return Err(missing());
        }
        if notes.len() > MOST_NOTES {
            return Err(ToolError::new(format!(
                "A deck is made from at most {MOST_NOTES} notes at a time."
            )));
        }
        Ok(notes.iter().map(String::as_str).collect())
    }
}

/// Finds every note named and makes sure each can be read, before a word of any is used. The first that cannot be is the
/// answer to the whole call, in the words it has for one note. A note named twice is used once.
fn paths_of(source: &Source, named: &[&str]) -> Result<Vec<String>, ToolError> {
    let mut paths: Vec<String> = Vec::with_capacity(named.len());
    for name in named {
        let refused = |e: kasten_core::Error| ToolError::new(e.to_string());
        let path = source.resolve(name).map_err(refused)?;
        source.read(&path).map_err(refused)?;
        if !paths.contains(&path) {
            paths.push(path);
        }
    }
    Ok(paths)
}

/// The most problems the answer lists.
const MOST_PROBLEMS: usize = 8;

/// The tool as the server lists it.
pub(super) fn spec() -> ToolSpec {
    ToolSpec {
        name: "deck_from_note".to_owned(),
        description: "Makes a new deck from a note, or from several (`notes`, a section for each): each heading becomes a slide with its list, the prose becomes speaker notes, pictures become picture slides, and known citation keys become footers and a references slide. Returns the deck's path and lint. Never replaces a deck; same limits and review as create_deck. To plan first, call with `draft: true` (makes nothing, answers a storyboard), change the entries and call again with them as `storyboard`.".to_owned(),
        input_schema: json!({
            "type": "object",
            "properties": {
                "note": { "type": "string", "description": "The note's id, title or vault path." },
                "notes": { "type": "array", "items": { "type": "string" }, "maxItems": MOST_NOTES, "description": "Several notes in the order of the talk, instead of `note`." },
                "include_linked": { "type": "boolean", "description": "Also make sections of the notes it links to (the first six)." },
                "title": { "type": "string", "description": "The deck's title, if not the note's (for several, their project's)." },
                "theme": { "type": "string", "description": "A built-in theme; Light by default." },
                "project": { "type": "string", "description": "Folder under projects/; left out means the library." },
                "picture": { "type": "boolean", "description": "false: no picture comes back." },
                "draft": { "type": "boolean", "description": "Only answer the storyboard; make no deck." },
                "split": { "type": "integer", "minimum": 0, "maximum": 6, "description": "With `draft`: heading level a slide starts at; 0 chooses." },
                "storyboard": {
                    "type": "array",
                    "description": "The entries of a draft, changed as you like, to make the deck from instead of the note's own headings.",
                    "items": {
                        "type": "object",
                        "properties": {
                            "title": { "type": "string", "description": "The slide's title." },
                            "point": { "type": "string", "description": "The sentence the slide makes; it leads the slide's words." },
                            "evidence": { "type": "array", "items": { "type": "string" }, "description": "What backs the point up, one Markdown block each: a list item (nested ones indented by two spaces), a picture, a table, code." },
                            "notes": { "type": "string", "description": "What the speaker says, as Markdown." },
                            "layout": { "type": "string", "description": "title-body, title-only or section; left out lets the content choose." },
                            "sources": { "type": "array", "description": "The sections of the note it came from, as the draft gave them; leave them as they are.", "items": { "type": "object" } }
                        },
                        "required": ["title"]
                    }
                }
            },
            "additionalProperties": false
        }),
        read_only: false,
    }
}

fn strings(value: &Value) -> Vec<String> {
    value
        .as_array()
        .map(|list| {
            list.iter()
                .filter_map(|v| v.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default()
}

/// The report of `lint_deck` in a few numbers and the first problems.
fn summary(report: &Value) -> Value {
    let issues = report["issues"].as_array().cloned().unwrap_or_default();
    let count = |severity: &str| issues.iter().filter(|i| i["severity"] == severity).count();
    let listed: Vec<Value> = issues
        .iter()
        .filter(|i| {
            i["severity"] != "info" || i["rule"].as_str().is_some_and(|r| DESIGN.contains(&r))
        })
        .take(MOST_PROBLEMS)
        .map(|i| json!({ "slide": i["slide"], "element": i["element"], "rule": i["rule"], "severity": i["severity"], "message": i["message"], "hint": i["hint"] }))
        .collect();
    json!({
        "errors": count("error"),
        "warnings": count("warning"),
        "info": count("info"),
        "problems": listed,
        "skipped": report["skipped"],
    })
}

/// The batch that cites: a footer on every slide with keys, and a slide listing the works when any were cited.
fn citing(plan: &Plan, ids: &[String]) -> Vec<Value> {
    let mut operations: Vec<Value> = Vec::new();
    for (planned, id) in plan.slides.iter().zip(ids.iter().skip(1)) {
        if planned.keys.is_empty() {
            continue;
        }
        operations
            .push(json!({ "op": "add_citation", "input": { "slide": id, "keys": planned.keys } }));
    }
    if !operations.is_empty() {
        let n = operations.len() + 1;
        operations.push(json!({ "op": "add_slide", "input": { "layout": "title-only", "content": { "title": "References" } } }));
        operations.push(json!({ "op": "add_elements", "input": { "slide": format!("${n}.slide"), "elements": [
            { "type": "citation", "keys": [], "format": "list", "x": 64, "y": 140, "w": 832, "h": 340 }
        ] } }));
    }
    operations
}

/// Runs the tool for a connection. The deck is built in memory, with the tools an agent calls itself,
/// and then made in the vault in one piece: one write, one commit, and one proposal if it has to wait.
pub(super) fn run(kasten: &Kasten, store: &mut KastenStore<'_>, args: &Value) -> ToolResult {
    let options: Options = serde_json::from_value(args.clone())
        .map_err(|e| ToolError::new(format!("failed to read the arguments: {e}")))?;
    let named = options.named()?;
    // A chat that previews its changes makes the deck from the notes as they will be saved.
    let staged = store.stage.map(|set| locked(set).clone());
    let refs = store.references();
    let source = Source {
        kasten,
        refs: refs.as_ref(),
        staged: staged.as_ref(),
    };
    let paths = paths_of(&source, &named)?;
    if paths.len() > 1 && options.include_linked {
        return Err(ToolError::new(
            "`include_linked` is for one note. Name the notes it links to in `notes` instead.",
        ));
    }
    // A storyboard first (`draft`), or a deck made from one (`storyboard`).
    if options.draft {
        return storyboard::draft(&source, &paths, options.split);
    }
    if let Some(entries) = options.storyboard {
        return storyboard::build(
            &source,
            store,
            &paths,
            options.title.as_deref(),
            options.theme.as_deref(),
            entries,
            options.picture,
        );
    }
    let mut plan = match paths.as_slice() {
        [one] => plan::of_deck(&source, one, options.include_linked),
        several => plan::of_several(&source, several),
    }
    .map_err(ToolError::new)?;
    if let Some(title) = options.title.as_deref().filter(|t| !t.trim().is_empty()) {
        plan.title = title.trim().to_owned();
    }

    // The pictures the deck will show, where the tools can read them.
    let mut scratch = MemoryStore::new();
    let mut warnings = plan.warnings.clone();
    for planned in &mut plan.slides {
        let Some(picture) = &planned.picture else {
            continue;
        };
        match source.asset(&picture.src) {
            Ok(bytes) => {
                scratch.assets.insert(picture.src.clone(), bytes);
            }
            Err(error) => {
                warnings.push(format!("Left out the picture `{}`: {error}", picture.src));
                planned.picture = None;
                planned.layout = Some("section");
            }
        }
    }

    let mut agent = Agent::new();
    let mut make = json!({ "outline": outline::of(&plan), "title": plan.title });
    if let Some(theme) = &options.theme {
        make["theme"] = json!(theme);
    }
    let made = agent.call(&mut scratch, "create_deck", make)?;
    let data = made.data.unwrap_or(Value::Null);
    let name = data["deck"].as_str().unwrap_or_default().to_owned();
    let ids: Vec<String> = data["slides"]
        .as_array()
        .map(|slides| {
            slides
                .iter()
                .filter_map(|s| s["id"].as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default();
    warnings.extend(strings(&data["warnings"]));

    // Pictures at their own proportions.
    let mut pictures = 0;
    for (planned, id) in plan.slides.iter().zip(ids.iter().skip(1)) {
        let Some(picture) = &planned.picture else {
            continue;
        };
        let placed = agent.call(
            &mut scratch,
            "place_image",
            json!({ "deck": name, "slide": id, "src": picture.src, "placeholder": "image", "alt": picture.alt }),
        );
        match placed {
            Ok(_) => pictures += 1,
            Err(error) => warnings.push(format!(
                "Could not place `{}`: {}",
                picture.src, error.message
            )),
        }
    }

    // Citations, and a slide that lists the works.
    let operations = citing(&plan, &ids);
    if !operations.is_empty() {
        let batch = agent.call(
            &mut scratch,
            "update_elements",
            json!({ "deck": name, "operations": operations }),
        );
        if let Err(error) = batch {
            warnings.push(format!("Could not add the citations: {}", error.message));
        }
    }
    let mut cited: Vec<String> = Vec::new();
    for key in plan.slides.iter().flat_map(|s| s.keys.iter()) {
        if !cited.contains(key) {
            cited.push(key.clone());
        }
    }

    // Made in the vault in one write.
    let text = scratch
        .decks
        .get(&name)
        .cloned()
        .ok_or_else(|| ToolError::new("The deck could not be built."))?;
    let saved = store.create(&plan.title, &text)?;
    let report = Agent::new().call(store, "lint_deck", json!({ "deck": saved.name }))?;
    let slides = slides_core::canonical::parse(&saved.text).map_or(ids.len(), |d| d.slides.len());
    let answer = json!({
        "deck": saved.name,
        "hash": saved.hash,
        "title": plan.title,
        "from": plan.from,
        "slides": slides,
        "pictures": pictures,
        "cited": cited,
        "warnings": warnings,
        "lint": summary(&report.data.unwrap_or(Value::Null)),
    });
    Ok(answered(store, &saved.text, answer, options.picture))
}

/// The answer, with a picture of the slides beside it when one is wanted.
fn answered(store: &mut KastenStore<'_>, text: &str, answer: Value, picture: bool) -> ToolOutput {
    match slides_core::canonical::parse(text) {
        Ok(deck) if picture => with_glance(store, &deck, answer),
        _ => ToolOutput::json(answer),
    }
}
