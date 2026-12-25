//! The person's own arrangement of the vault (`desk.rs`), through the engine:
//! kept in one file, gathered into history as typing is and never an undo
//! step, since a favourite is taken out where it was put in.

use serde_json::{Map, Value};

use super::{Change, Kasten};
use crate::atomic::{read_if_there, write_atomic};
use crate::desk::{DESK_PATH, join, lists, parse, text};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::time::Instant;
use crate::vault::Vault;

/// The file and what is in it: nothing while there is none.
fn read(vault: &Vault) -> Result<Option<Map<String, Value>>> {
    read_if_there(&vault.tracked_file(DESK_PATH)?)?
        .map(|bytes| parse(&bytes))
        .transpose()
}

/// The file's desk with what the app changed between `was` and `now`. With no
/// file, nobody took out anything: all the app has goes in.
fn with_changes(
    file: Option<&Map<String, Value>>,
    was: &Map<String, Value>,
    now: &Map<String, Value>,
) -> Map<String, Value> {
    match file {
        Some(file) => {
            // Only the lists are the app's to change.
            let mut whole = file.clone();
            whole.extend(lists(&join(&lists(was), &lists(now), &lists(file))));
            whole
        }
        None => lists(&join(&Map::new(), &lists(now), &Map::new())),
    }
}

impl Kasten {
    /// Brings the app's favourites, pins, project order and tab sets together
    /// with the vault's: `was` is what the app had from here last, `now` what
    /// it has. Answers what both have from now on; the file is written only
    /// when that is something new.
    pub fn join_desk(
        &self,
        actor: &Actor,
        was: &Map<String, Value>,
        now: &Map<String, Value>,
        at: Instant,
    ) -> Result<Map<String, Value>> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Favourites, pins and tab sets are the person's own".into(),
            ));
        }
        let same = |file: Option<&Map<String, Value>>, joined: &Map<String, Value>| {
            lists(file.unwrap_or(&Map::new())) == lists(joined)
        };
        let file = read(&self.vault)?;
        let joined = with_changes(file.as_ref(), was, now);
        if same(file.as_ref(), &joined) {
            return Ok(lists(&joined));
        }
        self.apply(actor, "edit", true, at.millis, |vault| {
            // As it is now that nobody else can write.
            let file = read(vault)?;
            let joined = with_changes(file.as_ref(), was, now);
            let mut paths = Vec::new();
            if !same(file.as_ref(), &joined) {
                write_atomic(&vault.tracked_file(DESK_PATH)?, &text(&joined)?)?;
                paths.push(DESK_PATH.to_owned());
            }
            Ok(Change {
                message: "desk".into(),
                paths,
                value: lists(&joined),
            })
        })
    }
}
