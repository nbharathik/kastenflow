//! The read tools: search, read_note, list_notes,
//! query_tag, get_journal, get_history and list_tags.

use std::time::Duration;

use kasten_core::days::moment;
use kasten_core::index::filters_in;
use kasten_core::note_name::is_note;
use kasten_core::tag_query::board_columns;
use kasten_core::tags::TagSchema;
use kasten_core::tags::formula::Day;
use kasten_core::{Error, Kasten, NoteFile, NoteMeta, Result, SlideQuery};
use serde_json::{Value, json};

use super::notes_more::choice;
use super::part::{Wanted, part, without_empty};
use super::structure::project_folder;
use super::{as_json, happened, today};
use crate::params::*;

/// The page that is the app's Home: of those whose properties say `home: true` the one made first, which is how the app decides it too.
fn home_of(notes: &[NoteMeta]) -> Option<String> {
    notes
        .iter()
        .filter(|n| n.kind == "page" && n.props.get("home") == Some(&Value::Bool(true)))
        .map(|n| {
            (
                n.created.as_deref().unwrap_or_default(),
                n.path.encode_utf16().count(),
                &n.path,
            )
        })
        .min()
        .map(|(_, _, path)| path.clone())
}

/// A note's metadata as agents see it in lists; with its id and an excerpt when they are asked for.
fn row(meta: &NoteMeta, excerpts: bool) -> Value {
    let mut out = json!({
        "path": meta.path,
        "title": meta.title,
        "type": meta.kind,
        "project": meta.project,
        "tags": meta.tags,
        "updated": meta.updated,
    });
    if excerpts {
        out["id"] = json!(meta.id);
        out["excerpt"] = json!(meta.excerpt);
    }
    without_empty(out)
}

/// The slides of every deck that hold the words, each with what the slide
/// tools ask for: its deck's path and its id.
fn search_slides(k: &Kasten, args: SearchArgs) -> Result<Value> {
    let ask = SlideQuery {
        query: args.query,
        project: project_folder(k, args.project)?.filter(|p| !p.trim().is_empty()),
        limit: Some(args.limit.unwrap_or(10).clamp(1, 100)),
        ..SlideQuery::default()
    };
    // An agent asks once: every deck is read first.
    while k.index_slides(Duration::from_secs(1))? > 0 {}
    let found = k.search_slides(&ask, Duration::ZERO)?;
    let mut hits = Vec::new();
    for deck in found.decks {
        for slide in deck.slides {
            hits.push(without_empty(json!({
                "path": deck.path,
                "deck": deck.title,
                "slide": slide.id,
                "number": slide.number,
                "title": slide.title,
                "snippet": slide.snippet,
            })));
        }
    }
    Ok(Value::Array(hits))
}

/// The tag a search is asked for: "machine learning" is found as it is
/// written, else as `machine-learning`.
fn tag_asked(k: &Kasten, tag: &str) -> Result<String> {
    let tag = tag.trim().trim_start_matches('#').replace('"', "");
    let written = !tag.contains(' ')
        || k.list()?
            .iter()
            .any(|n| n.tags.iter().any(|t| t.eq_ignore_ascii_case(&tag)));
    Ok(if written { tag } else { tag.replace(' ', "-") })
}

pub(crate) fn search(k: &Kasten, args: SearchArgs) -> Result<Value> {
    if args.note_type.as_deref().map(str::trim) == Some("slide") {
        // Slides have no tags, and their decks no days to narrow by.
        for (name, given) in [
            ("tag", &args.tag),
            ("after", &args.after),
            ("before", &args.before),
        ] {
            if given.as_deref().is_some_and(|v| !v.trim().is_empty()) {
                return Err(Error::Invalid(format!(
                    "Slides cannot be narrowed by {name}: leave it out."
                )));
            }
        }
        return search_slides(k, args);
    }
    let mut query = args.query;
    let project = project_folder(k, args.project)?;
    let tag = args.tag.filter(|tag| !tag.trim().is_empty());
    if let Some(tag) = tag {
        query.push_str(&format!(" tag:\"{}\"", tag_asked(k, &tag)?));
    }
    for (key, value) in [
        ("type", args.note_type),
        ("after", args.after),
        ("before", args.before),
    ] {
        if let Some(v) = value.filter(|v| !v.trim().is_empty()) {
            query.push_str(&format!(" {key}:\"{}\"", v.trim().replace('"', "")));
        }
    }
    if let Some(project) = project {
        query.push_str(&format!(" project:\"{project}\""));
    }
    // Looked for as a word it would find nothing, and seem to say there is nothing.
    if let Some(filter) = filters_in(&query).1.first() {
        return Err(Error::Invalid(format!(
            "The day in `{filter}` cannot be read: give YYYY-MM-DD, YYYY-MM, YYYY or a word such as today or last-week"
        )));
    }
    let limit = args.limit.unwrap_or(10).clamp(1, 100);
    // What is on boards and in diagrams keeps a few of the places, so many
    // notes with the same words do not hide it.
    let things = k.search_things(&query, limit)?;
    let notes = k.search(&query, limit)?;
    let for_things = things
        .len()
        .min((limit / 3).max(limit.saturating_sub(notes.len())));
    let mut hits: Vec<Value> = notes
        .into_iter()
        .take(limit - for_things)
        .map(|hit| {
            without_empty(json!({ "path": hit.path, "title": hit.title, "snippet": hit.snippet }))
        })
        .collect();
    hits.extend(things.into_iter().take(for_things).map(|hit| {
        without_empty(json!({
            "path": hit.path, "title": hit.title, "type": hit.kind, "node": hit.node, "snippet": hit.snippet
        }))
    }));
    Ok(Value::Array(hits))
}

