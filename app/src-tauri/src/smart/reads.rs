//! What a smart page may read: notes by tag (with filters and sorts), lists,
//! one note, search, a journal day, its project, to-dos and boards. The
//! shapes are the page's own and stay as they are: pages people made count on
//! every field, empty ones too, and on the whole text of a note, while the
//! tools agents read with leave things out and give long notes in parts. A
//! note's `props` hold its tag properties. Tags, projects and
//! types are narrowed in the index, so a read costs what it gives and not what
//! the vault holds; a reader's `grant` is still asked of every note it gets.

use kasten_core::frontmatter::split;
use kasten_core::index::{NoteFilter, TaskFilter};
use kasten_core::smart::{MAX_QUERY_LIMIT, QuerySpec};
use kasten_core::{Instant, Kasten, NoteFile, NoteMeta};
use serde_json::{Value, json};

/// Notes a plain list gives at most.
const LIST_LIMIT: usize = 1_000;
/// Notes a query gives when it names no limit.
const QUERY_DEFAULT: usize = 1_000;
/// To-dos a call gives at most.
const TASK_LIMIT: usize = 2_000;

/// Hits a search gives when it names no limit, and at most.
const SEARCH_DEFAULT: usize = 20;
const SEARCH_LIMIT: usize = 100;

fn err(error: kasten_core::Error) -> String {
    error.to_string()
}

fn tag_of(tag: &str) -> &str {
    tag.trim().trim_start_matches('#')
}

/// A note as a page reads it in a list.
pub fn row(note: &NoteMeta) -> Value {
    json!({
        "id": note.id,
        "path": note.path,
        "title": note.title,
        "type": note.kind,
        "project": note.project,
        "tags": note.tags,
        "props": note.props,
        "created": note.created,
        "updated": note.updated,
        "excerpt": note.excerpt,
    })
}

/// A note with its whole text and its frontmatter as it is written.
fn whole(note: &NoteFile) -> Value {
    let parts = split(&note.text);
    let yaml = parts
        .prefix
        .trim_start_matches('\u{feff}')
        .trim_start_matches("---")
        .trim_end()
        .trim_end_matches("---")
        .trim_matches(['\r', '\n']);
    json!({
        "path": note.meta.path,
        "id": note.meta.id,
        "title": note.meta.title,
        "type": note.meta.kind,
        "tags": note.meta.tags,
        "props": note.meta.props,
        "locked": note.meta.locked,
        "hash": note.hash,
        "created": note.meta.created,
        "updated": note.meta.updated,
        "frontmatter": yaml,
        "body": parts.body,
    })
}

/// One note, by its id, path or title.
pub fn read(kasten: &Kasten, id: &str) -> Result<Value, String> {
    let path = kasten.resolve(id).map_err(err)?;
    Ok(whole(&kasten.read(&path).map_err(err)?))
}

/// The notes a search finds, the best first.
pub fn search(kasten: &Kasten, q: &str, limit: Option<usize>) -> Result<Value, String> {
    let limit = limit.unwrap_or(SEARCH_DEFAULT).clamp(1, SEARCH_LIMIT);
    let hits = kasten.search(q, limit).map_err(err)?;
    serde_json::to_value(hits).map_err(|e| e.to_string())
}

/// The journal page of a day.
pub fn journal(kasten: &Kasten, date: &str) -> Result<Value, String> {
    let path = kasten_core::journal_path_in(kasten.vault(), None, date).map_err(err)?;
    if !kasten.vault().exists(&path) {
        return Ok(json!({ "date": date, "exists": false }));
    }
    Ok(whole(&kasten.read(&path).map_err(err)?))
}

/// The notes tagged `spec.tag`, filtered and sorted as a database view would.
pub fn query(kasten: &Kasten, spec: &QuerySpec) -> Result<Value, String> {
    query_in(kasten, spec, &|_| true)
}

