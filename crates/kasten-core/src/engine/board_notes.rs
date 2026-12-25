//! Stickies that become notes or to-dos, and notes on a board that become
//! stickies again. The notes and the board change in one commit; each thing
//! keeps its id, so its place, its colour and its connections stay. Undo is a
//! `Swap` with what was there before, which also takes the new notes to the
//! trash, unless somebody wrote in them meanwhile.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::Kasten;
use super::boards::project_of;
use super::create::{finished_text, make_noted};
use crate::atomic::write_atomic;
use crate::board::{BoardChange, Canvas};
use crate::error::{Error, Result};
use crate::note_name::is_note;
use crate::ops::{self, Kind, NewNote};
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

/// The longest title taken from a sticky; the whole line stays in the note then.
const LONGEST_TITLE: usize = 80;

/// A note a board made, as it was written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MadeNote {
    pub path: String,
    pub hash: String,
}

/// What a batch turned into something else: the nodes as they were before,
/// with what `x-kasten` said about each, and the notes it made. For a swap
/// that takes notes back: those that stayed, as somebody changed them.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Turned {
    pub nodes: Vec<Value>,
    pub notes: Vec<MadeNote>,
}

impl Turned {
    pub fn is_empty(&self) -> bool {
        self.nodes.is_empty() && self.notes.is_empty()
    }
}

/// A first line without the signs of a heading, a quote, a list or a to-do:
/// each is one only with a space after it, so "-5 degrees" and "+49" stay
/// whole. Also whether something else than a heading's sign was taken, and
/// whether it was a to-do that is done.
fn plain_line(line: &str) -> (&str, bool, bool) {
    let mut left = line.trim();
    let (mut cut, mut done) = (false, false);
    loop {
        let marks = left.len() - left.trim_start_matches('#').len();
        if (1..=6).contains(&marks) && left[marks..].starts_with(' ') {
            left = left[marks..].trim_start();
            continue;
        }
        let Some(rest) = ["> ", "- ", "* ", "+ ", "[ ] ", "[x] ", "[X] "]
            .iter()
            .find_map(|sign| left.strip_prefix(sign))
        else {
            return (left, cut, done);
        };
        done |= left.starts_with("[x]") || left.starts_with("[X]");
        cut = true;
        left = rest.trim_start();
    }
}

/// A sticky's words as a note: its title, and its text. The first line is the
/// title when a title can say all of it; else it stays in the text as well.
fn as_note(text: &str, todo: bool) -> (String, String) {
    let text = text.trim();
    let (first, rest) = text.split_once('\n').unwrap_or((text, ""));
    let (plain, cut, ticked) = plain_line(first);
    let named: String = plain.replace(['[', ']', '|'], "");
    let mut title: String = named.chars().take(LONGEST_TITLE).collect();
    if title.len() < named.len() {
        // Cut at a word, when there is one.
        if let Some(at) = title.rfind(' ').filter(|at| *at > LONGEST_TITLE / 2) {
            title.truncate(at);
        }
    }
    let title = if title.trim().is_empty() {
        "Untitled".to_owned()
    } else {
        title.trim().to_owned()
    };
    let rest = rest.trim_matches(['\n', '\r']);
    let body = if todo {
        format!("- [{}] {plain}\n\n{rest}", if ticked { 'x' } else { ' ' })
    } else if title == plain && !cut {
        rest.to_owned()
    } else {
        format!("{first}\n\n{rest}")
    };
    (title, format!("{}\n", body.trim_end()))
}

/// The words of a note on a sticky: its title, then its text.
fn as_sticky(title: &str, text: &str) -> String {
    let body = crate::frontmatter::split(text).body.trim();
    let own = body
        .strip_prefix("# ")
        .is_some_and(|b| b.lines().next().unwrap_or("").trim() == title);
    if body.is_empty() || own {
        return if own {
            body.to_owned()
        } else {
            title.to_owned()
        };
    }
    let todo = body
        .strip_prefix("- [ ] ")
        .is_some_and(|b| b.lines().next().unwrap_or("").trim() == title);
    if todo {
        return body["- [ ] ".len()..].to_owned();
    }
    if plain_line(body.lines().next().unwrap_or("")).0 == title {
        return body.to_owned();
    }
    format!("{title}\n\n{body}")
}

/// `node` as a thing of another type that says `value` under `key`, all else kept.
fn turned(node: &Value, kind: &str, key: &str, value: &str) -> Value {
    let mut out = node.clone();
    if let Some(fields) = out.as_object_mut() {
        for old in ["text", "file", "subpath"] {
            fields.shift_remove(old);
        }
        fields.insert("type".into(), kind.into());
        fields.insert(key.into(), value.into());
    }
    out
}

impl Kasten {
    /// Whether a batch makes or takes back notes, and so is a commit of its own.
    pub(super) fn turns_notes(changes: &[BoardChange]) -> bool {
        changes.iter().any(|change| {
            matches!(
                change,
                BoardChange::Note { .. } | BoardChange::Unnote { .. } | BoardChange::Swap { .. }
            )
        })
    }

