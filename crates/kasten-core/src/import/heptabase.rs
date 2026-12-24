//! A Heptabase backup as a Kasten project. The backup is `All-Data.json`
//! (older ones keep each list in a file of its own: `card.json`,
//! `whiteboard.json`, `card-Instance.json`, `connection.json`):
//!
//! - each card becomes a card, its ProseMirror text written as Markdown,
//!   mentions of other cards as `[[links]]`;
//! - each whiteboard becomes a board with its cards, sections, texts and
//!   connections where they were;
//! - journal days join the journal, added to days already here.
//!
//! Cards and whiteboards in Heptabase's trash stay out, and are named.

use std::collections::HashMap;
use std::fs;
use std::path::Path;

use serde_json::Value;

use super::again::{Standing, standing};
use super::days::parse_day;
use super::front::{Keys, with_keys};
use super::heptabase_board;
use super::markdown::without_title;
use super::plan::{Context, Day, Names, Plan, Written, clean_title, unique_titles};
use super::prosemirror::{content_markdown, first_line};
use super::warnings::{Warn, Warnings};
use super::watch::ImportStage;
use crate::error::{Error, Result};
use crate::id::ulid_at;
use crate::journal_path::day_file;
use crate::note::content_hash;
use crate::sources::shortened;

#[derive(Debug, Default)]
pub(crate) struct Backup {
    pub(super) cards: Vec<Value>,
    pub(super) boards: Vec<Value>,
    pub(super) instances: Vec<Value>,
    pub(super) connections: Vec<Value>,
    pub(super) sections: Vec<Value>,
    pub(super) texts: Vec<Value>,
    pub(super) journals: Vec<Value>,
}

fn list(value: &Value, keys: &[&str]) -> Vec<Value> {
    keys.iter()
        .find_map(|k| value.get(*k))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

pub(crate) fn read(root: &Path) -> Result<Backup> {
    let all = root.join("All-Data.json");
    if all.is_file() {
        let value: Value = serde_json::from_str(&fs::read_to_string(&all)?)
            .map_err(|e| Error::Invalid(format!("All-Data.json is not JSON: {e}")))?;
        return Ok(Backup {
            cards: list(&value, &["cardList", "cards"]),
            boards: list(&value, &["whiteBoardList", "whiteboardList", "whiteboards"]),
            instances: list(&value, &["cardInstances", "cardInstanceList"]),
            connections: list(&value, &["connections", "connectionList"]),
            sections: list(&value, &["sectionList", "sections"]),
            texts: list(&value, &["textElementList", "textElements"]),
            journals: list(&value, &["journalList", "journals"]),
        });
    }
    let file = |name: &str| -> Vec<Value> {
        fs::read_to_string(root.join(name))
            .ok()
            .and_then(|t| serde_json::from_str::<Value>(&t).ok())
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
    };
    Ok(Backup {
        cards: file("card.json"),
        boards: file("whiteboard.json"),
        instances: file("card-Instance.json"),
        connections: file("connection.json"),
        sections: file("section.json"),
        texts: file("text-element.json"),
        journals: file("journal.json"),
    })
}

pub(super) fn text<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str)
}

fn trashed(v: &Value) -> bool {
    v.get("isTrashed").and_then(Value::as_bool).unwrap_or(false)
}

/// `2026-09-02T09:00:00.000Z` as frontmatter writes times: `2026-09-02T09:00:00Z`.
fn time(v: &Value, key: &str) -> Option<String> {
    let t = text(v, key)?;
    let head = t.get(..19)?;
    (head.as_bytes()[10] == b'T').then(|| format!("{head}Z"))
}

/// What tells one state of a card or day from another.
fn state(item: &Value) -> String {
    let content = item.get("content").map(Value::to_string);
    content_hash(&format!(
        "{}\n{}",
        text(item, "title").unwrap_or(""),
        content.unwrap_or_default()
    ))
}

fn day_key(date: &str) -> String {
    format!("journal {date}")
}

impl Backup {
    fn live_cards(&self) -> impl Iterator<Item = (&str, &Value)> {
        let live = self.cards.iter().filter(|c| !trashed(c));
        live.filter_map(|c| Some((text(c, "id")?, c)))
    }

    fn live_boards(&self) -> impl Iterator<Item = (&str, &Value)> {
        let live = self.boards.iter().filter(|b| !trashed(b));
        live.filter_map(|b| Some((text(b, "id")?, b)))
    }

    fn board_state(&self, id: &str, board: &Value) -> String {
        let name = text(board, "name").unwrap_or("");
        content_hash(&format!("{name}\n{}", heptabase_board::held(self, id)))
    }

    fn days(&self) -> impl Iterator<Item = (String, &Value)> {
        self.journals.iter().filter_map(|j| {
            let date = text(j, "date").and_then(|d| parse_day("YYYY-MM-DD", d))?;
            Some((date, j))
        })
    }

    /// What is in the backup, each with a hash of what it holds.
    pub fn seen(&self) -> Vec<(String, String)> {
        let cards = self.live_cards().map(|(id, c)| (id.to_owned(), state(c)));
        let boards = self
            .live_boards()
            .map(|(id, b)| (id.to_owned(), self.board_state(id, b)));
        let days = self.days().map(|(date, j)| (day_key(&date), state(j)));
        cards.chain(boards).chain(days).collect()
    }
}

/// A card's title: its own, or its first line.
fn title_of(card: &Value) -> String {
    let content = match card.get("content") {
        Some(Value::String(s)) => serde_json::from_str(s).unwrap_or(Value::Null),
        Some(other) => other.clone(),
        None => Value::Null,
    };
    let title = text(card, "title")
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(str::to_owned)
        .or_else(|| first_line(&content))
        .unwrap_or_else(|| "Untitled".to_owned());
    clean_title(&shortened(&title, 80, 70))
}

