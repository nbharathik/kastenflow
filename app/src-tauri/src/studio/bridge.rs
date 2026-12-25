//! What a Studio's page may ask of the app, version 1. The page is code a model wrote, so each call
//! is held to the manifest before anything is read or written: a note the manifest does not list is
//! answered as if it were not there, rows are filtered to what is listed, and the page's own data
//! and the notes it makes are the only things it can change. Writes run as the agent
//! `studio:<folder>`. The notes it makes go through the same tools an agent uses, so the project's
//! agent mode (Review keeps a change as a proposal), locks, limits and Undo apply. Its own data is the
//! page's state, not a change to the person's notes: it is kept at once in every mode (a core op that
//! still refuses a locked Studio, a manifest without `"data": true` and a value that is too big, and
//! that Undo takes back). Nothing here deletes anything.

use std::collections::HashMap;

use kasten_core::smart::{BridgeCall, BridgeError, BridgeErrorCode, MAX_ANSWER_BYTES};
use kasten_core::studio::{StudioManifest, data_rel};
use kasten_core::{Instant, Kasten, NoteMeta};
use serde_json::{Value, json};

use crate::smart::Runtime;
use crate::smart::reads;

/// Notes a list gives at most.
const LIST_LIMIT: usize = 1_000;
/// A body longer than this makes a page, not a card.
const CARD_CHARS: usize = 600;
/// The hits a search first asks for, and the most it looks through to find the ones the page may see.
const FIRST_SEARCHED: usize = 100;
const MOST_SEARCHED: usize = 1_600;

fn fail(code: BridgeErrorCode, message: impl Into<String>) -> BridgeError {
    BridgeError {
        code,
        message: message.into(),
    }
}

fn not_found(what: &str) -> BridgeError {
    fail(
        BridgeErrorCode::NotFound,
        format!("There is no note called “{what}”."),
    )
}

/// What the manifest lets the page see: every note's tags and project by path, so the grants can
/// be asked about a path alone.
pub(super) struct Reach<'a> {
    manifest: &'a StudioManifest,
    metas: Vec<NoteMeta>,
    by_path: HashMap<String, usize>,
}

impl<'a> Reach<'a> {
    pub(super) fn new(kasten: &Kasten, manifest: &'a StudioManifest) -> Result<Self, BridgeError> {
        let metas = kasten
            .list()
            .map_err(|e| fail(BridgeErrorCode::BadRequest, e.to_string()))?;
        let by_path = metas
            .iter()
            .enumerate()
            .map(|(i, meta)| (meta.path.clone(), i))
            .collect();
        Ok(Reach {
            manifest,
            metas,
            by_path,
        })
    }

    fn meta_ok(&self, meta: &NoteMeta) -> bool {
        meta.kind != "template"
            && self
                .manifest
                .allows(&meta.path, &meta.tags, meta.project.as_deref())
    }

    /// Whether the page may see the note at `path`. A path the index does not know is not seen.
    fn path_ok(&self, path: &str) -> bool {
        self.by_path
            .get(path)
            .is_some_and(|i| self.meta_ok(&self.metas[*i]))
    }

    /// `rows` (a list of objects that each carry a `path`) with what the page may not see taken out.
    fn only_granted(&self, rows: Value) -> Value {
        match rows {
            Value::Array(items) => Value::Array(
                items
                    .into_iter()
                    .filter(|row| {
                        row.get("path")
                            .and_then(Value::as_str)
                            .is_some_and(|path| self.path_ok(path))
                    })
                    .collect(),
            ),
            // An answer of another shape (an object holding lists) is filtered list by list.
            Value::Object(fields) => Value::Object(
                fields
                    .into_iter()
                    .map(|(key, value)| match value {
                        Value::Array(_) => (key, self.only_granted(value)),
                        other => (key, other),
                    })
                    .collect(),
            ),
            other => other,
        }
    }

