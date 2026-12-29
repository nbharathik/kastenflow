//! What an agent may add to `assets/`, and a deck it imports with the
//! pictures that come with it. An agent's pictures are held to limits
//! (docs/vault-format.md, guardrails): a size for one picture, and how many
//! pictures and bytes of them it may add in ten minutes. A picture
//! over a limit is refused, not held for review, since a proposal would have
//! to carry the picture; nothing is written for it, and an import that meets
//! a limit on the way leaves nothing behind.

use super::agent::WINDOW_MS;
use super::agent_counts::{Did, Whose};
use super::asset_add::{keep, prepare};
use super::deck_agent::{one_line, op_name};
use super::{Change, Kasten};
use crate::agent::{AgentOp, DeckImport, ImportedDeck, Session};
use crate::assets::{AssetSource, NewAsset};
use crate::config_keys::AgentMode;
use crate::deck;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::policy::Decision;
use crate::rollback::Rollback;
use crate::time::Instant;

/// A size in words: `900 bytes`, `2.9 KB`, `12.0 MB`.
fn size(bytes: u64) -> String {
    match bytes {
        0..1024 => format!("{bytes} bytes"),
        1024..1_048_576 => format!("{:.1} KB", bytes as f64 / 1024.0),
        _ => format!("{:.1} MB", bytes as f64 / 1_048_576.0),
    }
}

/// Why nothing was imported, and what helps: a limit on the last minutes
/// passes, the person's choice to look at everything does not.
fn not_imported(reason: &str, mode: AgentMode) -> String {
    let next = if mode == AgentMode::Review {
        "An import cannot wait in Review, so do not try it again: ask the person to import the file in the app, or to choose another mode for agents in Settings"
    } else {
        "Try again in a few minutes"
    };
    format!("{reason}. Nothing was imported. {next}")
}

/// How many pictures, and how many bytes of them, one of the counts holds
/// that a session's pictures go on (agent_counts.rs), and its limits.
struct Held {
    whose: Whose,
    count: u64,
    bytes: u64,
    max_count: u64,
    max_bytes: u64,
}

impl Held {
    /// Which limit one more picture of `len` bytes would be over.
    fn refuses(&self, len: u64) -> Option<String> {
        if self.count + 1 > self.max_count {
            return Some(format!(
                "{} would have added {} pictures in the last 10 minutes (the limit is {})",
                self.whose.who(),
                self.count + 1,
                self.max_count
            ));
        }
        (self.bytes + len > self.max_bytes).then(|| {
            format!(
                "{} would have added {} of pictures in the last 10 minutes (the limit is {})",
                self.whose.who(),
                size(self.bytes + len),
                size(self.max_bytes)
            )
        })
    }
}

/// The room a session has left for pictures, and what one call has taken of it.
pub(super) struct Allowance {
    each: u64,
    held: Vec<Held>,
    /// The sizes of the pictures taken in this call.
    taken: Vec<u64>,
}

impl Allowance {
    /// Takes room for a new picture of `len` bytes, or says which limit it is over.
    pub(super) fn take(&mut self, name: &str, len: u64) -> Result<()> {
        if len > self.each {
            return Err(Error::Invalid(format!(
                "“{name}” is {} and an agent may add at most {} in one picture",
                size(len),
                size(self.each)
            )));
        }
        if let Some(why) = self.held.iter().find_map(|held| held.refuses(len)) {
            return Err(Error::Invalid(why));
        }
        for held in &mut self.held {
            held.count += 1;
            held.bytes += len;
        }
        self.taken.push(len);
        Ok(())
    }
}

impl Kasten {
    /// The room `actor` has for pictures: none is asked of a person, whose
    /// pictures are limited by the size of a file alone, and one a person
    /// accepted was looked at.
    pub(super) fn allowance(&self, actor: &Actor, now: Instant) -> Option<Allowance> {
        let Actor::Agent { client, session } = actor else {
            return None;
        };
        let limits = self.config().guardrails;
        let held = self
            .counts_of(client, session, now)
            .into_iter()
            .map(|(whose, tally)| {
                let (count, bytes) = tally.pictures_added(now.millis, WINDOW_MS);
                Held {
                    whose,
                    count: count as u64,
                    bytes,
                    max_count: whose.limit(limits.max_assets_per_session_10min.into()),
                    max_bytes: whose.limit(limits.max_asset_bytes_per_session_10min),
                }
            })
            .collect();
        Some(Allowance {
            each: limits.max_asset_bytes,
            held,
            taken: Vec::new(),
        })
    }

