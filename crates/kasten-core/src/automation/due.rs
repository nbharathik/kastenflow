//! Which automations are due, each claimed once. The claim is written before
//! the run begins: one that is cut short shows as failed and is not started
//! again by itself.

use std::collections::BTreeSet;

use super::ledger::Ledger;
use super::state::{Entry, State, key_of};
use super::{Draft, When, Why, schedule};
use crate::note::NoteMeta;
use crate::{Instant, Kasten, Result};

/// A time that passed this long ago was missed and is caught up.
const LATE: u64 = 2 * 60 * 1000;
/// A note that was written so shortly ago may still be being written.
const QUIET: u64 = 20 * 1000;
/// How long a write that was set out on is looked for.
const GIVEN_UP: u64 = 10 * 60 * 1000;
/// The most notes one run takes; the rest wait for the next.
const MOST_NOTES: usize = 50;

/// One run that is due, already claimed in the ledger.
#[derive(Debug, Clone, PartialEq)]
pub struct Due {
    pub path: String,
    pub draft: Draft,
    pub why: Why,
    /// The notes that started it, by path.
    pub subjects: Vec<String>,
}

/// Claims all that is due now. What it returns no other call returns again,
/// in this program or another.
pub fn claim(kasten: &Kasten, ledger: &Ledger, now: Instant) -> Result<Vec<Due>> {
    // Most looks find nothing on, and take no lock and read no note.
    if !ledger.look().any_on() {
        return Ok(Vec::new());
    }
    ledger.change(|state| {
        let mut on = Vec::new();
        for (path, entry) in state.automations.iter().filter(|(_, entry)| entry.on) {
            // Gone, unreadable or changed since it was turned on: not run.
            if let Ok(file) = kasten.automation(path)
                && entry.is_for(&file.hash)
                && let Ok(draft) = file.draft
            {
                on.push((path.clone(), draft));
            }
        }
        let by_notes =
            |(_, draft): &(String, Draft)| matches!(draft.when, When::Capture | When::Tag { .. });
        let notes = if on.iter().any(by_notes) {
            look_up_writes(kasten, state, now);
            pass_own_writes(kasten, state, &on);
            kasten.list()?
        } else {
            state.wrote.clear();
            state.writing.clear();
            Vec::new()
        };
        let mut due = Vec::new();
        for (path, draft) in on {
            let Some(entry) = state.automations.get_mut(&path) else {
                continue;
            };
            let claimed = match &draft.when {
                When::Button => None,
                When::Time { .. } => time(entry, &draft, now).map(|why| (why, Vec::new())),
                When::Capture | When::Tag { .. } => {
                    let subjects = new_notes(kasten, entry, &draft, &notes, now);
                    let why = if draft.when == When::Capture {
                        Why::Capture
                    } else {
                        Why::Tag
                    };
                    (!subjects.is_empty()).then_some((why, subjects))
                }
            };
            if let Some((why, subjects)) = claimed {
                due.push(Due {
                    path,
                    draft,
                    why,
                    subjects,
                });
            }
        }
        Ok(due)
    })
}

/// The newest time that has come since it was turned on and has not started
/// it yet. All the ones missed before that are passed over with it.
fn time(entry: &mut Entry, draft: &Draft, now: Instant) -> Option<Why> {
    let (slot, day) = schedule::last_slot(&draft.when, now)?;
    let fresh = slot.millis > entry.on_since
        && entry.last_slot.is_none_or(|last| slot.millis > last)
        && entry.last_day.as_ref().is_none_or(|last| day > *last);
    if !fresh {
        return None;
    }
    entry.last_slot = Some(slot.millis);
    entry.last_day = Some(day);
    if !count(entry, draft, now) {
        return None;
    }
    Some(if now.millis - slot.millis > LATE {
        Why::CaughtUp
    } else {
        Why::Time
    })
}

/// Counts one more run of the day, or says that it has had them all.
fn count(entry: &mut Entry, draft: &Draft, now: Instant) -> bool {
    if entry.runs_on(&now.day()) >= draft.limits.runs_a_day {
        return false;
    }
    entry.runs += 1;
    true
}