    /// The notes of a list the page may see, newest first.
    fn list(&self, project: Option<&str>, tag: Option<&str>, note_type: Option<&str>) -> Value {
        let tag = tag.map(|t| t.trim().trim_start_matches('#'));
        let mut notes: Vec<&NoteMeta> = self
            .metas
            .iter()
            .filter(|n| self.meta_ok(n))
            .filter(|n| project.is_none_or(|p| n.project.as_deref() == Some(p)))
            .filter(|n| tag.is_none_or(|t| n.tags.iter().any(|x| x.eq_ignore_ascii_case(t))))
            .filter(|n| note_type.is_none_or(|t| n.kind == t))
            .collect();
        notes.sort_by_key(|n| std::cmp::Reverse(n.modified));
        Value::Array(notes.into_iter().take(LIST_LIMIT).map(reads::row).collect())
    }
}

fn classify(message: String, write: bool) -> BridgeError {
    let lower = message.to_lowercase();
    let code = if ["no note called", "there is nothing called", "not found"]
        .iter()
        .any(|words| lower.contains(words))
    {
        BridgeErrorCode::NotFound
    } else if write {
        BridgeErrorCode::Refused
    } else {
        BridgeErrorCode::BadRequest
    };
    fail(code, message)
}

/// The manifest of the Studio, checked: why the page may do nothing when it is missing or wrong.
fn manifest_of(kasten: &Kasten, folder: &str) -> Result<StudioManifest, BridgeError> {
    let refused = |m: String| fail(BridgeErrorCode::Refused, m);
    let manifest = kasten
        .studio_manifest(folder)
        .map_err(|e| refused(e.to_string()))?
        .ok_or_else(|| {
            refused(
                "This Studio has no app/manifest.json, so it may read and keep nothing.".to_owned(),
            )
        })?;
    let problems = manifest.validate();
    if !problems.is_empty() {
        return Err(refused(format!(
            "The Studio's manifest has a problem: {}",
            problems.join(" ")
        )));
    }
    Ok(manifest)
}

fn tool(
    kasten: &Kasten,
    runtime: &Runtime,
    folder: &str,
    name: &str,
    args: Value,
    now: Instant,
) -> Result<Value, String> {
    kasten_mcp::tools::call_for_page(kasten, &runtime.studio_session(folder, now), name, args)
}