/// `query` among the notes `grant` lets through (it is asked of a note's path), so the limit counts notes the reader may see and
/// notes it may not see cannot use it up.
pub fn query_in(
    kasten: &Kasten,
    spec: &QuerySpec,
    grant: &dyn Fn(&str) -> bool,
) -> Result<Value, String> {
    let tag = tag_of(&spec.tag);
    let schema = kasten
        .tag_schemas()
        .map_err(err)?
        .into_iter()
        .find(|s| s.name.eq_ignore_ascii_case(tag));
    let tagged: Vec<NoteMeta> = kasten
        .notes_like(&NoteFilter {
            tag: Some(tag),
            ..NoteFilter::default()
        })
        .map_err(err)?
        .into_iter()
        .filter(|n| grant(&n.path))
        .collect();
    let view = json!({
        "filter": serde_json::to_value(&spec.filter).map_err(|e| e.to_string())?,
        "sort": serde_json::to_value(&spec.sort).map_err(|e| e.to_string())?,
    });
    let limit = spec
        .limit
        .map_or(QUERY_DEFAULT, |n| n.min(MAX_QUERY_LIMIT) as usize);
    let rows: Vec<Value> = kasten
        .view_rows(tagged, &view, schema.as_ref())
        .map_err(err)?
        .iter()
        .take(limit)
        .map(row)
        .collect();
    Ok(Value::Array(rows))
}

/// Notes by project, tag and type, the newest first.
pub fn list(
    kasten: &Kasten,
    project: Option<&str>,
    tag: Option<&str>,
    note_type: Option<&str>,
) -> Result<Value, String> {
    let notes = kasten
        .notes_like(&NoteFilter {
            tag: tag.map(tag_of),
            project,
            kind: note_type,
            newest: Some(LIST_LIMIT),
        })
        .map_err(err)?;
    Ok(Value::Array(notes.iter().map(row).collect()))
}

/// To-dos, open or done, by project and tag.
pub fn tasks(
    kasten: &Kasten,
    project: Option<&str>,
    tag: Option<&str>,
    done: Option<bool>,
) -> Result<Value, String> {
    tasks_in(kasten, project, tag, done, &|_| true)
}

/// `tasks` among the notes `grant` lets through (asked of the note's path), before the most a call gives is counted.
pub fn tasks_in(
    kasten: &Kasten,
    project: Option<&str>,
    tag: Option<&str>,
    done: Option<bool>,
    grant: &dyn Fn(&str) -> bool,
) -> Result<Value, String> {
    let rows: Vec<Value> = kasten
        .tasks_like(&TaskFilter {
            tag: tag.map(tag_of),
            project,
            done,
        })
        .map_err(err)?
        .into_iter()
        .filter(|(_, r)| grant(&r.path))
        .take(TASK_LIMIT)
        .map(|(id, r)| {
            json!({
                "id": id,
                "path": r.path,
                "title": r.title,
                "line": r.line,
                "done": r.done,
                "text": r.text,
                "due": r.due,
                "at": r.at,
            })
        })
        .collect();
    Ok(Value::Array(rows))
}

/// The project the page lives in, or nothing for a page that is in none.
pub fn project(kasten: &Kasten, page: &NoteFile, now: Instant) -> Result<Value, String> {
    let Some(slug) = page.meta.project.as_deref() else {
        return Ok(Value::Null);
    };
    let title = kasten
        .notes_like(&NoteFilter {
            project: Some(slug),
            kind: Some("project"),
            ..NoteFilter::default()
        })
        .map_err(err)?
        .into_iter()
        .next()
        .map_or_else(|| slug.to_owned(), |n| n.title);
    Ok(json!({
        "slug": slug,
        "title": title,
        "folder": format!("projects/{slug}"),
        "mode": kasten.agent_mode(Some(slug), now),
    }))
}

/// The path a note id, title or page path leads to, for the window to open.
pub fn open(kasten: &Kasten, target: &str) -> Result<Value, String> {
    let target = target.trim();
    if let Ok(path) = kasten.resolve(target) {
        return Ok(json!({ "path": path }));
    }
    // A file that is not a note (a board, a deck, a diagram): its path, when it is plainly inside the vault.
    let plain = !target.starts_with('/')
        && !target.contains(['\\', ':'])
        && target
            .split('/')
            .all(|part| !part.is_empty() && !part.starts_with('.'));
    let kinds = [".canvas", ".deck", ".drawio", ".drawio.svg"];
    if plain
        && kasten
            .vault()
            .file_of(target, &kinds)
            .is_ok_and(|file| file.is_file())
    {
        return Ok(json!({ "path": target }));
    }
    Err(format!("There is nothing called “{target}” to open."))
}