    /// `changes` with every `Note` and `Unnote` written out as the `Swap` it
    /// comes to on `canvas`, the notes made or taken back, and the files that
    /// were touched. `done` knows how to take it all back.
    pub(super) fn turn_notes(
        &self,
        vault: &Vault,
        board: &str,
        canvas: &Canvas,
        changes: &[BoardChange],
        now: Instant,
        done: &mut Rollback,
    ) -> Result<(Vec<BoardChange>, Turned, Vec<String>)> {
        let mut out = Vec::with_capacity(changes.len());
        let mut was = Turned::default();
        let mut paths = Vec::new();
        for change in changes {
            let nodes = match change {
                BoardChange::Note { ids, todo } => {
                    let mut nodes = Vec::new();
                    for id in ids {
                        let Some((node, text)) = words_of(canvas, id) else {
                            continue;
                        };
                        let (title, body) = as_note(&text, *todo);
                        let new = NewNote {
                            kind: Kind::Card,
                            title,
                            date: now.day(),
                            project: project_of(board),
                            parent: None,
                            template: None,
                            icon: None,
                        };
                        let created = make_noted(vault, &new, now, done)?;
                        let path = created.meta.path.clone();
                        let text = finished_text(&created.text, &body, &[], None)?;
                        write_atomic(&vault.path_of(&path)?, text.as_bytes())?;
                        paths.extend(self.keep_for_new_with(vault, &created.meta, done)?);
                        paths.push(path.clone());
                        was.notes.push(MadeNote {
                            hash: vault.read(&path)?.hash,
                            path: path.clone(),
                        });
                        nodes.push(turned(&node, "file", "file", &path));
                    }
                    if nodes.is_empty() {
                        return Err(Error::Invalid(
                            "There is no sticky with words in it here".to_owned(),
                        ));
                    }
                    nodes
                }
                BoardChange::Unnote { ids } => {
                    let mut nodes = Vec::new();
                    for id in ids {
                        let Some(node) = canvas.node(id) else {
                            continue;
                        };
                        let file = node.get("file").and_then(Value::as_str).unwrap_or("");
                        if !is_note(file) {
                            continue;
                        }
                        let note = vault.read(file)?;
                        let text = as_sticky(&note.meta.title, &note.text);
                        nodes.push(turned(node, "text", "text", &text));
                    }
                    if nodes.is_empty() {
                        return Err(Error::Invalid("There is no note here".to_owned()));
                    }
                    nodes
                }
                BoardChange::Swap { nodes, made } => {
                    for note in made {
                        // Written in since, or renamed: it is the person's now, and stays.
                        let same = vault.read(&note.path).is_ok_and(|n| n.hash == note.hash);
                        if !same {
                            // Doing the step again takes this very note, and makes none.
                            if vault.path_of(&note.path).is_ok_and(|p| p.is_file()) {
                                was.notes.push(note.clone());
                            }
                            continue;
                        }
                        let file = vault.path_of(&note.path)?;
                        let bytes = std::fs::read(&file)?;
                        let gone = ops::trash_note(vault, &note.path, now)?;
                        done.replaced(&file, bytes);
                        paths.push(note.path.clone());
                        paths.push(gone);
                    }
                    nodes.clone()
                }
                other => {
                    out.push(other.clone());
                    continue;
                }
            };
            for node in &nodes {
                let id = node.get("id").and_then(Value::as_str).unwrap_or("");
                was.nodes.extend(canvas.node_with_extras(id));
            }
            out.push(BoardChange::Swap {
                nodes,
                made: Vec::new(),
            });
        }
        Ok((out, was, paths))
    }
}

/// A sticky or a shape with words in it, and the words.
fn words_of(canvas: &Canvas, id: &str) -> Option<(Value, String)> {
    let node = canvas.node(id)?;
    if node.get("type").and_then(Value::as_str) != Some("text") {
        return None;
    }
    let text = node.get("text").and_then(Value::as_str)?.trim();
    (!text.is_empty()).then(|| (node.clone(), text.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_sticky_reads_as_a_note() {
        let note = |text| as_note(text, false);
        assert_eq!(note("Buy clay"), ("Buy clay".into(), "\n".into()));
        assert_eq!(
            note("# Kiln\n\nHot.\n- a"),
            ("Kiln".into(), "Hot.\n- a\n".into())
        );
        // What a title cannot say is in the text.
        assert_eq!(
            note("See [[Glazes]] now"),
            ("See Glazes now".into(), "See [[Glazes]] now\n".into())
        );
        let long = "word ".repeat(40);
        let (title, body) = note(&long);
        assert!(title.chars().count() <= LONGEST_TITLE && !title.ends_with(' '));
        assert!(body.starts_with(long.trim()));
        assert_eq!(
            as_note("- [ ] Buy clay\nThe red one", true),
            ("Buy clay".into(), "- [ ] Buy clay\n\nThe red one\n".into())
        );
    }

    #[test]
    fn a_sign_that_is_part_of_the_words_stays() {
        let note = |text| as_note(text, false);
        for words in [
            "-5 degrees at night",
            "+49 170 555",
            "#tag first",
            "*maybe*",
        ] {
            assert_eq!(note(words), (words.into(), "\n".into()));
        }
        // A list or a quote is one in the note too.
        assert_eq!(note("- a\n- b"), ("a".into(), "- a\n\n- b\n".into()));
        assert_eq!(
            as_note("- [x] Buy clay", true),
            ("Buy clay".into(), "- [x] Buy clay\n".into())
        );
    }

    #[test]
    fn a_note_reads_as_a_sticky() {
        assert_eq!(as_sticky("Kiln", "---\nid: a\n---\nHot.\n"), "Kiln\n\nHot.");
        assert_eq!(as_sticky("Kiln", "# Kiln\n\nHot."), "# Kiln\n\nHot.");
        assert_eq!(as_sticky("Kiln", "- [ ] Kiln\n\nHot."), "Kiln\n\nHot.");
        assert_eq!(as_sticky("a", "- a\n\n- b"), "- a\n\n- b");
        assert_eq!(as_sticky("Kiln", ""), "Kiln");
    }
}