/// Runs one call of the Studio in `folder`.
pub fn handle(
    kasten: &Kasten,
    runtime: &Runtime,
    folder: &str,
    call: &BridgeCall,
    now: Instant,
) -> Result<Value, BridgeError> {
    let page = kasten
        .require_studio(folder)
        .map_err(|e| fail(BridgeErrorCode::Refused, e.to_string()))?;
    let manifest = manifest_of(kasten, folder)?;
    let outcome: Result<Value, BridgeError> = match call {
        BridgeCall::List {
            project,
            tag,
            note_type,
        } => Reach::new(kasten, &manifest)
            .map(|reach| reach.list(project.as_deref(), tag.as_deref(), note_type.as_deref())),
        BridgeCall::Query(spec) => {
            let reach = Reach::new(kasten, &manifest)?;
            // The limit is counted among the notes the page may see: notes it may not see cannot use it up.
            reads::query_in(kasten, spec, &|path| reach.path_ok(path))
                .map(|rows| reach.only_granted(rows))
                .map_err(|m| classify(m, false))
        }
        BridgeCall::Tasks { project, tag, done } => {
            let reach = Reach::new(kasten, &manifest)?;
            reads::tasks_in(kasten, project.as_deref(), tag.as_deref(), *done, &|path| {
                reach.path_ok(path)
            })
            .map(|rows| reach.only_granted(rows))
            .map_err(|m| classify(m, false))
        }
        BridgeCall::Read { id } => {
            let reach = Reach::new(kasten, &manifest)?;
            let path = kasten.resolve(id).map_err(|_| not_found(id))?;
            if !reach.path_ok(&path) {
                return Err(not_found(id));
            }
            tool(
                kasten,
                runtime,
                folder,
                "read_note",
                json!({ "note": path }),
                now,
            )
            .map_err(|m| classify(m, false))
        }
        BridgeCall::Search { q, limit } => {
            let reach = Reach::new(kasten, &manifest)?;
            let wanted = limit.map_or(20, |n| n.clamp(1, 100) as usize);
            search_granted(kasten, &reach, q, (wanted, FIRST_SEARCHED))
        }
        BridgeCall::Open { target } => {
            let reach = Reach::new(kasten, &manifest)?;
            match kasten.resolve(target.trim()) {
                Ok(path) if reach.path_ok(&path) => Ok(json!({ "path": path })),
                _ => Err(not_found(target)),
            }
        }
        BridgeCall::Project => Ok(json!({
            "slug": folder,
            "title": page.meta.title,
            "folder": format!("projects/{folder}"),
            "mode": kasten.agent_mode(Some(folder), now),
        })),
        BridgeCall::DataGet { key } => {
            if !manifest.data {
                return Err(fail(
                    BridgeErrorCode::Refused,
                    "This Studio's manifest does not say \"data\": true, so it keeps no data.",
                ));
            }
            kasten
                .studio_data_get(folder, key)
                .map(|value| value.unwrap_or(Value::Null))
                .map_err(|e| fail(BridgeErrorCode::BadRequest, e.to_string()))
        }
        BridgeCall::DataSet { key, value } => {
            data_set(kasten, runtime, folder, &manifest, key, value, now)
        }
        BridgeCall::CreateNote {
            title,
            tags,
            props,
            body,
            project,
        } => create_note(
            kasten,
            runtime,
            folder,
            &manifest,
            (title, tags, props, body.as_deref().unwrap_or_default()),
            project.as_deref(),
            now,
        ),
        // Everything else a smart page can ask is not part of a Studio's bridge in this version.
        other => Err(fail(
            BridgeErrorCode::Refused,
            format!(
                "A Studio cannot use “{}” in this version: it reads the notes its manifest lists, keeps its own data and makes notes where the manifest says.",
                other.kind()
            ),
        )),
    };
    let value = outcome?;
    let size = serde_json::to_vec(&value).map_or(usize::MAX, |bytes| bytes.len());
    if size > MAX_ANSWER_BYTES {
        return Err(fail(
            BridgeErrorCode::TooLarge,
            "That answer is more than 2 MB. Ask for fewer notes.",
        ));
    }
    Ok(value)
}

/// The best `wanted` hits for `q` among the notes the page may see. The search is asked for more, and again for more, until it
/// has that many that are granted or has nothing left: a vault whose best matches are all in other projects must not leave the page
/// with none. (It reads; nothing is changed.)
pub(super) fn search_granted(
    kasten: &Kasten,
    reach: &Reach<'_>,
    q: &str,
    (wanted, first): (usize, usize),
) -> Result<Value, BridgeError> {
    let mut fetch = first.max(1);
    loop {
        let hits = kasten
            .search(q, fetch)
            .map_err(|e| classify(e.to_string(), false))?;
        let all_there = hits.len() < fetch;
        let granted: Vec<_> = hits
            .into_iter()
            .filter(|hit| reach.path_ok(&hit.path))
            .take(wanted)
            .collect();
        if granted.len() >= wanted || all_there || fetch >= MOST_SEARCHED {
            return serde_json::to_value(granted)
                .map_err(|e| fail(BridgeErrorCode::BadRequest, e.to_string()));
        }
        fetch *= 4;
    }
}

/// Keeps `value` under `key`: the `studio` tool's write of `data/<key>.json`, against the hash just read.
fn data_set(
    kasten: &Kasten,
    runtime: &Runtime,
    folder: &str,
    manifest: &StudioManifest,
    key: &str,
    value: &Value,
    now: Instant,
) -> Result<Value, BridgeError> {
    if !manifest.data {
        return Err(fail(
            BridgeErrorCode::Refused,
            "This Studio's manifest does not say \"data\": true, so it keeps no data.",
        ));
    }
    data_rel(key).map_err(|e| fail(BridgeErrorCode::BadRequest, e.to_string()))?;
    // The page's own data is kept at once in every agent mode (a core op, one commit of the Studio's
    // session that Undo takes back): in Review it would otherwise answer "saved" and keep nothing.
    let session = runtime.studio_session(folder, now);
    kasten
        .studio_data_set(&session, folder, key, value, now)
        .map(|written| json!({ "status": if written.changed { "saved" } else { "unchanged" }, "key": key }))
        .map_err(|e| classify(e.to_string(), true))
}

