//! Daily notes as journal days: one note for each date, added to a day that
//! is in the vault already.

use std::collections::{HashMap, HashSet};

use super::again::{Standing, standing};
use super::front::{Keys, with_keys};
use super::front_links::with_links;
use super::markdown::inline_tags;
use super::pages::{body_of, joined};
use super::plan::{Context, Day, Note, stamp};
use super::resolve::Resolver;
use super::warnings::{Warn, Warnings};
use crate::frontmatter::{read_map, split};
use crate::id::ulid_at;
use crate::journal_path::day_file;
use crate::props::yaml_value;

/// A day's own properties as lines of text, for a day that joins one that is
/// there and keeps its own.
fn own_values(note: &Note) -> String {
    const OURS: [&str; 6] = ["id", "title", "type", "created", "updated", "tags"];
    let front = read_map(split(&note.text).prefix).unwrap_or_default();
    let lines: String = front
        .iter()
        .filter(|(key, _)| !OURS.contains(&key.as_str()))
        .chain(&note.props)
        .map(|(key, value)| match value.as_str() {
            Some(text) => format!("- {key}: {text}\n"),
            None => format!("- {key}: {}\n", yaml_value(value)),
        })
        .collect();
    if lines.is_empty() {
        lines
    } else {
        format!("{lines}\n")
    }
}

/// Daily notes as journal days, one per date.
pub(super) fn journal_days(
    ctx: &Context,
    notes: Vec<Note>,
    blocks: &HashMap<String, HashSet<String>>,
    resolver: &Resolver,
    warnings: &mut Warnings,
) -> Vec<Day> {
    let mut out: Vec<Day> = Vec::new();
    let mut at: HashMap<String, usize> = HashMap::new();
    for note in notes {
        let date = note.day.clone().unwrap_or_default();
        let over = match standing(ctx.before.as_ref(), &note.key) {
            Standing::New => None,
            Standing::Changed(e) => Some(e.written),
            Standing::Same(_) => {
                warnings.hush(&note.key);
                continue;
            }
            how => {
                warnings.hush(&note.key);
                let what = if matches!(how, Standing::Gone(_)) {
                    Warn::LeftAlone
                } else {
                    Warn::Edited
                };
                warnings.add(what, date);
                continue;
            }
        };
        let path = day_file(None, &date);
        let note = with_links(&note, &path, resolver, warnings);
        let note = note.as_ref();
        let body = body_of(note, &date, &path, blocks, resolver);
        let tags = joined(note.tags.clone(), &inline_tags(&body));
        let source = (note.key.clone(), note.hash.clone());
        if let Some(&i) = at.get(&date) {
            let day = &mut out[i];
            let more = format!("{}{body}", own_values(note));
            day.text = format!("{}\n{more}", day.text.trim_end_matches('\n'));
            day.tags.extend(tags);
            day.sources.push(source);
            continue;
        }
        let exists = over.is_none() && ctx.vault.exists(&path);
        let text = if exists {
            format!("{}{body}", own_values(note))
        } else {
            let updated = stamp(note.updated, ctx.now);
            let created = note
                .created
                .map_or(updated.clone(), |t| stamp(Some(t), ctx.now));
            let id = ulid_at(ctx.now.millis);
            let keys = Keys {
                id: &id,
                title: &date,
                kind: "journal",
                created: &created,
                updated: &updated,
                tags: &tags,
                parent: None,
                props: Some(&note.props),
            };
            with_keys(&note.text, &body, &keys, &note.key, warnings)
        };
        at.insert(date.clone(), out.len());
        out.push(Day {
            date,
            text,
            tags,
            exists,
            sources: vec![source],
            over,
        });
    }
    out
}
