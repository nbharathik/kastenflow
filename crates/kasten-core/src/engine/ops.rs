//! The write ops, each wrapped with its commit message and touched paths.

use super::{Change, Kasten};
use crate::companions;
use crate::error::{Error, Result};
use crate::frontmatter::split;
use crate::history::Actor;
use crate::journal_path::journal_path_in;
use crate::merge::merge3;
use crate::note::NoteFile;
use crate::ops::{self, Saved};
use crate::rollback::Rollback;
use crate::time::Instant;

impl Saved {
    /// The note as it is on disk after the save.
    pub fn note(&self) -> &NoteFile {
        match self {
            Saved::Written { note }
            | Saved::Unchanged { note }
            | Saved::Conflict { note, .. }
            | Saved::Merged { note } => note,
        }
    }
}

/// The title of the project a note is in, for a commit message.
fn project_name(vault: &crate::vault::Vault, meta: &crate::note::NoteMeta) -> String {
    let Some(folder) = meta.project.as_deref() else {
        return String::new();
    };
    vault
        .read(&format!("projects/{folder}/_project.md"))
        .map_or_else(|_| folder.to_owned(), |page| page.meta.title)
}

pub(super) fn title_of(vault: &crate::vault::Vault, path: &str) -> String {
    if path.ends_with(".deck") {
        return crate::deck::title_at(vault, path);
    }
    if path.ends_with(crate::diagrams::EXT) {
        return crate::diagrams::title_of(path);
    }
    vault
        .read(path)
        .map(|n| n.meta.title)
        .unwrap_or_else(|_| path.to_owned())
}

impl Kasten {
    /// Adds Markdown to a note, at the end or at the end of the section
    /// under `heading`, reading the note inside the write lock so parallel
    /// writers never lose each other's text (the MCP tool `append`).
    pub fn append(
        &self,
        actor: &Actor,
        path: &str,
        markdown: &str,
        heading: Option<&str>,
        now: Instant,
    ) -> Result<NoteFile> {
        self.append_with(actor, path, now, |body| {
            crate::sections::append_under(body, markdown, heading)
        })
    }

    /// `append`, with where the text goes decided from the body as it is
    /// inside the write lock.
    pub(super) fn append_with(
        &self,
        actor: &Actor,
        path: &str,
        now: Instant,
        add: impl Fn(&str) -> Result<String>,
    ) -> Result<NoteFile> {
        self.append_committing(actor, path, now, add)
            .map(|(note, _)| note)
    }

    /// `append_with`, also giving the commit it made, to undo it with.
    pub(crate) fn append_committing(
        &self,
        actor: &Actor,
        path: &str,
        now: Instant,
        add: impl Fn(&str) -> Result<String>,
    ) -> Result<(NoteFile, Option<String>)> {
        let run = |vault: &crate::vault::Vault| {
            let current = vault.read(path)?;
            let body = add(split(&current.text).body)?;
            let note = ops::save_body(vault, path, &body, &current.hash, now)?
                .note()
                .clone();
            Ok(Change {
                message: format!("append: {}", note.meta.title),
                paths: vec![path.to_owned()],
                value: note,
            })
        };
        let (note, commit) = self.apply_committing(actor, "append", false, now.millis, &[], run)?;
        Ok((self.remembered(note), commit))
    }

    /// Saves a note's body. If the file changed since `base_hash` was read,
    /// edits on other lines are merged; overlapping ones keep the editor's
    /// text in a conflict copy.
    pub fn save_body(
        &self,
        actor: &Actor,
        path: &str,
        body: &str,
        base_hash: &str,
        now: Instant,
    ) -> Result<Saved> {
        let base = self
            .base(base_hash)
            .or_else(|| self.base_in_history(path, base_hash));
        let saved = self.apply(actor, "edit", true, now.millis, |vault| {
            let current = vault.read(path)?;
            let merged = match (&base, current.hash != base_hash) {
                (Some(base), true) => merge3(split(base).body, body, split(&current.text).body),
                _ => None,
            };
            let saved = match merged {
                // A merge that leaves the file as it is (only its frontmatter
                // moved on) merged nothing: it is `Unchanged`.
                Some(text) => match ops::save_body(vault, path, &text, &current.hash, now)? {
                    Saved::Unchanged { note } => Saved::Unchanged { note },
                    saved => Saved::Merged {
                        note: saved.note().clone(),
                    },
                },
                None => ops::save_body(vault, path, body, base_hash, now)?,
            };
            let mut paths = vec![path.to_owned()];
            if let Saved::Conflict { copy, .. } = &saved {
                paths.push(copy.clone());
            }
            Ok(Change {
                message: format!("edit: {}", saved.note().meta.title),
                paths,
                value: saved,
            })
        })?;
        self.remember(&saved.note().hash, &saved.note().text);
        Ok(saved)
    }

    /// Sets a page header key: its title, icon, cover, layout or lock.
    pub fn set_meta(
        &self,
        actor: &Actor,
        path: &str,
        key: &str,
        value: Option<&str>,
        now: Instant,
    ) -> Result<NoteFile> {
        self.set_meta_checked(actor, path, key, value, None, now)
    }

