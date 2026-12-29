//! Agents and the trash. A page goes as its session's mode and limits say. A
//! whole project is more than one decision about one page: it takes boards,
//! decks and files no agent has to have looked at, so it always waits for the
//! person, whatever the mode and whoever is trusted, and what it takes is
//! counted where the person reads it.

use super::Kasten;
use super::parity_words::quoted;
use crate::agent::AgentOp;
use crate::companions;
use crate::error::Result;
use crate::studio::folder_of_page;
use crate::trash::ProjectContents;

/// Whether agents work with the file at `path` of a project: the notes,
/// boards, decks and diagrams the app shows, not what only goes along with
/// them, another tool's files or hidden ones.
fn shown(path: &str) -> bool {
    [".md", ".canvas", ".deck", crate::diagrams::EXT]
        .iter()
        .any(|ending| crate::note_name::ends_in(path, ending))
        && !companions::is_companion(path)
        && Kasten::writable_form(path).is_ok()
        && !path.split('/').any(|part| part == "node_modules")
}

/// `with 5 pages and 1 whiteboard in it`, or that there is nothing else.
fn all_of_it(contents: &ProjectContents) -> String {
    match contents.words() {
        words if words.is_empty() => "with nothing else in it".to_owned(),
        words => format!("with everything in it: {words}"),
    }
}

impl Kasten {
    /// Refuses when anything in the project folder `folder` is locked: a page,
    /// or a LaTeX document.
    pub(super) fn project_writable(&self, folder: &str) -> Result<()> {
        for path in companions::members(&self.vault, folder) {
            if shown(&path) {
                self.writable(&path)?;
            } else if crate::latex::is_source_path(&path)
                && let Some(name) = self.latex_locked_above(&path)
            {
                return Err(super::latex_source::locked_for_agents(&name));
            }
        }
        Ok(())
    }

    /// Every note, board, deck and diagram that goes to the trash with the
    /// one at `path`.
    pub(super) fn trash_touches(&self, path: &str) -> Result<Vec<String>> {
        let going = self.going_with(path)?;
        let mut out = going.files;
        if let Some(folder) = &going.project {
            out.extend(
                companions::members(&self.vault, folder)
                    .into_iter()
                    .filter(|path| shown(path)),
            );
        }
        Ok(out)
    }

    /// Why `op` waits for the person in every mode: it takes a whole project.
    /// None for any other op.
    pub(super) fn project_trash_reason(&self, op: &AgentOp) -> Result<Option<String>> {
        let AgentOp::Trash { path, .. } = op else {
            return Ok(None);
        };
        if folder_of_page(path).is_none() {
            return Ok(None);
        }
        Ok(Some(format!(
            "This moves a whole project to the trash, {}. That is always the person's choice, in every mode",
            all_of_it(&self.project_contents(path)?)
        )))
    }

    /// What a reviewer reads of a note, called `title`, going to the trash.
    pub(super) fn trash_words(&self, path: &str, title: &str) -> String {
        match self.project_contents(path) {
            Ok(contents) if folder_of_page(path).is_some() => format!(
                "Move the project “{title}” to the trash, {}",
                all_of_it(&contents)
            ),
            _ => format!("Move “{title}” to the trash"),
        }
    }

    /// How many notes, boards, decks and other files putting `trashed` back
    /// brings: a project's all count, as they do when it goes.
    pub(super) fn restored_with(&self, trashed: &str) -> Result<usize> {
        let row = self
            .list_trash()?
            .into_iter()
            .find(|t| t.trashed == trashed);
        Ok(1 + row.map_or(0, |t| t.project.map_or(t.inside, |all| all.total())))
    }

    /// What a reviewer reads of something coming back from the trash.
    pub(super) fn restore_words(&self, trashed: &str) -> String {
        let row = self
            .list_trash()
            .ok()
            .and_then(|all| all.into_iter().find(|t| t.trashed == trashed));
        let title = quoted(row.as_ref().map_or(trashed, |t| &t.title));
        match row.and_then(|t| t.project) {
            Some(contents) => format!(
                "Put the project {title} back from the trash, {}",
                all_of_it(&contents)
            ),
            None => format!("Put {title} back from the trash"),
        }
    }
}