pub(crate) fn plan(ctx: &Context, backup: &Backup, warnings: Warnings) -> Result<Plan> {
    let mut plan = Plan {
        warnings,
        ..Plan::default()
    };
    for card in backup.cards.iter().filter(|c| trashed(c)) {
        plan.warnings.add(Warn::Trashed, title_of(card));
    }
    for board in backup.boards.iter().filter(|b| trashed(b)) {
        let name = text(board, "name").unwrap_or("Untitled");
        plan.warnings.add(Warn::Trashed, name);
    }
    let mut names = Names::default();
    let cards: Vec<(&str, &Value)> = backup.live_cards().collect();
    let standings: Vec<Standing> = cards
        .iter()
        .map(|(id, _)| standing(ctx.before.as_ref(), id))
        .collect();
    let wanted: Vec<(String, String)> = cards
        .iter()
        .zip(&standings)
        .map(|((_, card), standing)| match standing {
            Standing::Same(e) | Standing::Changed(e) | Standing::Edited(e) => e.title.clone(),
            _ => title_of(card),
        })
        .map(|title| (title, String::new()))
        .collect();
    let titles = unique_titles(&wanted);
    let index: HashMap<&str, usize> = cards.iter().enumerate().map(|(i, c)| (c.0, i)).collect();
    let paths: Vec<String> = titles
        .iter()
        .zip(&standings)
        .map(|(title, standing)| match standing.entry() {
            Some(entry) => entry.path.clone(),
            None => names.free(ctx.vault, &format!("{}/cards", ctx.folder), title, ".md"),
        })
        .collect();
    let named = |id: &str| index.get(id).map(|&i| titles[i].clone());
    let path_of = |id: &str| index.get(id).map(|&i| paths[i].clone());

    let now = ctx.now.rfc3339();
    for (i, (key, card)) in cards.iter().enumerate() {
        ctx.watch.step(ImportStage::Preparing, i, cards.len())?;
        let Some(over) = coming(&standings[i], &titles[i], &mut plan.warnings) else {
            continue;
        };
        let body = content_markdown(card.get("content").unwrap_or(&Value::Null), &named);
        let body = without_title(&body, &title_of(card));
        let created = time(card, "createdTime").unwrap_or_else(|| now.clone());
        let updated = time(card, "lastEditedTime").unwrap_or_else(|| created.clone());
        let id = standings[i]
            .entry()
            .map_or_else(|| ulid_at(ctx.now.millis), |entry| entry.id.clone());
        let keys = Keys {
            id: &id,
            title: &titles[i],
            kind: "card",
            created: &created,
            updated: &updated,
            tags: &[],
            parent: None,
            props: None,
        };
        let text = with_keys("", &body, &keys, &titles[i], &mut plan.warnings);
        plan.notes.push(Written {
            path: paths[i].clone(),
            text,
            key: (*key).to_owned(),
            hash: state(card),
            id,
            title: titles[i].clone(),
            over,
        });
    }

    for (id, board) in backup.live_boards() {
        let name = text(board, "name")
            .map(str::trim)
            .filter(|n| !n.is_empty())
            .unwrap_or("Whiteboard");
        let standing = standing(ctx.before.as_ref(), id);
        let Some(over) = coming(&standing, name, &mut plan.warnings) else {
            continue;
        };
        plan.boards.push(Written {
            path: match standing.entry() {
                Some(entry) => entry.path.clone(),
                None => names.free(
                    ctx.vault,
                    &format!("{}/boards", ctx.folder),
                    name,
                    ".canvas",
                ),
            },
            text: heptabase_board::canvas(backup, id, name, &path_of, &named)?,
            key: id.to_owned(),
            hash: backup.board_state(id, board),
            title: name.to_owned(),
            over,
            ..Written::default()
        });
    }

    for (date, journal) in backup.days() {
        let body = content_markdown(journal.get("content").unwrap_or(&Value::Null), &named);
        if body.trim().is_empty() || plan.days.iter().any(|d| d.date == date) {
            continue;
        }
        let key = day_key(&date);
        let standing = standing(ctx.before.as_ref(), &key);
        let Some(over) = coming(&standing, &date, &mut plan.warnings) else {
            continue;
        };
        let exists = over.is_none() && ctx.vault.exists(&day_file(None, &date));
        let text = if exists {
            body
        } else {
            let id = ulid_at(ctx.now.millis);
            let keys = Keys {
                id: &id,
                title: &date,
                kind: "journal",
                created: &now,
                updated: &now,
                tags: &[],
                parent: None,
                props: None,
            };
            with_keys("", &body, &keys, &date, &mut plan.warnings)
        };
        plan.days.push(Day {
            date,
            text,
            tags: Vec::new(),
            exists,
            sources: vec![(key, state(journal))],
            over,
        });
    }
    Ok(plan)
}

/// Whether something is written, and over what; it tells of what is not
/// because it was changed or removed here.
#[allow(clippy::option_option)]
fn coming(standing: &Standing, name: &str, warnings: &mut Warnings) -> Option<Option<String>> {
    match standing {
        Standing::New => Some(None),
        Standing::Changed(entry) => Some(Some(entry.written.clone())),
        Standing::Same(_) => None,
        Standing::Edited(_) => {
            warnings.add(Warn::Edited, name);
            None
        }
        Standing::Gone(_) => {
            warnings.add(Warn::LeftAlone, name);
            None
        }
    }
}