/// The one door to a page for an agent: the page `reference` names, or why it
/// has none. What must not reach an agent is refused here, for `read_note` and
/// for every tool that hands out words of a page it was not asked for by name.
fn open_page(k: &Kasten, reference: &str) -> Result<NoteFile> {
    k.read(&k.resolve(reference)?)
}

/// Whether an agent may be told of the file at `path` and given words of it: a
/// page only when `read_note` would open it. Other files (a PDF, a deck, a
/// LaTeX source) have no such door yet.
pub(super) fn may_see(k: &Kasten, path: &str) -> bool {
    !is_note(path) || open_page(k, path).is_ok_and(|note| note.meta.path == path)
}

pub(crate) fn read_note(k: &Kasten, args: ReadNoteArgs) -> Result<Value> {
    let note = open_page(k, &args.note)?;
    let mut out = part(&note, &args.wanted())?;
    if args.with_backlinks {
        out["backlinks"] = json!(k.backlinks(&note.meta.path)?);
    }
    Ok(out)
}

pub(crate) fn list_notes(k: &Kasten, args: ListNotesArgs) -> Result<Value> {
    let project = project_folder(k, args.project)?;
    let all = k.list()?;
    let home = home_of(&all);
    let mut notes: Vec<NoteMeta> = all
        .into_iter()
        .filter(|n| n.kind != "template")
        .filter(|n| {
            project
                .as_ref()
                .is_none_or(|p| n.project.as_deref() == Some(p.as_str()))
        })
        .filter(|n| {
            args.tag.as_ref().is_none_or(|t| {
                n.tags
                    .iter()
                    .any(|x| x.eq_ignore_ascii_case(t.trim_start_matches('#')))
            })
        })
        .filter(|n| {
            args.note_type
                .as_ref()
                .is_none_or(|t| n.kind.eq_ignore_ascii_case(t.trim()))
        })
        .collect();
    match choice(
        &args.sort,
        &["updated", "title", "created"],
        "updated",
        "sort",
    )? {
        "title" => notes.sort_by_key(|n| n.title.to_lowercase()),
        "created" => {
            notes.sort_by_cached_key(|n| {
                std::cmp::Reverse((moment(n.created.as_deref()), n.created.clone()))
            });
        }
        _ => notes.sort_by_key(|n| std::cmp::Reverse(n.modified)),
    }
    let total = notes.len();
    let rows: Vec<Value> = notes
        .iter()
        .take(args.limit.unwrap_or(50).clamp(1, 500))
        .map(|note| {
            let mut out = row(note, args.excerpts);
            if home.as_deref() == Some(note.path.as_str()) {
                out["home"] = json!(true);
            }
            out
        })
        .collect();
    Ok(json!({ "total": total, "notes": rows }))
}

/// Refuses a key that no property, built-in value or row has: the empty list
/// it gives would say that no note matches.
fn known_key(key: &str, tag: &str, schema: Option<&TagSchema>, rows: &[NoteMeta]) -> Result<()> {
    let own: Vec<&str> = schema.map_or(Vec::new(), |s| {
        s.properties.iter().map(|p| p.key.as_str()).collect()
    });
    let known = [
        "title", "created", "updated", "modified", "project", "type", "tags",
    ];
    if own.contains(&key) || known.contains(&key) || rows.is_empty() {
        return Ok(());
    }
    if rows.iter().any(|row| row.props.get(key).is_some()) {
        return Ok(());
    }
    Err(Error::Invalid(format!(
        "#{tag} has no property “{key}”. It has: {}",
        own.into_iter().chain(known).collect::<Vec<_>>().join(", ")
    )))
}