/// A relation names another note, and the name is looked up in the whole vault, so a page could relate
/// (and so reach, and give an id to) a note its manifest does not list. A page may relate only the notes
/// it may see; one it may not see is answered as if there were no such note, as in a read.
fn related_notes_are_granted(
    kasten: &Kasten,
    manifest: &StudioManifest,
    tags: &[String],
    props: &serde_json::Map<String, Value>,
) -> Result<(), BridgeError> {
    if props.is_empty() {
        return Ok(());
    }
    let schemas = kasten
        .tag_schemas()
        .map_err(|e| fail(BridgeErrorCode::BadRequest, e.to_string()))?;
    let is_relation = |key: &str| {
        schemas
            .iter()
            .filter(|s| {
                tags.iter().any(|t| {
                    t.trim()
                        .trim_start_matches('#')
                        .eq_ignore_ascii_case(&s.name)
                })
            })
            .flat_map(|s| s.properties.iter())
            .any(|p| p.kind == "relation" && p.key == key)
    };
    let mut named: Vec<&str> = Vec::new();
    for (_, value) in props.iter().filter(|(key, _)| is_relation(key)) {
        match value {
            Value::String(item) => named.push(item),
            Value::Array(items) => named.extend(items.iter().filter_map(Value::as_str)),
            _ => {}
        }
    }
    if named.is_empty() {
        return Ok(());
    }
    let reach = Reach::new(kasten, manifest)?;
    for item in named {
        let path = kasten
            .path_of_id(item)
            .ok()
            .flatten()
            .or_else(|| kasten.resolve(item).ok());
        if !path.is_some_and(|path| reach.path_ok(&path)) {
            return Err(fail(
                BridgeErrorCode::NotFound,
                format!("There is no note called “{item}” that this page may relate to."),
            ));
        }
    }
    Ok(())
}

/// Makes a note where the manifest says the page may: in a listed project's folder or the inbox.
fn create_note(
    kasten: &Kasten,
    runtime: &Runtime,
    folder: &str,
    manifest: &StudioManifest,
    (title, tags, props, body): (&String, &Vec<String>, &serde_json::Map<String, Value>, &str),
    project: Option<&str>,
    now: Instant,
) -> Result<Value, BridgeError> {
    // The place: the one named (a project's folder, or inbox), else the first the manifest lists.
    let place = match project.map(str::trim).filter(|p| !p.is_empty()) {
        Some(named) if named.eq_ignore_ascii_case("inbox") => "inbox".to_owned(),
        Some(named) => kasten_core::slugify(named),
        None => manifest.create_notes_in.first().cloned().ok_or_else(|| {
            fail(
                BridgeErrorCode::Refused,
                "This Studio's manifest lists no place in createNotesIn, so it makes no notes.",
            )
        })?,
    };
    let target = (place != "inbox").then_some(place.as_str());
    if !manifest.may_create_in(target) {
        return Err(fail(
            BridgeErrorCode::Refused,
            format!("This Studio's manifest does not let it make notes in “{place}”."),
        ));
    }
    if let Some(folder) = target
        && !kasten
            .root()
            .join("projects")
            .join(folder)
            .join("_project.md")
            .is_file()
    {
        return Err(fail(
            BridgeErrorCode::NotFound,
            format!("There is no project called “{folder}”."),
        ));
    }
    related_notes_are_granted(kasten, manifest, tags, props)?;
    let kind = if target.is_some() && body.chars().count() > CARD_CHARS {
        "page"
    } else {
        "card"
    };
    let session = runtime.studio_session(folder, now);
    // The stricter of the Studio's own project and the note's decides.
    kasten.hold_session_to(&session, Some(folder));
    kasten_mcp::tools::call_for_page(
        kasten,
        &session,
        "create_note",
        json!({
            "type": kind,
            "title": title,
            "body": body,
            "project": target,
            "tags": tags,
            "props": props,
        }),
    )
    .map_err(|m| classify(m, true))
}
