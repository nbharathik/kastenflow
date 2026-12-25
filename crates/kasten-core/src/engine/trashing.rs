//! The trash as the engine's ops: a note goes with the pages below it, a
//! project with everything in its folder, each as one change that Undo takes
//! back whole.

use super::ops::title_of;
use super::{Change, Kasten};
use crate::companions;
use crate::config::CONFIG_PATH;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::note::NoteFile;
use crate::rollback::Rollback;
use crate::studio::folder_of_page;
use crate::time::Instant;
use crate::trash::{self, ProjectContents, Together, original_of};
use crate::vault::Vault;

/// A file's path before and after an op moved it.
type Move = (String, String);

/// What goes to the trash with a note, a board, a deck or a diagram.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Going {
    /// The thing itself and the pages below it, parents first. For a project
    /// only the pages that are filed outside its folder.
    pub files: Vec<String>,
    /// The folder of the project whose page it is (`projects/<name>`).
    pub project: Option<String>,
}

/// " and 2 sub-pages", for a commit message; nothing for none.
fn along(sub_pages: usize) -> String {
    match sub_pages {
        0 => String::new(),
        1 => " and 1 sub-page".to_owned(),
        n => format!(" and {n} sub-pages"),
    }
}

/// " with 5 pages and 1 board", for a commit message; nothing for none.
fn holding(contents: &ProjectContents) -> String {
    match contents.words() {
        words if words.is_empty() => words,
        words => format!(" with {words}"),
    }
}

/// The result of an op's steps, which are put back when they failed.
fn or_put_back<T>(result: Result<T>, done: Rollback) -> Result<T> {
    if result.is_err() {
        done.put_back();
    }
    result
}

/// Every path of `moves`, where each file was and where it is.
fn both_ends(moves: &[Move]) -> Vec<String> {
    moves
        .iter()
        .flat_map(|(from, to)| [from.clone(), to.clone()])
        .collect()
}

/// Where a file or a folder (its path ends in `/`) is after `moves`.
fn after(moves: &[Move], path: &str) -> Option<String> {
    if !path.ends_with('/') {
        return moves
            .iter()
            .find(|(from, _)| from == path)
            .map(|(_, to)| to.clone());
    }
    moves
        .iter()
        .find_map(|(from, to)| to.strip_suffix(from.strip_prefix(path)?).map(str::to_owned))
}

/// The files to move for the notes, boards, decks and diagrams at `going`,
/// with the comments and highlights files that belong to them (which the
/// trash does not list apart), and the folders that go with them whole: a
/// smart page's code, a deck's saved scripts.
pub(super) fn with_companions(vault: &Vault, going: &[String]) -> (Vec<String>, Vec<String>) {
    let mut files = going.to_vec();
    let mut folders = Vec::new();
    for page in going {
        files.extend(companions::existing(vault, page));
        folders.extend(companions::existing_dir(vault, page));
        if page.ends_with(".deck") {
            folders.extend(crate::deck::existing_scripts_dir(vault, page));
        }
    }
    (files, folders)
}

impl Kasten {
    /// Moves a note to `.trash/`, with every sub-page below it, as one
    /// change; returns where the note went. A project's page takes the whole
    /// project: its folder with everything in it, of whatever kind.
    pub fn trash(&self, actor: &Actor, path: &str, now: Instant) -> Result<String> {
        if folder_of_page(path).is_some() {
            return self.trash_project(actor, path, now);
        }
        if crate::animation::is_path(path) {
            return self.trash_animation(actor, path, now);
        }
        self.apply(actor, "trash_note", false, now.millis, |vault| {
            let title = title_of(vault, path);
            let going = self.going_with(path)?.files;
            let (files, folders) = with_companions(vault, &going);
            // Every file in a folder is in the change too, at both ends.
            let mut paths = files.clone();
            for dir in &folders {
                paths.extend(companions::members(vault, dir));
            }
            let mut done = Rollback::default();
            let went = trash::trash_with_folders(vault, &files, &folders, now, &mut done);
            let stamp = or_put_back(went, done)?;
            let there: Vec<String> = paths.iter().map(|p| format!("{stamp}/{p}")).collect();
            paths.extend(there);
            // A diagram's picture goes with it, and is not a sub-page.
            let sub_pages = if path.ends_with(crate::diagrams::EXT) {
                0
            } else {
                going.len() - 1
            };
            Ok(Change {
                message: format!("trash: {title}{}", along(sub_pages)),
                paths,
                value: format!("{stamp}/{path}"),
            })
        })
    }

