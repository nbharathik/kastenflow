//! Automations as files of the vault: listed, saved and trashed by the
//! person. Agents may do none of it (agent_refusals.rs): what runs by itself
//! is only ever what a person wrote down.

use super::{Change, Kasten, base_hash};
use crate::atomic::{create_atomic, write_atomic};
use crate::automation::file::{self, AutomationFile};
use crate::automation::{Draft, FOLDER, Step, When};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::note::{AUTOMATION, NoteFile};
use crate::time::Instant;

/// The most automations listed: a folder of thousands of files is no set of
/// automations.
const MOST: usize = 200;

fn of_note(note: &NoteFile) -> AutomationFile {
    AutomationFile {
        path: note.meta.path.clone(),
        id: note.meta.id.clone(),
        hash: note.hash.clone(),
        title: note.meta.title.clone(),
        draft: file::read(&note.text),
    }
}

/// An automation's file in which KastenFlow wrote a tag's new name, by the
/// hashes of the file before and after.
#[derive(Debug, Clone, PartialEq)]
pub struct Followed {
    pub path: String,
    pub before: String,
    pub after: String,
    /// What starts it now.
    pub when: When,
}

/// The file `text` with the tag `from` called `to`; none when it does not
/// name the tag, or could not run with the new name.
fn with_tag(text: &str, from: &str, to: &str) -> Option<(String, When)> {
    let mut draft = file::read(text).ok()?;
    let mut named = false;
    let mut follow = |tag: &mut String| {
        if tag.to_lowercase() == from.to_lowercase() {
            to.clone_into(tag);
            named = true;
        }
    };
    if let When::Tag { tag } = &mut draft.when {
        follow(tag);
    }
    for step in &mut draft.steps {
        if let Step::AddTag { tag } | Step::RemoveTag { tag } = step {
            follow(tag);
        }
    }
    let after = named.then(|| file::change(text, &draft).ok()).flatten()?;
    Some((after, draft.when))
}

fn person_only(actor: &Actor) -> Result<()> {
    if actor.is_agent() {
        return Err(Error::Invalid(
            "Only a person makes, changes or removes automations".to_owned(),
        ));
    }
    Ok(())
}

impl Kasten {
    /// The automations that name the tag `from`, as they are once it is
    /// called `to`: each with its title and text.
    pub(super) fn automations_with_tag(
        &self,
        from: &str,
        to: &str,
    ) -> Result<Vec<(Followed, String, String)>> {
        Ok(self
            .automations()?
            .into_iter()
            .filter_map(|file| {
                let (text, when) = with_tag(&self.vault.read(&file.path).ok()?.text, from, to)?;
                let followed = Followed {
                    path: file.path,
                    before: file.hash,
                    after: crate::note::content_hash(&text),
                    when,
                };
                Some((followed, file.title, text))
            })
            .collect())
    }

    /// Notes that these files followed a tag, for the ledger that keeps which
    /// are on.
    pub(super) fn note_followed(&self, followed: &[Followed]) {
        let mut kept = self.followed.lock().unwrap_or_else(|p| p.into_inner());
        kept.extend_from_slice(followed);
        let over = kept.len().saturating_sub(MOST);
        kept.drain(..over);
    }

    pub(crate) fn take_followed(&self) -> Vec<Followed> {
        std::mem::take(&mut self.followed.lock().unwrap_or_else(|p| p.into_inner()))
    }

    /// The vault's automations by path, read from the folder itself. One that
    /// cannot run is among them, with the reason; other notes there are not.
    pub fn automations(&self) -> Result<Vec<AutomationFile>> {
        let files = self.vault.files_in(FOLDER, ".md")?;
        Ok(files
            .iter()
            .filter(|file| file.size <= crate::vault::MOST_NOTE_BYTES)
            .filter_map(|file| self.automation(&file.path).ok())
            .take(MOST)
            .collect())
    }

    /// The automation at `path`, as its file is now.
    pub fn automation(&self, path: &str) -> Result<AutomationFile> {
        let note = self.vault.read(path)?;
        if note.meta.kind != AUTOMATION {
            return Err(Error::Invalid(format!("{path} is not an automation")));
        }
        Ok(of_note(&note))
    }

    /// Saves a draft: over the file at `path`, only its changed lines and only
    /// while it still has `hash`, or as a new file. One commit, which Undo
    /// takes back.
    pub fn save_automation(
        &self,
        actor: &Actor,
        path: Option<&str>,
        hash: Option<&str>,
        draft: &Draft,
        now: Instant,
    ) -> Result<AutomationFile> {
        person_only(actor)?;
        file::check(draft).map_err(Error::Invalid)?;
        self.apply(actor, "automation", false, now.millis, |vault| {
            let path = match path {
                Some(path) => {
                    let old = vault.read(path)?;
                    if old.meta.kind != AUTOMATION {
                        return Err(Error::Invalid(format!("{path} is not an automation")));
                    }
                    base_hash::require(vault, path, hash)?;
                    let text = file::change(&old.text, draft)?;
                    if text != old.text {
                        write_atomic(&vault.path_of(path)?, text.as_bytes())?;
                    }
                    path.to_owned()
                }
                None => {
                    let name = crate::slug::slugify(&draft.title);
                    let path = crate::ops::free_path(vault, FOLDER, &name);
                    let id = crate::ulid_at(now.millis);
                    let text = file::write(draft, &id, &now.stamp());
                    // Read back before it is written: what is saved runs.
                    file::read(&text).map_err(Error::Invalid)?;
                    create_atomic(&vault.path_of(&path)?, text.as_bytes())?;
                    path
                }
            };
            let saved = of_note(&vault.read(&path)?);
            Ok(Change {
                message: format!("automation: {}", saved.title),
                paths: vec![path],
                value: saved,
            })
        })
    }

    /// Moves an automation to the trash, from where it can come back.
    pub fn trash_automation(&self, actor: &Actor, path: &str, now: Instant) -> Result<()> {
        person_only(actor)?;
        self.automation(path)?;
        self.trash(actor, path, now).map(|_| ())
    }
}