/// The notes that start it now, oldest first. What is over a limit stays
/// unseen, so it has its turn later.
fn new_notes(
    kasten: &Kasten,
    entry: &mut Entry,
    draft: &Draft,
    notes: &[NoteMeta],
    now: Instant,
) -> Vec<String> {
    forget_untagged(kasten, entry, &draft.when, notes);
    let mut new: Vec<&NoteMeta> = notes
        .iter()
        .filter(|note| starts(&draft.when, note) && !entry.has_seen(note))
        .collect();
    // A file from before that is only now in the Inbox is no new capture.
    if draft.when == When::Capture {
        new.retain(|note| {
            let old = made_before(note, entry.on_since);
            if old {
                entry.seen.insert(key_of(note));
            }
            !old
        });
    }
    // Written in the future counts as quiet: the clock was set back.
    new.retain(|note| now.millis.abs_diff(note.modified) >= QUIET);
    new.sort_by(|a, b| (a.modified, &a.path).cmp(&(b.modified, &b.path)));
    new.truncate(MOST_NOTES);
    if new.is_empty() || !count(entry, draft, now) {
        return Vec::new();
    }
    entry.seen.extend(new.iter().map(|note| key_of(note)));
    new.into_iter().map(|note| note.path.clone()).collect()
}

/// Whether a note says it was made before `moment`. A stamp has whole seconds,
/// and one of a day alone is no older than that day.
fn made_before(note: &NoteMeta, moment: u64) -> bool {
    let Some(created) = note.created.as_deref().map(str::trim) else {
        return false;
    };
    if crate::dates::is_real_day(created) {
        return created < Instant { millis: moment }.day().as_str();
    }
    crate::policy::parse_time(created).is_some_and(|made| made + 999 < moment)
}

/// Whether a note is one that starts it.
fn starts(when: &When, note: &NoteMeta) -> bool {
    if note.kind == "template" {
        return false;
    }
    match when {
        When::Capture => note.path.starts_with("inbox/"),
        When::Tag { tag } => {
            let tag = tag.to_lowercase();
            note.tags.iter().any(|t| t.to_lowercase() == tag)
        }
        When::Time { .. } | When::Button => false,
    }
}

/// A note that lost the tag and is there starts it again when it is given the
/// tag anew. One that is gone does not count: it may come back from the trash.
fn forget_untagged(kasten: &Kasten, entry: &mut Entry, when: &When, notes: &[NoteMeta]) {
    if !matches!(when, When::Tag { .. }) {
        return;
    }
    for note in notes {
        if !starts(when, note)
            && entry.has_seen(note)
            // By the file itself, not only by what the index says of it.
            && kasten.vault().read(&note.path).is_ok_and(|now| !starts(when, &now.meta))
        {
            entry.seen.remove(&key_of(note));
            entry.seen.remove(&note.path);
        }
    }
}

/// Adds what was written without being noted, by what the history says. A
/// write takes a moment at most, so one the history does not know after ten
/// minutes was never made.
fn look_up_writes(kasten: &Kasten, state: &mut State, now: Instant) {
    let State { wrote, writing, .. } = state;
    writing.retain(|one| match kasten.written_by(&one.session) {
        Ok(Some(paths)) => {
            wrote.extend(paths);
            false
        }
        Ok(None) => now.millis.abs_diff(one.at) < GIVEN_UP,
        // A history that cannot be read now may be the next time.
        Err(_) => true,
    });
}

/// Marks what automations wrote as seen by all that it would start. What is
/// not there yet stays noted.
fn pass_own_writes(kasten: &Kasten, state: &mut State, on: &[(String, Draft)]) {
    let State {
        automations, wrote, ..
    } = state;
    wrote.retain(|path| {
        // Read from the file: the index may not have it yet.
        let Ok(note) = kasten.vault().read(path) else {
            return true;
        };
        for (path, draft) in on {
            if starts(&draft.when, &note.meta)
                && let Some(entry) = automations.get_mut(path)
            {
                entry.seen.insert(key_of(&note.meta));
            }
        }
        false
    });
}

/// What would start it and is there already when it is turned on.
pub(super) fn there_now(kasten: &Kasten, when: &When) -> Result<BTreeSet<String>> {
    if !matches!(when, When::Capture | When::Tag { .. }) {
        return Ok(BTreeSet::new());
    }
    let notes = kasten.list()?;
    Ok(notes
        .iter()
        .filter(|note| starts(when, note))
        .map(key_of)
        .collect())
}