    fn trash_project(&self, actor: &Actor, path: &str, now: Instant) -> Result<String> {
        self.commit_waiting()?;
        let mut unnamed = Vec::new();
        let trashed = self.apply(actor, "trash_note", false, now.millis, |vault| {
            let title = title_of(vault, path);
            let going = self.going_with(path)?;
            let Some(folder) = going.project else {
                return Err(Error::NotFound(path.to_owned()));
            };
            // The pages filed elsewhere go as they do on their own, and all of
            // their files are named; the project's folder holds files of every
            // kind, and only those History has are.
            let (files, mut folders) = with_companions(vault, &going.files);
            let mut named = files.clone();
            for dir in &folders {
                named.extend(companions::members(vault, dir));
            }
            let inside = companions::members(vault, &folder);
            let all: Vec<String> = inside.iter().chain(&named).cloned().collect();
            let contents = ProjectContents::of(&folder, &all);
            let (held, others) = self.in_history(inside)?;
            named.extend(held);
            // It goes first: when another program has a file of it open and it
            // cannot move, nothing else has moved yet.
            folders.insert(0, folder.clone());
            let left_out = self.left_out_of(&folder)?;

            let mut done = Rollback::default();
            let went = trash::trash_with_folders(vault, &files, &folders, now, &mut done).and_then(
                |stamp| {
                    let there: Vec<String> =
                        left_out.iter().map(|p| format!("{stamp}/{p}")).collect();
                    self.keep_out(&there).map(|()| stamp)
                },
            );
            let stamp = or_put_back(went, done)?;
            let both = |paths: Vec<String>| -> Vec<String> {
                let there: Vec<String> = paths.iter().map(|p| format!("{stamp}/{p}")).collect();
                paths.into_iter().chain(there).collect()
            };
            unnamed = both(others);
            Ok(Change {
                message: format!("trash: {title}{}", holding(&contents)),
                paths: both(named),
                value: format!("{stamp}/{path}"),
            })
        })?;
        self.moved_unnamed(&unnamed);
        Ok(trashed)
    }

    /// What goes to the trash with the thing at `path`: a diagram's picture,
    /// the pages below a page, and with a project's page all of its folder.
    pub(crate) fn going_with(&self, path: &str) -> Result<Going> {
        let alone = |files| Going {
            files,
            project: None,
        };
        if path.ends_with(crate::diagrams::EXT) {
            return Ok(alone(crate::diagrams::files_of(&self.vault, path)));
        }
        if !crate::note_name::is_note(path) {
            return Ok(alone(vec![path.to_owned()]));
        }
        let mut notes = self.index().notes()?;
        if !notes.iter().any(|n| n.path == path) {
            // On a disk that ignores case another spelling is the same file,
            // but not the path that says whose page it is.
            let lower = path.to_lowercase();
            let known = notes.iter().find(|n| n.path.to_lowercase() == lower);
            match (self.vault.read(path), known) {
                (Ok(_), Some(known)) => {
                    return Err(Error::Invalid(format!(
                        "{path} is written {} in this vault",
                        known.path
                    )));
                }
                (Ok(note), None) => notes.push(note.meta),
                (Err(_), _) => return Ok(alone(vec![path.to_owned()])),
            }
        }
        let project = folder_of_page(path).map(|name| format!("projects/{name}"));
        let inside = project.as_ref().map(|folder| format!("{folder}/"));
        let together = Together::new(notes.iter().map(|n| (n.path.as_str(), Some(n))).collect());
        let top = notes.iter().position(|n| n.path == path).unwrap_or(0);
        let files = together
            .with(top)
            .into_iter()
            .map(|i| notes[i].path.clone())
            .filter(|p| !inside.as_deref().is_some_and(|dir| p.starts_with(dir)))
            .collect();
        Ok(Going { files, project })
    }

