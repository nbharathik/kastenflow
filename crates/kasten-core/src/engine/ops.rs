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
use crate::trash;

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

/// " and 2 sub-pages", for a commit message; nothing for none.
fn along(sub_pages: usize) -> String {
    match sub_pages {
        0 => String::new(),
        1 => " and 1 sub-page".to_owned(),
        n => format!(" and {n} sub-pages"),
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
        self.apply(actor, "append", false, now.millis, |vault| {
            let current = vault.read(path)?;
            let body = crate::sections::append_under(split(&current.text).body, markdown, heading)?;
            let note = ops::save_body(vault, path, &body, &current.hash, now)?
                .note()
                .clone();
            Ok(Change {
                message: format!("append: {}", note.meta.title),
                paths: vec![path.to_owned()],
                value: note,
            })
        })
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
        let base = self.base(base_hash);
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
        self.remember(&note.hash, &note.text);
        Ok(note)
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

    /// Moves a note to `.trash/`, with every sub-page below it, as one
    /// change; returns where the note went.
    pub fn trash(&self, actor: &Actor, path: &str, now: Instant) -> Result<String> {
        // A Studio's page is not trashed apart from its folder: its code and
        // data would stay behind with no page to own them. Nothing is
        // deleted; a Studio is archived with its project state instead.
        if crate::studio::folder_of_page(path).is_some()
            && self
                .vault
                .read(path)
                .is_ok_and(|page| crate::studio::is_studio_text(&page.text))
        {
            return Err(Error::Invalid(
                "A Studio's page cannot be put in the trash on its own: its folder holds its code and data. Archive the project instead"
                    .to_owned(),
            ));
        }
        if crate::animation::is_path(path) {
            return self.trash_animation(actor, path, now);
        }
        self.apply(actor, "trash_note", false, now.millis, |vault| {
            let title = title_of(vault, path);
            let going = self.with_sub_pages(path)?;
            // Each page's comments and highlights files go to the trash with
            // it (and come back with it); they are not listed there apart.
            // A smart page's code folder goes as a whole, and every file in
            // it, where it was and where it went, is in the change.
            let mut files = going.clone();
            let mut folders = Vec::new();
            for page in &going {
                files.extend(companions::existing(vault, page));
                folders.extend(companions::existing_dir(vault, page));
                // A deck's saved scripts go with it too, as a whole folder.
                if page.ends_with(".deck") {
                    folders.extend(crate::deck::existing_scripts_dir(vault, page));
                }
            }
            let kept: Vec<String> = folders
                .iter()
                .flat_map(|dir| companions::members(vault, dir))
                .collect();
            let (trashed, trashed_dirs) =
                trash::trash_all_with_folders(vault, &files, &folders, now)?;
            let mut paths = files;
            paths.extend(trashed.iter().cloned());
            paths.extend(kept);
            for dir in &trashed_dirs {
                paths.extend(companions::members(vault, dir));
            }
            // A diagram's picture goes with it, and is not a sub-page.
            let sub_pages = if path.ends_with(crate::diagrams::EXT) {
                0
            } else {
                going.len() - 1
            };
            Ok(Change {
                message: format!("trash: {title}{}", along(sub_pages)),
                paths,
                value: trashed[0].clone(),
            })
        })
    }

    /// The note at `path` and every sub-page below it, parents first.
    pub(crate) fn with_sub_pages(&self, path: &str) -> Result<Vec<String>> {
        // A diagram goes to the trash with its picture.
        if path.ends_with(crate::diagrams::EXT) {
            return Ok(crate::diagrams::files_of(&self.vault, path));
        }
        if !path.ends_with(".md") {
            return Ok(vec![path.to_owned()]);
        }
        let notes = self.index().notes()?;
        Ok(match notes.iter().find(|n| n.path == path) {
            Some(root) => crate::moving::subtree(&notes, root)
                .into_iter()
                .map(|n| n.path)
                .collect(),
            None => vec![path.to_owned()],
        })
    }

    /// Puts a trashed note back, with the sub-pages that went with it.
    pub fn restore_trashed(&self, actor: &Actor, trashed: &str) -> Result<NoteFile> {
        self.apply(
            actor,
            "restore_note",
            false,
            Instant::now().millis,
            |vault| {
                let (note, moves) = trash::restore_note_with_sub_pages(vault, trashed)?;
                let paths = moves
                    .iter()
                    .flat_map(|(from, to)| [from.clone(), to.clone()]);
                // The pages that came back, not their comments and highlights files.
                let pages = moves.iter().filter(|(_, to)| to.ends_with(".md")).count();
                Ok(Change {
                    message: format!("restore: {}{}", note.meta.title, along(pages - 1)),
                    paths: paths.collect(),
                    value: note,
                })
            },
        )
    }

    pub fn list_trash(&self) -> Result<Vec<trash::Trashed>> {
        trash::list_trash(&self.vault)
    }

    /// The text of something in the trash, to look at before restoring it.
    pub fn read_trashed(&self, trashed: &str) -> Result<String> {
        trash::read_trashed(&self.vault, trashed)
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
        self.apply(actor, "template", false, now.millis, |vault| {
            let note = crate::templated::apply_template(vault, path, template, date, now)?;
            Ok(Change {
                message: format!("template: {} from {template}", note.meta.title),
                paths: vec![path.to_owned()],
                value: note,
            })
        })
    }
}
