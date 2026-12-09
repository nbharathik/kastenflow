//! Studios in the engine: finding them, reading their files, and the writes of a person (make a
//! Studio, write a file). Agents go through `AgentOp::StudioCreate` and `StudioWrite`
//! (`studio_agent.rs`): the public writes here refuse them. Every write is one commit that Undo
//! takes back, and nothing here deletes a file.

use serde::Serialize;
use serde_json::Value;

use super::execute::day_of;
use super::ops::title_of;
use super::structure::project_title;
use super::{Change, Kasten};
use crate::atomic::write_atomic;
use crate::error::{Error, Result};
use crate::frontmatter::{join, set_key_raw, split, still_readable};
use crate::history::Actor;
use crate::note::NoteFile;
use crate::ops::{self, Kind, NewNote, eol_of};
use crate::rollback::Rollback;
use crate::smart::SmartBytes;
use crate::studio::{
    self, KIND_KEY, KIND_STUDIO, STARTERS, StudioListing, StudioManifest, StudioWritten,
};
use crate::time::Instant;
use crate::vault::Vault;

/// A Studio of the vault.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioInfo {
    /// The project's folder name under `projects/`.
    pub folder: String,
    /// The project page, `projects/<folder>/_project.md`.
    pub path: String,
    pub title: String,
}

/// A Studio just made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NewStudio {
    pub path: String,
    pub folder: String,
    pub title: String,
    pub files: Vec<StudioWritten>,
}

/// What a person's write is not for an agent.
fn person_only(actor: &Actor) -> Result<()> {
    if actor.is_agent() {
        return Err(Error::Invalid(
            "Agents make Studios and write their files with the studio tool; this is for a person"
                .to_owned(),
        ));
    }
    Ok(())
}

/// The starters' names, for a sentence.
pub(super) fn starter_names() -> String {
    STARTERS
        .iter()
        .map(|(id, _, _)| *id)
        .collect::<Vec<_>>()
        .join(", ")
}

impl Kasten {
    /// The Studios of the vault, by title.
    pub fn studios(&self) -> Result<Vec<StudioInfo>> {
        let mut out = Vec::new();
        for note in self.list()? {
            if note.kind != "project" {
                continue;
            }
            let Some(folder) = studio::folder_of_page(&note.path) else {
                continue;
            };
            if self
                .vault
                .read(&note.path)
                .is_ok_and(|page| studio::is_studio_text(&page.text))
            {
                out.push(StudioInfo {
                    folder: folder.to_owned(),
                    path: note.path.clone(),
                    title: note.title.clone(),
                });
            }
        }
        out.sort_by_key(|info| info.title.to_lowercase());
        Ok(out)
    }

    /// Whether the project in `folder` is a Studio: its header says `kind: studio`.
    pub fn is_studio(&self, folder: &str) -> bool {
        studio::is_folder_name(folder)
            && self
                .vault
                .read(&studio::page_of_folder(folder))
                .is_ok_and(|page| studio::is_studio_text(&page.text))
    }

    /// The project page of the Studio in `folder`; why not when it is not one.
    pub fn require_studio(&self, folder: &str) -> Result<NoteFile> {
        if !studio::is_folder_name(folder) {
            return Err(Error::Invalid(format!(
                "“{folder}” is not a project folder"
            )));
        }
        let page = self.vault.read(&studio::page_of_folder(folder))?;
        if !studio::is_studio_text(&page.text) {
            return Err(Error::Invalid(format!(
                "“{}” is not a Studio. A project's kind is chosen when it is made",
                page.meta.title
            )));
        }
        Ok(page)
    }

    /// What the Studio's folders hold, with its manifest and what is wrong.
    pub fn studio_listing(&self, folder: &str) -> Result<StudioListing> {
        self.require_studio(folder)?;
        studio::list(&self.vault, folder)
    }

    /// One file of the Studio (`app/index.html`): its bytes and the hash to write it against.
    pub fn studio_file(&self, folder: &str, rel: &str) -> Result<SmartBytes> {
        self.require_studio(folder)?;
        studio::read_bytes(&self.vault, folder, rel)
    }

    /// The Studio's manifest; none when it has no `app/manifest.json`.
    pub fn studio_manifest(&self, folder: &str) -> Result<Option<StudioManifest>> {
        self.require_studio(folder)?;
        studio::read_manifest(&self.vault, folder)
    }

    /// The files a person's "Allow to run" is for, by path: everything served from `app/` and
    /// `apps/`.
    pub fn studio_code(&self, folder: &str) -> Result<Vec<(String, Vec<u8>)>> {
        self.require_studio(folder)?;
        studio::code(&self.vault, folder)
    }

    /// The value kept under `key` in the Studio's own data; none when there is none.
    pub fn studio_data_get(&self, folder: &str, key: &str) -> Result<Option<Value>> {
        let rel = studio::data_rel(key)?;
        self.require_studio(folder)?;
        match studio::read_bytes(&self.vault, folder, &rel) {
            Ok(file) => serde_json::from_slice(&file.bytes)
                .map(Some)
                .map_err(|err| Error::Invalid(format!("{rel} does not hold JSON: {err}"))),
            Err(Error::NotFound(_)) => Ok(None),
            Err(other) => Err(other),
        }
    }