    /// `set_meta` against the hash of the page as the person last read it: if
    /// the file changed on disk since, nothing is written. `None` skips the
    /// check, as `set_meta` does.
    pub fn set_meta_checked(
        &self,
        actor: &Actor,
        path: &str,
        key: &str,
        value: Option<&str>,
        base_hash: Option<&str>,
        now: Instant,
    ) -> Result<NoteFile> {
        // The lock keeps agents out, so only a person moves it.
        if key == "locked" && actor.is_agent() {
            return Err(Error::Invalid(
                "A page is locked and unlocked by a person only".into(),
            ));
        }
        let note = self.apply(actor, "edit", true, now.millis, |vault| {
            super::base_hash::require(vault, path, base_hash)?;
            let note = ops::set_meta(vault, path, key, value, now)?;
            Ok(Change {
                message: format!("edit: {}", note.meta.title),
                paths: vec![path.to_owned()],
                value: note,
            })
        })?;
        Ok(self.remembered(note))
    }

    pub fn duplicate(&self, actor: &Actor, path: &str, now: Instant) -> Result<NoteFile> {
        // The commit says what it copied, so a copy of a smart page an agent made is
        // still the agent's (see `first_commit`).
        let copied = [(crate::history::COPY_OF, path.to_owned())];
        self.apply_with(actor, "duplicate", false, now.millis, &copied, |vault| {
            let title = title_of(vault, path);
            let note = crate::moving::duplicate_note(vault, path, now)?;
            // A second copy shares the first's title: links to it stay put.
            let mut paths = vec![note.meta.path.clone()];
            // The copy has the page's comments and highlights too.
            let mut done = Rollback::default();
            // If a sidecar cannot be copied the copy of the page goes too: a
            // page is never left without its folder.
            done.made(&vault.path_of(&note.meta.path)?);
            match companions::copy_for(vault, path, &note.meta.path, &mut done) {
                Ok(copied) => paths.extend(copied),
                Err(err) => {
                    done.put_back();
                    return Err(err);
                }
            }
            // The links the copy's title may change go back with the copy.
            match self.keep_for_new_with(vault, &note.meta, &mut done) {
                Ok(kept) => paths.extend(kept),
                Err(err) => {
                    done.put_back();
                    return Err(err);
                }
            }
            Ok(Change {
                message: format!("duplicate: {title}"),
                paths,
                value: note,
            })
        })
    }

    /// The journal day (the vault's, or a project's), created from the
    /// template on first open.
    pub fn journal(
        &self,
        actor: &Actor,
        project: Option<&str>,
        date: &str,
        now: Instant,
    ) -> Result<NoteFile> {
        let path = journal_path_in(&self.vault, project, date)?;
        if self.vault.exists(&path) {
            return self.read(&path);
        }
        let chosen = self.config().journal_template;
        self.apply(actor, "journal", false, now.millis, |vault| {
            let note =
                crate::templated::journal_day_from(vault, project, date, chosen.as_deref(), now)?;
            let message = match project {
                Some(_) => format!("journal: {date} in {}", project_name(vault, &note.meta)),
                None => format!("journal: {date}"),
            };
            Ok(Change {
                message,
                paths: vec![note.meta.path.clone()],
                value: note,
            })
        })
    }

    /// Saves the page at `path` as the template `name`, for the person
    /// only: agents propose templates for review instead.
    pub fn save_as_template(
        &self,
        actor: &Actor,
        path: &str,
        name: &str,
        now: Instant,
    ) -> Result<NoteFile> {
        if actor.is_agent() {
            return Err(Error::Invalid(
                "Agents propose templates for review; saving a page as one is for the person"
                    .to_owned(),
            ));
        }
        self.apply(actor, "save_template", false, now.millis, |vault| {
            let (target, text) = crate::templated::template_from(vault, path, name)?;
            match crate::atomic::create_atomic(&vault.path_of(&target)?, text.as_bytes()) {
                Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
                    return Err(Error::Invalid(format!(
                        "A template called “{}” is already in this vault",
                        name.trim()
                    )));
                }
                other => other?,
            }
            let title = vault.read(path)?.meta.title;
            Ok(Change {
                message: format!("template: save {} from {title}", name.trim()),
                paths: vec![target.clone()],
                value: vault.read(&target)?,
            })
        })
    }

    /// Fills an empty page from a template.
    pub fn apply_template(
        &self,
        actor: &Actor,
        path: &str,
        template: &str,
        date: &str,
        now: Instant,
    ) -> Result<NoteFile> {
        let note = self.apply(actor, "template", false, now.millis, |vault| {
            let note = crate::templated::apply_template(vault, path, template, date, now)?;
            Ok(Change {
                message: format!("template: {} from {template}", note.meta.title),
                paths: vec![path.to_owned()],
                value: note,
            })
        })?;
        Ok(self.remembered(note))
    }
}