pub(crate) fn query_tag(k: &Kasten, args: QueryTagArgs) -> Result<Value> {
    let tag = args.tag.trim().trim_start_matches('#').to_owned();
    let schema = k
        .tag_schemas()?
        .into_iter()
        .find(|s| s.name.eq_ignore_ascii_case(&tag));
    let everything = k.list()?;
    // How many sub-pages each page has, from the index's parent ids.
    let mut children: std::collections::HashMap<&str, usize> = Default::default();
    for parent in everything.iter().filter_map(|n| n.parent.as_deref()) {
        *children.entry(parent).or_default() += 1;
    }
    let child_counts: std::collections::HashMap<String, usize> = children
        .into_iter()
        .map(|(id, count)| (id.to_owned(), count))
        .collect();
    let mut tagged: Vec<NoteMeta> = everything
        .iter()
        .filter(|n| n.kind != "template" && n.tags.iter().any(|t| t.eq_ignore_ascii_case(&tag)))
        .cloned()
        .collect();
    // Formula properties are worked out here, on these copies, and not stored.
    let problems = match &schema {
        Some(schema) => {
            let day = Day::parse(&today()).unwrap_or(Day(0));
            k.fill_formulas(schema, &mut tagged, &everything, day)?
        }
        None => Default::default(),
    };
    let views: Vec<Value> = schema.as_ref().map(|s| s.views.clone()).unwrap_or_default();
    let saved = match &args.view {
        Some(name) => Some(
            views
                .iter()
                .find(|v| {
                    v.get("name")
                        .and_then(Value::as_str)
                        .is_some_and(|n| n.eq_ignore_ascii_case(name.trim()))
                })
                .cloned()
                .ok_or_else(|| {
                    Error::Invalid(format!("#{tag} has no view called “{}”", name.trim()))
                })?,
        ),
        None => None,
    };
    for key in args.filter.keys().chain(args.sort.as_ref()) {
        known_key(key.trim_start_matches('-'), &tag, schema.as_ref(), &tagged)?;
    }
    // The rows the saved view shows the person, then the filters given; in the
    // order given, else the view's.
    let part = |key: &str| {
        let view = saved.as_ref()?;
        view.get(key).cloned()
    };
    let shown = json!({"filter": part("filter"), "filter_mode": part("filter_mode")});
    let filters: Vec<Value> = args
        .filter
        .iter()
        .map(|(key, value)| json!({"key": key, "op": "is", "value": value}))
        .collect();
    let (sort, order) = match &args.sort {
        Some(sort) => match sort.strip_prefix('-') {
            Some(key) => (json!([{"key": key, "dir": "desc"}]), None),
            None => (json!([{"key": sort, "dir": "asc"}]), None),
        },
        None => (part("sort").unwrap_or(json!([])), part("order")),
    };
    let rows = k.view_rows(tagged, &shown, schema.as_ref())?;
    let rows = k.view_rows(
        rows,
        &json!({"filter": filters, "sort": sort, "order": order}),
        schema.as_ref(),
    )?;
    let columns = saved
        .as_ref()
        .filter(|v| v.get("type").and_then(Value::as_str) == Some("kanban"))
        .and_then(|v| {
            let selects = schema
                .as_ref()?
                .properties
                .iter()
                .filter(|p| p.kind == "select");
            let group = v.get("group_by").and_then(Value::as_str);
            let def = selects
                .clone()
                .find(|p| Some(p.key.as_str()) == group)
                .or_else(|| selects.clone().next())?;
            Some(json!({"group_by": def.key, "columns": board_columns(&rows, def)}))
        });
    let total = rows.len();
    let limit = args.limit.unwrap_or(100).clamp(1, 500);
    let rows: Vec<Value> = rows
        .iter()
        .take(limit)
        .map(|n| {
            let mut row = json!({
                "path": n.path,
                "id": n.id,
                "title": n.title,
                "props": n.props,
                "parent": n.parent,
                "children": n.id.as_ref().and_then(|id| child_counts.get(id)).copied().unwrap_or(0),
            });
            // Why a formula cell is empty, by property.
            if let Some(why) = problems.get(&n.path) {
                row["problems"] = json!(why);
            }
            row
        })
        .collect();
    let names: Vec<&str> = views
        .iter()
        .filter_map(|v| v.get("name")?.as_str())
        .collect();
    let mut out =
        json!({ "tag": tag, "schema": schema, "views": names, "total": total, "rows": rows });
    if let Some(board) = columns {
        out["board"] = board;
    }
    Ok(out)
}

pub(crate) fn get_journal(k: &Kasten, args: JournalArgs) -> Result<Value> {
    if let Some(happened) = happened::asked(k, &args) {
        return happened;
    }
    let date = args.date.unwrap_or_else(today);
    let project = args.project.as_deref().filter(|p| !p.trim().is_empty());
    let path = kasten_core::journal_path_in(k.vault(), project, &date)?;
    if !k.vault().exists(&path) {
        return Ok(json!({ "date": date, "exists": false }));
    }
    part(&k.read(&path)?, &Wanted::default())
}

pub(crate) fn get_history(k: &Kasten, args: HistoryArgs) -> Result<Value> {
    let path = k.resolve(&args.note)?;
    if !k.has_history() {
        return Err(Error::Invalid("This vault keeps no history".to_owned()));
    }
    as_json(k.log(Some(&path), args.limit.unwrap_or(20).clamp(1, 200))?)
}

pub(crate) fn list_tags(k: &Kasten) -> Result<Value> {
    let mut counts: std::collections::BTreeMap<String, usize> = Default::default();
    for note in k.list()?.into_iter().filter(|n| n.kind != "template") {
        for tag in note.tags {
            *counts.entry(tag.to_lowercase()).or_default() += 1;
        }
    }
    Ok(json!({ "tags": counts, "schemas": k.tag_schemas()? }))
}
