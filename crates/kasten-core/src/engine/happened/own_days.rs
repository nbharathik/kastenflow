//! The days a note names itself, for where the history cannot say.

use super::{Days, Happened, HappenedPage, NOT_TOLD, journal_day};
use crate::days::{day_of, moment};
use crate::engine::boards::project_of;
use crate::note::NoteMeta;

/// Places a note by the days it names itself; false when it names none of these days.
pub(super) fn by_its_days(note: &NoteMeta, days: &Days, out: &mut Happened) -> bool {
    if NOT_TOLD.contains(&note.kind.as_str()) || note.kind == "project" {
        return false;
    }
    let page = |at: u64, day: String| HappenedPage {
        path: note.path.clone(),
        title: note.title.clone(),
        icon: note.icon.clone(),
        kind: note.kind.clone(),
        project: project_of(&note.path),
        at,
        day,
        by: "you",
        agents: Vec::new(),
        commit: None,
        what: "text",
        words: note.words,
    };
    if note.kind == "journal" {
        let Some(day) = journal_day(&note.path).filter(|day| days.hold(day)) else {
            return false;
        };
        if note.words > 0 {
            out.journal.push(page(note.modified, day.to_owned()));
        }
        return true;
    }
    let created = note.created.as_deref().and_then(day_of);
    let updated = note.updated.as_deref().and_then(day_of);
    if let Some(day) = created.filter(|day| days.hold(day)) {
        out.written.push(page(moment(note.created.as_deref()), day));
        return true;
    }
    if let Some(day) = updated.filter(|day| days.hold(day)) {
        out.changed.push(page(moment(note.updated.as_deref()), day));
        return true;
    }
    false
}
