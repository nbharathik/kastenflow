//! AI actions the vault carries: the Markdown files in `templates/ai/`.
//! They are read from the folder itself, so a file just added is there
//! before the index has looked at it; the app parses them (its own concern)
//! and runs them on a page. A question worth asking again can be kept as
//! one, by the person only.

use std::collections::HashSet;

use serde::Serialize;

use super::{Change, Kasten};
use crate::atomic::create_atomic;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::note::NoteFile;
use crate::slug::slugify;
use crate::time::Instant;

/// The folder the vault's own AI actions are kept in.
pub const FOLDER: &str = "templates/ai";

/// The most actions listed, and the longest one read: a folder of
/// thousands of files, or a huge file, is not a set of actions.
pub const MOST: usize = 100;
pub const MOST_BYTES: u64 = 64 * 1024;

/// The longest file written here: the app reads no longer instruction.
const MOST_SAVED: usize = 16 * 1024;
/// The most fields one action has, and the longest name of one.
const MOST_FIELDS: usize = 12;
const MOST_FIELD_CHARS: usize = 60;
const MOST_TITLE_CHARS: usize = 100;

/// An AI action just written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedAction {
    pub path: String,
    /// The name it has now: numbered when another action has the one asked for.
    pub title: String,
    /// The change in the history, to take it back by; none without a history.
    pub commit: Option<String>,
}

fn invalid(why: impl Into<String>) -> Error {
    Error::Invalid(why.into())
}

/// The names of the fields, once each, as `instruction` marks them: `{{name}}`.
fn checked_fields(instruction: &str, fields: &[String]) -> Result<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    for field in fields {
        let name = field.trim();
        if name.is_empty()
            || name.chars().count() > MOST_FIELD_CHARS
            || name.chars().any(|c| c.is_control() || c == '{' || c == '}')
        {
            return Err(invalid(format!(
                "A field needs a name of at most {MOST_FIELD_CHARS} letters, without braces"
            )));
        }
        if !instruction.contains(&format!("{{{{{name}}}}}")) {
            return Err(invalid(format!("The words do not say where “{name}” goes")));
        }
        if !out.iter().any(|have| have == name) {
            out.push(name.to_owned());
        }
    }
    if out.len() > MOST_FIELDS {
        return Err(invalid(format!(
            "An action may have at most {MOST_FIELDS} fields"
        )));
    }
    Ok(out)
}

/// The file of an action offered in a page and in the chat, whose answer can go in the page.
fn file_text(title: &str, instruction: &str, fields: &[String]) -> Result<String> {
    // Text and lists written as JSON are YAML too, whatever is in them.
    let unwritten = |err: serde_json::Error| invalid(err.to_string());
    let title = serde_json::to_string(title).map_err(unwritten)?;
    let fields = if fields.is_empty() {
        String::new()
    } else {
        let names = serde_json::to_string(fields).map_err(unwritten)?;
        format!("fields: {names}\n")
    };
    Ok(format!(
        "---\ntype: ai-action\ntitle: {title}\nicon: sparkle\noptional: [selection, page]\nwrites: insert\nwhere: [editor, chat]\n{fields}version: 1\n---\n{instruction}\n"
    ))
}

impl Kasten {
    /// The vault's AI actions, sorted by path. Files that are not Markdown,
    /// or are larger than `MOST_BYTES`, are not among them.
    pub fn ai_actions(&self) -> Result<Vec<NoteFile>> {
        let mut out = Vec::new();
        for file in self.vault.files_in(FOLDER, ".md")? {
            if out.len() >= MOST {
                break;
            }
            if file.size > MOST_BYTES {
                continue;
            }
            if let Ok(note) = self.vault.read(&file.path)
                && note.meta.kind == crate::note::AI_ACTION
            {
                out.push(note);
            }
        }
        Ok(out)
    }

    /// Keeps `instruction` as an AI action called `title`, a new file in `templates/ai/`. `fields`
    /// names what changes each time, each marked `{{name}}` in the words. A name that another
    /// action has, or one of `shipped` (the slugs of the app's own), is numbered: a file named
    /// like a shipped action would take its place.
    pub fn save_ai_action(
        &self,
        actor: &Actor,
        (title, instruction, fields): (&str, &str, &[String]),
        shipped: &[String],
        now: Instant,
    ) -> Result<SavedAction> {
        if actor != &Actor::Human {
            return Err(invalid("Saving an AI action is for the person"));
        }
        let title = title.trim();
        if title.is_empty() || title.chars().any(char::is_control) {
            return Err(invalid("An action needs a name, on one line"));
        }
        if title.chars().count() > MOST_TITLE_CHARS {
            return Err(invalid(format!(
                "The name may be at most {MOST_TITLE_CHARS} letters"
            )));
        }
        let instruction = instruction.trim();
        if instruction.is_empty() {
            return Err(invalid("An action needs words that say what to do"));
        }
        let fields = checked_fields(instruction, fields)?;
        let (mut saved, commit) =
            self.apply_committing(actor, "save_ai_action", false, now.millis, &[], |vault| {
                let files = vault.files_in(FOLDER, ".md")?;
                if files.len() >= MOST {
                    return Err(invalid(format!(
                        "There are {MOST} AI actions in this vault, the most it lists"
                    )));
                }
                let taken: HashSet<String> = files
                    .iter()
                    .filter_map(|file| file.path.rsplit('/').next())
                    .map(|name| slugify(name.strip_suffix(".md").unwrap_or(name)))
                    .chain(shipped.iter().cloned())
                    .collect();
                let slug = Some(slugify(title))
                    .filter(|slug| !slug.is_empty())
                    .unwrap_or_else(|| "action".to_owned());
                let (slug, title) = if taken.contains(&slug) {
                    let n = (2..)
                        .find(|n| !taken.contains(&format!("{slug}-{n}")))
                        .unwrap_or(2);
                    (format!("{slug}-{n}"), format!("{title} {n}"))
                } else {
                    (slug, title.to_owned())
                };
                let text = file_text(&title, instruction, &fields)?;
                if text.len() > MOST_SAVED {
                    return Err(invalid(format!(
                        "These words are longer than {} KB, which is too long for an action",
                        MOST_SAVED / 1024
                    )));
                }
                let path = format!("{FOLDER}/{slug}.md");
                // Never over a file that is there.
                create_atomic(&vault.path_of(&path)?, text.as_bytes())?;
                Ok(Change {
                    message: format!("ai action: save {title}"),
                    paths: vec![path.clone()],
                    value: SavedAction {
                        path,
                        title,
                        commit: None,
                    },
                })
            })?;
        saved.commit = commit;
        Ok(saved)
    }
}
