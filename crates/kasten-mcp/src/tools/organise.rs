//! `organise_project`: a whole project put in order by one plan. Without
//! changes it answers what rules find by themselves; with changes it keeps the
//! plan for the person, who ticks what they want. It never changes a page.

use std::collections::BTreeMap;

use kasten_core::agent::Session;
use kasten_core::plan::{Checked, MAX_CHANGES, NEW, Plan, PlanChange};
use kasten_core::{Error, Instant, Kasten, Result};
use serde_json::{Map, Value, json};

use super::as_json;
use super::reshape::folder;
use crate::params_reshape::OrganiseProjectArgs;

/// The most findings told at once; the counts are of all.
const MOST_TOLD: usize = 100;

/// Each kind of change with the fields it must have, and those it may have.
/// A field no kind knows is refused: left unread, a wrong name would turn
/// "move to this project" into "move to the library".
const KINDS: [(&str, &[&str], &[&str]); 12] = [
    ("new_page", &["title"], &["parent", "body"]),
    ("move", &["path"], &["project"]),
    ("rename", &["path", "title"], &[]),
    ("nest", &["path"], &["parent"]),
    ("tag", &["path"], &["add", "remove"]),
    ("merge", &["into", "from"], &[]),
    ("split", &["path"], &["headings", "level"]),
    ("trash", &["path"], &[]),
    ("link", &["path", "to"], &["words"]),
    ("fix_link", &["path", "target", "to"], &[]),
    ("lift_tasks", &["path", "tasks", "into"], &[]),
    ("layout", &["path"], &["layout"]),
];

/// Fields of any change, beside those of its kind.
const EVERY: [&str; 4] = ["do", "id", "why", "needs"];
/// The fields that name a page.
const PAGES: [&str; 5] = ["path", "parent", "into", "from", "to"];

/// What is wrong with the fields of a change, if anything is.
fn misfit(change: &Map<String, Value>) -> Option<String> {
    let kind = change.get("do").and_then(Value::as_str).unwrap_or_default();
    let Some((_, must, may)) = KINDS.iter().find(|(name, ..)| *name == kind) else {
        let names: Vec<&str> = KINDS.iter().map(|(name, ..)| *name).collect();
        return Some(format!("`do` is one of {}", names.join(", ")));
    };
    let fields = || must.iter().chain(*may);
    let takes = || fields().copied().collect::<Vec<_>>().join(", ");
    if let Some(missing) = must.iter().find(|field| !change.contains_key(**field)) {
        return Some(format!("`{missing}` is missing: {kind} takes {}", takes()));
    }
    let known = |key: &str| EVERY.contains(&key) || fields().any(|field| *field == key);
    let odd = change.keys().find(|key| !known(key))?;
    Some(format!("{kind} has no `{odd}`: it takes {}", takes()))
}

/// What a change of a plan is, in words: told with what the rules find, so
/// that the list of tools stays short.
fn how() -> String {
    let kinds: Vec<String> = KINDS
        .iter()
        .map(|(kind, must, may)| {
            let fields = must.iter().map(|field| (*field).to_owned());
            let fields = fields.chain(may.iter().map(|field| format!("{field}?")));
            format!("{kind} {}", fields.collect::<Vec<_>>().join(" "))
        })
        .collect();
    format!(
        "A change has `do`, a `why` of a few words, and its fields (? may be left out): {}. `from`, `headings`, `tasks`, `add` and `remove` are lists. A move with no project goes to the library, a nest with no parent to the top of the project; a link without words is put at the end of the page. Name pages as they are now, or `{NEW}<id>` for the one that the new_page with that `id` makes. At most {MAX_CHANGES} changes",
        kinds.join("; ")
    )
}

/// The page a field names by its path, title or id, as a path. What is no
/// page stays as it is written, for the check to name.
fn as_path(k: &Kasten, page: &mut Value) {
    match page {
        Value::String(name) if !name.starts_with(NEW) => {
            if let Ok(path) = k.resolve(name) {
                *name = path;
            }
        }
        Value::Array(pages) => pages.iter_mut().for_each(|page| as_path(k, page)),
        _ => {}
    }
}

/// A change as the core reads it, or why it is none.
fn change(k: &Kasten, mut sent: Map<String, Value>) -> std::result::Result<PlanChange, String> {
    if let Some(why) = misfit(&sent) {
        return Err(why);
    }
    for field in PAGES {
        if let Some(page) = sent.get_mut(field) {
            as_path(k, page);
        }
    }
    if let Some(Value::String(project)) = sent.get_mut("project")
        && let Ok(found) = folder(k, project)
    {
        *project = found;
    }
    serde_json::from_value(Value::Object(sent)).map_err(|err| err.to_string())
}

/// The title of the project named by its title, folder name or page.
pub(crate) fn project_named(k: &Kasten, reference: &str) -> Result<String> {
    let page = format!("projects/{}/_project.md", folder(k, reference)?);
    Ok(k.read(&page)?.meta.title)
}