    /// What goes to the trash with the project whose page is at `path`,
    /// counted, to say to a person before it goes.
    pub fn project_contents(&self, path: &str) -> Result<ProjectContents> {
        let going = self.going_with(path)?;
        let folder = going
            .project
            .filter(|_| self.vault.exists(path))
            .ok_or_else(|| Error::Invalid(format!("There is no project with the page {path}")))?;
        let mut all = companions::members(&self.vault, &folder);
        all.extend(going.files);
        Ok(ProjectContents::of(&folder, &all))
    }

    /// Puts a trashed note back, with the sub-pages that went with it; a
    /// project's page brings the whole project.
    pub fn restore_trashed(&self, actor: &Actor, trashed: &str) -> Result<NoteFile> {
        if folder_of_page(original_of(trashed)).is_some() {
            return self.restore_project(actor, trashed);
        }
        let now = Instant::now().millis;
        self.apply(actor, "restore_note", false, now, |vault| {
            let (note, moves) = trash::restore_note_with_sub_pages(vault, trashed)?;
            // The pages that came back, not their comments and highlights files.
            let pages = moves
                .iter()
                .filter(|(_, to)| crate::note_name::is_note(to))
                .count();
            Ok(Change {
                message: format!("restore: {}{}", note.meta.title, along(pages - 1)),
                paths: both_ends(&moves),
                value: note,
            })
        })
    }

    fn restore_project(&self, actor: &Actor, trashed: &str) -> Result<NoteFile> {
        self.commit_waiting()?;
        let now = Instant::now().millis;
        let (mut unnamed, mut config) = (Vec::new(), None);
        let note = self.apply(actor, "restore_note", false, now, |vault| {
            let folder = trashed
                .strip_suffix("/_project.md")
                .ok_or_else(|| Error::InvalidPath(trashed.to_owned()))?;
            let left_out = self.left_out_of(folder)?;
            let mut done = Rollback::default();
            let restored = trash::bring_back(vault, trashed, &mut done).and_then(|back| {
                let there: Vec<String> = left_out
                    .iter()
                    .filter_map(|path| after(&back.moves, path))
                    .collect();
                self.keep_out(&there)?;
                if let Some((old, new)) = &back.renamed {
                    config = self.agent_mode_goes_along(old, new, &mut done)?;
                }
                let (named, others) = self.moves_in_history(back.moves)?;
                Ok((vault.read(&back.note)?, named, others, back.rewritten))
            });
            let (note, named, others, rewritten) = or_put_back(restored, done)?;
            trash::tidy(vault, trashed);

            let back: Vec<String> = named.iter().chain(&others).map(|m| m.1.clone()).collect();
            let contents = ProjectContents::of(crate::ops::folder_of(&note.meta.path), &back);
            unnamed = both_ends(&others);
            let mut paths = both_ends(&named);
            paths.extend(rewritten);
            if config.is_some() {
                paths.push(CONFIG_PATH.to_owned());
            }
            Ok(Change {
                message: format!("restore: {}{}", note.meta.title, holding(&contents)),
                paths,
                value: note,
            })
        })?;
        if let Some(config) = config {
            self.config_now(config);
        }
        self.moved_unnamed(&unnamed);
        Ok(note)
    }

    pub fn list_trash(&self) -> Result<Vec<trash::Trashed>> {
        let mut found = self.as_person(|| trash::list_trash(&self.vault))?;
        // For an AI, without what was hidden from it when it went.
        if crate::veil::scope::veil().is_some() {
            found.retain(|each| {
                !crate::veil::scope::hidden(&each.trashed)
                    && !self
                        .as_person(|| self.read_trashed(&each.trashed))
                        .is_ok_and(|text| super::hidden::trashed_hidden(&text))
            });
        }
        Ok(found)
    }

    /// The text of something in the trash, to look at before restoring it.
    pub fn read_trashed(&self, trashed: &str) -> Result<String> {
        let text = trash::read_trashed(&self.vault, trashed)?;
        if crate::veil::scope::veil().is_some()
            && (crate::veil::scope::hidden(trashed) || super::hidden::trashed_hidden(&text))
        {
            return Err(crate::error::Error::NotFound(trashed.to_owned()));
        }
        Ok(text)
    }
}
