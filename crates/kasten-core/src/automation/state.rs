//! What `state.json` holds: for each automation whether it is on and what
//! has started it.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::Result;
use crate::note::NoteMeta;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub(super) struct State {
    /// By the path of the automation's file.
    pub automations: BTreeMap<String, Entry>,
    /// What automations wrote and no look at the notes has passed over yet.
    #[serde(default)]
    pub wrote: Vec<String>,
    /// Writes that were about to be made. One that is still here when the
    /// notes are looked at is looked up in the history: the app may have been
    /// cut short between the write and the note of it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub writing: Vec<Writing>,
}

/// A write an automation set out to make.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Writing {
    /// The run's session, which its commit names.
    pub session: String,
    /// When, in milliseconds since the Unix epoch.
    pub at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Entry {
    pub on: bool,
    /// The file it was turned on for. Another one does not run.
    pub hash: String,
    /// The same file after a tag in it got another name through KastenFlow:
    /// what the person looked at, following their own change.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub followed: Vec<String>,
    pub on_since: u64,
    /// The newest time that started it, and the day it stood for: on a
    /// journey west the same time of the same day comes round twice.
    pub last_slot: Option<u64>,
    pub last_day: Option<String>,
    /// The notes that no longer start it, by id, or by path without one.
    #[serde(default)]
    pub seen: BTreeSet<String>,
    /// How often it started by itself on `day`.
    pub day: String,
    pub runs: u32,
}

impl State {
    pub fn any_on(&self) -> bool {
        self.automations.values().any(|entry| entry.on)
    }
}

impl Entry {
    /// Whether it was turned on for the file with this hash.
    pub fn is_for(&self, hash: &str) -> bool {
        self.hash == hash || self.followed.iter().any(|h| h == hash)
    }

    pub fn has_seen(&self, note: &NoteMeta) -> bool {
        note.id.as_ref().is_some_and(|id| self.seen.contains(id)) || self.seen.contains(&note.path)
    }

    /// The runs it has had on `day`. A clock set back to an earlier day gives
    /// no fresh count.
    pub fn runs_on(&mut self, day: &str) -> u32 {
        if day > self.day.as_str() {
            day.clone_into(&mut self.day);
            self.runs = 0;
        }
        self.runs
    }
}

/// How a note is kept in `seen`.
pub(super) fn key_of(note: &NoteMeta) -> String {
    note.id.clone().unwrap_or_else(|| note.path.clone())
}

/// The state as its file holds it.
pub(super) fn fingerprint(state: &State) -> Result<Vec<u8>> {
    Ok(serde_json::to_vec_pretty(state).map_err(std::io::Error::from)?)
}