fn kind_of(change: &PlanChange) -> String {
    as_json(&change.what)
        .ok()
        .and_then(|what| Some(what.get("do")?.as_str()?.to_owned()))
        .unwrap_or_default()
}

/// The changes that cannot be made, with the reason.
fn refused(checked: &Checked) -> Vec<Value> {
    checked
        .stands
        .iter()
        .filter_map(|stand| Some(json!({ "id": stand.id, "why": stand.refused.as_ref()? })))
        .collect()
}

/// Pages left alone, where there are any.
fn left_alone(checked: &Checked, out: &mut Value) {
    if checked.locked > 0 {
        out["locked_pages"] = json!(checked.locked);
    }
    if checked.hidden > 0 {
        out["pages_kept_from_you"] = json!(checked.hidden);
    }
}

/// What the rules find, for an agent to start from.
fn found(k: &Kasten, project: &str) -> Result<Value> {
    let checked = k.check_plan(&k.tidy_project(project)?)?;
    let stand: Vec<&PlanChange> = checked
        .plan
        .changes
        .iter()
        .zip(&checked.stands)
        .filter(|(_, stand)| stand.refused.is_none())
        .map(|(change, _)| change)
        .collect();
    let mut counts: BTreeMap<String, usize> = BTreeMap::new();
    for change in &stand {
        *counts.entry(kind_of(change)).or_default() += 1;
    }
    let told: Vec<&&PlanChange> = stand.iter().take(MOST_TOLD).collect();
    let mut out = json!({
        "project": project,
        "found": stand.len(),
        "counts": counts,
        "changes": as_json(told)?,
        "how": how(),
        "next": "Nothing is changed. Send the ones that are right, with your own, as `changes` in one call",
    });
    left_alone(&checked, &mut out);
    Ok(out)
}

pub(crate) fn organise_project(
    k: &Kasten,
    session: &Session,
    a: OrganiseProjectArgs,
) -> Result<Value> {
    let project = folder(k, &a.project)?;
    if a.changes.is_empty() {
        return found(k, &project);
    }
    let total = a.changes.len();
    let mut changes = Vec::with_capacity(total);
    let mut wrong = Vec::new();
    for (index, mut sent) in a.changes.into_iter().enumerate() {
        // Named by its place unless it has a name, so a refusal can be found.
        let id = match sent.get("id").and_then(Value::as_str).map(str::trim) {
            Some(id) if !id.is_empty() => id.to_owned(),
            _ => format!("c{}", index + 1),
        };
        sent.insert("id".to_owned(), json!(id));
        match change(k, sent) {
            Ok(change) => changes.push(change),
            Err(why) => wrong.push(json!({ "id": id, "why": why })),
        }
    }
    if changes.is_empty() {
        let first = wrong.first().map(|w| format!("{}: {}", w["id"], w["why"]));
        return Err(Error::Invalid(format!(
            "No change of this plan can be read. {}",
            first.unwrap_or_default().replace('"', "")
        )));
    }
    let plan = Plan {
        project,
        note: a.note,
        changes,
        seen: BTreeMap::new(),
    };
    let kept = k.propose_plan(session, plan, Instant::now())?;
    wrong.extend(refused(&kept.checked));
    let mut out = json!({
        "status": "pending_review",
        "proposal": kept.proposal,
        "waiting": total - wrong.len(),
        "session": session.id,
        "note": "The user looks through the plan and ticks what they want. Nothing is changed until then",
    });
    if !wrong.is_empty() {
        out["refused"] = json!(wrong);
    }
    left_alone(&kept.checked, &mut out);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn of(change: Value) -> Option<String> {
        misfit(change.as_object().unwrap())
    }

    #[test]
    fn a_change_with_a_field_nobody_knows_is_told_what_it_takes() {
        assert_eq!(of(json!({"do": "trash", "path": "a", "why": "old"})), None);
        assert_eq!(of(json!({"do": "nest", "path": "a", "needs": []})), None);
        let odd = of(json!({"do": "move", "path": "a", "to": "Trip"})).unwrap();
        assert_eq!(odd, "move has no `to`: it takes path, project");
        let missing = of(json!({"do": "merge", "into": "a"})).unwrap();
        assert!(missing.starts_with("`from` is missing"), "{missing}");
        assert!(of(json!({"do": "delete"})).unwrap().contains("fix_link"));
    }

    #[test]
    fn the_kinds_are_the_ones_the_core_reads() {
        for (kind, must, may) in KINDS {
            let mut change = Map::from_iter([("do".to_owned(), json!(kind))]);
            for field in must.iter().chain(may) {
                let value = match *field {
                    "from" | "tasks" | "headings" | "add" | "remove" => json!(["x"]),
                    "level" => json!(2),
                    _ => json!("x"),
                };
                change.insert((*field).to_owned(), value);
            }
            let sent = Value::Object(change);
            let read: PlanChange = serde_json::from_value(sent.clone()).unwrap();
            // Every field was read, so each comes back.
            let back = serde_json::to_value(&read).unwrap();
            for (key, value) in sent.as_object().unwrap() {
                assert_eq!(&back[key], value, "{kind}.{key}");
            }
        }
    }
}