    /// Counts the pictures a call added.
    pub(super) fn count_pictures(&self, actor: &Actor, room: &Allowance, now: Instant) {
        self.count(actor, &Did::AddedPictures(&room.taken), now.millis);
    }

    /// Makes a deck for an agent from a file it read, with the pictures the
    /// file came with: the pictures and the deck are one commit, so one undo
    /// takes them all out. Everything that can refuse the deck (its title, its
    /// project, its structure, the session's limit on notes) is weighed before
    /// the first picture is written, and a picture over a limit on pictures
    /// stops the import with every picture already written taken out again.
    /// `deck_text` is given where each picture is kept (a picture the vault
    /// holds already is named by its file) and gives the deck's text. It is
    /// asked once with the names the pictures were sent under, to weigh the
    /// deck, and once with the names they are kept under, to write it.
    pub fn agent_import_deck(
        &self,
        session: &Session,
        import: &DeckImport,
        deck_text: impl FnMut(&[String]) -> String,
        now: Instant,
    ) -> Result<ImportedDeck> {
        self.in_agent_turn(|| self.import_deck(session, import, deck_text, now))
    }

    /// `agent_import_deck`, in the agent's turn.
    fn import_deck(
        &self,
        session: &Session,
        import: &DeckImport,
        mut deck_text: impl FnMut(&[String]) -> String,
        now: Instant,
    ) -> Result<ImportedDeck> {
        let actor = session.actor();
        let asked: Vec<String> = import
            .pictures
            .iter()
            .map(|(name, _)| format!("assets/{name}"))
            .collect();
        let op = AgentOp::CreateDeck {
            title: import.title.to_owned(),
            project: import.project.map(str::to_owned),
            tool: import.tool.to_owned(),
            text: deck_text(&asked),
            sent: import.sent,
            marked: None,
        };
        // An import cannot wait as a proposal (it carries pictures), so one that
        // would wait is not made; autonomous mode takes a checkpoint first.
        let how = match self.decide(session, &op, now)? {
            Decision::Refuse(err) => return Err(err),
            Decision::Propose(reason) => {
                let mode = self.mode_among(&self.touched_projects(&op)?, now);
                return Err(Error::Invalid(not_imported(&reason, mode)));
            }
            Decision::Commit(how) => how,
        };
        let _autonomous = self.autonomous_scope(session, how, now)?;
        let meta = NewAsset {
            source: Some(AssetSource::PptxImport),
            deck: Some(import.title.trim().to_owned()),
            ..NewAsset::default()
        };
        let pictures = import
            .pictures
            .iter()
            .map(|(name, bytes)| prepare(&actor, name, bytes, &meta))
            .collect::<Result<Vec<_>>>()?;
        let name = op_name(import.tool, "import_deck");
        self.apply(&actor, &name, false, now.millis, |vault| {
            let mut allowance = self.allowance(&actor, now);
            let mut undo = Rollback::default();
            let mut paths = Vec::new();
            let mut kept_at = Vec::new();
            let made = (|| -> Result<String> {
                for picture in &pictures {
                    let kept = keep(vault, picture, now, &mut |name, len| {
                        allowance
                            .as_mut()
                            .map_or(Ok(()), |room| room.take(name, len))
                    })?;
                    undo.append(kept.undo);
                    paths.extend(kept.paths);
                    kept_at.push(kept.added.path);
                }
                let text = deck_text(&kept_at);
                deck::check_structure(&text)?;
                deck::create_deck(vault, import.title, import.project, &text)
            })();
            match made {
                Ok(path) => {
                    if let Some(room) = &allowance {
                        self.count_pictures(&actor, room, now);
                    }
                    paths.push(path.clone());
                    Ok(Change {
                        message: format!("deck: import {}", one_line(import.title)),
                        paths,
                        value: ImportedDeck {
                            path,
                            pictures: kept_at,
                        },
                    })
                }
                Err(err) => {
                    undo.put_back();
                    Err(err)
                }
            }
        })
    }
}