    /// A project's kind is chosen when it is made and never changes: this always says no, for a
    /// person and for an agent, so every caller can show the reason.
    pub fn set_project_kind(&self, _actor: &Actor, page: &str, _kind: &str) -> Result<()> {
        let studio = self
            .vault
            .read(page)
            .is_ok_and(|note| studio::is_studio_text(&note.text));
        Err(Error::Invalid(format!(
            "A project's kind is chosen when it is made and never changes. {page} stays {}",
            if studio {
                "a Studio"
            } else {
                "an ordinary project"
            }
        )))
    }

    /// Makes a Studio called `title` from a starter (`blank` when none is named), as a person
    /// does in the new-Studio dialog.
    pub fn create_studio(
        &self,
        actor: &Actor,
        title: &str,
        starter: Option<&str>,
        now: Instant,
    ) -> Result<NewStudio> {
        person_only(actor)?;
        self.studio_create_as(actor, title, starter, now)
    }

    /// `create_studio` for whoever the rules have let through.
    pub(super) fn studio_create_as(
        &self,
        actor: &Actor,
        title: &str,
        starter: Option<&str>,
        now: Instant,
    ) -> Result<NewStudio> {
        let title = project_title(title)?;
        let id = starter
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("blank");
        if !STARTERS.iter().any(|(known, _, _)| *known == id) {
            return Err(Error::Invalid(format!(
                "There is no starter called “{id}”. The starters are: {}",
                starter_names()
            )));
        }
        self.apply(actor, "create_studio", false, now.millis, |vault| {
            // Anything that goes wrong on the way puts every file back.
            let mut done = Rollback::default();
            self.make_studio(vault, &title, id, now, &mut done)
                .inspect_err(|_| std::mem::take(&mut done).put_back())
        })
    }

    /// The steps of `studio_create_as`, each noted in `done`.
    fn make_studio(
        &self,
        vault: &Vault,
        title: &str,
        starter: &str,
        now: Instant,
        done: &mut Rollback,
    ) -> Result<Change<NewStudio>> {
        let new = NewNote {
            kind: Kind::Project,
            title: title.to_owned(),
            date: day_of(now),
            project: None,
            parent: None,
            template: None,
            icon: None,
        };
        let page = ops::create_note(vault, &new, now)?;
        let path = page.meta.path.clone();
        let Some(folder) = studio::folder_of_page(&path).map(str::to_owned) else {
            done.made(&vault.path_of(&path)?);
            return Err(Error::Invalid(format!("{path} is not a project page")));
        };
        // The project's folder was made with its page: it goes when it is
        // empty again (a folder holding anything else stays), after the page.
        done.made_folder(&vault.root().join("projects").join(&folder));
        done.made(&vault.path_of(&path)?);
        // The kind goes in the header once, as the project is made; nothing changes it afterwards.
        let parts = split(&page.text);
        let eol = eol_of(&page.text);
        let prefix = set_key_raw(parts.prefix, KIND_KEY, Some(KIND_STUDIO), eol);
        still_readable(parts.prefix, &prefix)?;
        write_atomic(
            &vault.path_of(&path)?,
            join(&prefix, parts.body, eol).as_bytes(),
        )?;
        let files = studio::starter_files(starter, &folder, title)
            .ok_or_else(|| Error::Invalid(format!("There is no starter called “{starter}”")))?;
        let pairs: Vec<(&str, &[u8])> = files
            .iter()
            .map(|(rel, text)| (rel.as_str(), text.as_bytes()))
            .collect();
        studio::check_new(&pairs)?;
        let written = studio::write_new(vault, &folder, &pairs, done)?;
        let note = vault.read(&path)?;
        let mut paths = vec![path.clone()];
        // The links its title may change are put back with the rest if a later step fails.
        paths.extend(self.keep_for_new_with(vault, &note.meta, done)?);
        paths.extend(written.iter().map(|w| w.path.clone()));
        Ok(Change {
            message: format!("create: {}", note.meta.title),
            paths,
            value: NewStudio {
                path,
                folder,
                title: note.meta.title,
                files: written,
            },
        })
    }

    /// Writes a file of the Studio (`app/index.html`, `data/todo.json`), as a person does. `base`
    /// is the hash the file was read with: `Some("")` says it is new, `None` that the writer does
    /// not mind what is there. Agents write with `AgentOp::StudioWrite` instead.
    pub fn studio_write_file(
        &self,
        actor: &Actor,
        folder: &str,
        rel: &str,
        bytes: &[u8],
        base: Option<&str>,
        now: Instant,
    ) -> Result<StudioWritten> {
        person_only(actor)?;
        self.studio_write_as(actor, folder, rel, bytes, base, now)
    }

    /// `studio_write_file` for whoever the rules have let through.
    pub(super) fn studio_write_as(
        &self,
        actor: &Actor,
        folder: &str,
        rel: &str,
        bytes: &[u8],
        base: Option<&str>,
        now: Instant,
    ) -> Result<StudioWritten> {
        self.require_studio(folder)?;
        let page = studio::page_of_folder(folder);
        self.apply(actor, "studio_write", false, now.millis, |vault| {
            let written = studio::write_one(vault, folder, rel, bytes, base)?;
            Ok(Change {
                message: format!("edit: {} ({rel})", title_of(vault, &page)),
                paths: if written.changed {
                    vec![written.path.clone()]
                } else {
                    Vec::new()
                },
                value: written,
            })
        })
    }
}
