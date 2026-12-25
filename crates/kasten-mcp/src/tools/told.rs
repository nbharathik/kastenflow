//! What an agent is told after it changed a page: which blocks are different
//! now, with the ids and hashes its next `edit_page` names, and what looks wrong
//! with them (kasten_core::pages::findings). So it need not read the page again
//! to go on, and sees at once a link that leads nowhere.

use std::collections::HashSet;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

use kasten_core::agent::AgentOp;
use kasten_core::pages::findings;
use kasten_core::{Kasten, content_hash};
use serde_json::{Value, json};

use super::lookup::Lookup;

/// A batch may change many pages: so many are looked at.
const MOST_PAGES: usize = 10;

/// The pages an op changes that are there now, with their text.
pub(super) struct Before(Vec<(String, String)>);

fn collect(l: &dyn Lookup, op: &AgentOp, out: &mut Vec<(String, String)>) {
    let path = match op {
        AgentOp::Batch { ops, .. } => {
            ops.iter().for_each(|op| collect(l, op, out));
            return;
        }
        AgentOp::EditPage { path, .. }
        | AgentOp::Append { path, .. }
        | AgentOp::ReplaceSection { path, .. } => path.clone(),
        AgentOp::JournalAppend { date, project, .. } => {
            let vault = l.kasten().vault();
            match kasten_core::journal_path_in(vault, project.as_deref(), date) {
                Ok(path) => path,
                Err(_) => return,
            }
        }
        _ => return,
    };
    if out.len() < MOST_PAGES
        && !out.iter().any(|(known, _)| *known == path)
        && let Ok(text) = l.text_of(&path)
    {
        out.push((path, text));
    }
}

pub(super) fn before(l: &dyn Lookup, op: &AgentOp) -> Before {
    let mut pages = Vec::new();
    collect(l, op, &mut pages);
    Before(pages)
}

/// Whether the op writes words into a page.
fn writes_a_page(op: &AgentOp) -> bool {
    match op {
        AgentOp::Batch { ops, .. } => ops.iter().any(writes_a_page),
        AgentOp::EditPage { .. }
        | AgentOp::Append { .. }
        | AgentOp::ReplaceSection { .. }
        | AgentOp::JournalAppend { .. }
        | AgentOp::CreateNote { .. }
        | AgentOp::Capture { .. }
        | AgentOp::Edit { .. } => true,
        _ => false,
    }
}

/// The kinds of file a link may name by its ending.
fn known_file(target: &str) -> Option<&str> {
    let ending = Path::new(target).extension()?.to_str()?;
    [
        "canvas", "drawio", "deck", "yaml", "png", "jpg", "jpeg", "gif", "svg", "webp", "avif",
        "pdf", "mp3", "mp4", "wav", "webm", "mov", "csv", "tex", "bib",
    ]
    .into_iter()
    .find(|known| known.eq_ignore_ascii_case(ending))
}

/// What is wrong with a link's target, if it is known to be wrong.
fn wrong_link(l: &dyn Lookup, target: &str) -> Option<String> {
    let target = target.split('#').next().unwrap_or_default().trim();
    let k = l.kasten();
    if target.is_empty() || target.contains("://") || kasten_core::days::day_of(target).is_some() {
        return None;
    }
    // It leads somewhere, which an AI is told already by its being “hidden page 3”.
    let veil = k.veil();
    if veil.hides(target) || veil.hides_title(target) || veil.names_hidden(target) {
        return None;
    }
    let missing = |there: bool, what: &str| {
        (!there).then(|| format!("leads nowhere: there is no {what} called that"))
    };
    match known_file(target) {
        Some("canvas") => return missing(l.resolve_board(target).is_ok(), "whiteboard"),
        Some("drawio") => return missing(l.resolve_diagram(target).is_ok(), "diagram"),
        Some("deck") => return missing(k.resolve_deck(target).is_ok(), "deck"),
        // Pictures, tag views and other files are named in too many ways to be sure of one.
        Some(_) => return None,
        None => {}
    }
    let why = l.resolve(target).err()?.to_string();
    let other = l.resolve_board(target).is_ok()
        || l.resolve_diagram(target).is_ok()
        || k.resolve_deck(target).is_ok();
    if other {
        None
    } else if why.starts_with("Several") {
        Some(format!("could be more than one note. {why}"))
    } else {
        Some("leads nowhere: no note has that title".to_owned())
    }
}

/// Adds to `out` (what the op came to) the changed blocks of the page and what looks wrong with them.
pub(super) fn after(l: &dyn Lookup, op: &AgentOp, before: Before, out: &mut Value) {
    if !matches!(out["status"].as_str(), Some("done" | "staged")) {
        return;
    }
    let batch = matches!(op, AgentOp::Batch { .. });
    let mut warnings = Vec::new();
    for (path, was) in &before.0 {
        let Ok(is) = l.text_of(path) else { continue };
        if content_hash(was) == content_hash(&is) {
            continue;
        }
        let found = findings(Some(was), &is, |target, _| wrong_link(l, target));
        if batch {
            warnings.extend(found.warnings.into_iter().map(|w| format!("{path}, {w}")));
        } else if let Value::Object(told) = &mut out["result"]
            && let Ok(Value::Object(found)) = serde_json::to_value(&found)
        {
            told.extend(found);
        }
    }
    // A page that is new: whoever wrote it knows its blocks, but not what is wrong with them.
    if matches!(op, AgentOp::CreateNote { .. } | AgentOp::Capture { .. })
        && let Some(path) = out["result"]["path"].as_str()
        && let Ok(is) = l.text_of(path)
    {
        warnings.extend(findings(None, &is, |target, _| wrong_link(l, target)).warnings);
    }
    if !warnings.is_empty()
        && let Value::Object(told) = &mut out["result"]
    {
        told.insert("warnings".to_owned(), json!(warnings));
    }
}

/// The sessions that were told of the user's skills after their first writing.
fn reminded() -> &'static Mutex<HashSet<String>> {
    static REMINDED: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    REMINDED.get_or_init(Mutex::default)
}

/// Notes that the session knows of the user's skills; false when it did already.
pub fn knows_skills(session: &str) -> bool {
    reminded()
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .insert(session.to_owned())
}

/// Once in a session that writes: the user's writing skills, for an agent that began without looking.
pub(super) fn remind(k: &Kasten, session: &str, op: &AgentOp, out: &mut Value) {
    if writes_a_page(op)
        && knows_skills(session)
        && let Some(words) = crate::groups::skills_for(k, "pages")
    {
        out["skills"] = json!(words);
    }
}
