//! What the engine answers without writing: notes, search, links, tasks
//! and history, from the index and git.

use super::Kasten;
use crate::error::Result;
use crate::history::CommitInfo;
use crate::index::{NoteFilter, TaskFilter, TaskRow};
use crate::note::{NoteFile, NoteMeta};
use crate::search::{Backlink, DayMention, Hit};

impl Kasten {
    /// Notes about what the note at `path` is about, the most alike first.
    pub fn related(&self, path: &str, limit: usize) -> Result<Vec<crate::index::Related>> {
        self.with_index(|index| index.related(path, limit))
    }

    /// Every note, from the index. AI actions are not among them: they are
    /// not notes to open or link, and `ai_actions` lists them.
    pub fn list(&self) -> Result<Vec<NoteMeta>> {
        let mut notes = self.with_index(|index| index.notes())?;
        notes.retain(|note| note.kind != crate::note::AI_ACTION);
        Ok(notes)
    }

    /// The notes `filter` asks for, found in the index: `list` narrowed
    /// without every note being read. Templates are not among them.
    pub fn notes_like(&self, filter: &NoteFilter) -> Result<Vec<NoteMeta>> {
        self.with_index(|index| index.notes_like(filter))
    }

    /// The notes at `paths` that exist, in the order asked: what the app
    /// refreshes when the watcher reports a few files.
    pub fn notes_at(&self, paths: &[String]) -> Result<Vec<NoteMeta>> {
        let index = self.index();
        let mut out = Vec::with_capacity(paths.len());
        for path in paths {
            if let Some(meta) = index.note(path)?
                && meta.kind != crate::note::AI_ACTION
            {
                out.push(meta);
            }
        }
        Ok(out)
    }

    /// A note's text, remembered so a later save can merge.
    pub fn read(&self, path: &str) -> Result<NoteFile> {
        let note = self.vault.read(path)?;
        self.remember(&note.hash, &note.text);
        Ok(note)
    }

    pub fn search(&self, query: &str, limit: usize) -> Result<Vec<Hit>> {
        let mut hits = self.with_index(|index| index.search(query, limit))?;
        // With the LaTeX plugin on, the words of documents' .tex files are found too,
        // after the notes. A document that cannot be read only goes unfound.
        if hits.len() < limit && self.config().plugin_enabled("latex") {
            let more = self
                .latex_hits(query, limit - hits.len())
                .unwrap_or_default();
            hits.extend(more);
        }
        // The words a smart page's index.html shows lead to the page, after the rest.
        if hits.len() < limit {
            let seen: std::collections::HashSet<String> =
                hits.iter().map(|hit| hit.path.clone()).collect();
            let more = self
                .smart_hits(query, limit - hits.len(), &seen)
                .unwrap_or_default();
            hits.extend(more);
        }
        Ok(hits)
    }

    /// Notes whose links go to the note at `path`.
    pub fn backlinks(&self, path: &str) -> Result<Vec<Backlink>> {
        self.with_index(|index| index.backlinks(path))
    }

    /// Notes naming `title` without linking it.
    pub fn mentions(&self, title: &str, path: &str) -> Result<Vec<Backlink>> {
        self.with_index(|index| index.mentions(title, path))
    }

    /// Notes that link each day from `from` to `to`, outside to-dos: the
    /// calendar's mentions.
    pub fn day_mentions(&self, from: &str, to: &str) -> Result<Vec<DayMention>> {
        self.with_index(|index| index.day_mentions(from, to))
    }

    pub fn tasks(&self) -> Result<Vec<TaskRow>> {
        self.with_index(|index| index.tasks())
    }

    /// The to-dos `filter` asks for, each with the id of its note.
    pub fn tasks_like(&self, filter: &TaskFilter) -> Result<Vec<(Option<String>, TaskRow)>> {
        self.with_index(|index| index.tasks_like(filter))
    }

    /// The path of the note titled `title`, if any.
    pub fn path_of_title(&self, title: &str) -> Result<Option<String>> {
        Ok(self.index().by_title(title)?.into_iter().next())
    }

    pub fn path_of_id(&self, id: &str) -> Result<Option<String>> {
        self.index().by_id(id)
    }

    /// Whether more than one note carries `id` (files copied by hand): what is
    /// kept by id, like a person's leave for a page, would belong to all of them.
    pub fn id_is_shared(&self, id: &str) -> Result<bool> {
        Ok(self.index().count_by_id(id)? > 1)
    }

    /// Commits, newest first; with a path, those that changed that note.
    pub fn log(&self, path: Option<&str>, limit: usize) -> Result<Vec<CommitInfo>> {
        match self.history.get() {
            Some(history) => {
                if path.is_some_and(crate::veil::scope::hidden) {
                    return Ok(Vec::new());
                }
                let mut commits = history.log(path, limit)?;
                self.sift_commits(&mut commits);
                Ok(commits)
            }
            None => Ok(Vec::new()),
        }
    }

    /// The commit that made `path`: who made the page, whatever was done to
    /// it since. A rename or a move is followed back to the making, and so is
    /// a copy a person made of a note (a duplicate of a page an agent made was
    /// still made by the agent). None when there is no history, or the path
    /// was never there.
    pub fn first_commit(&self, path: &str) -> Result<Option<CommitInfo>> {
        if crate::veil::scope::hidden(path) {
            return Ok(None);
        }
        let Some(history) = self.history.get() else {
            return Ok(None);
        };
        let mut found = history.first_change(path)?;
        // A copy of a copy of a copy: a few steps are followed, no more.
        for _ in 0..8 {
            let Some(first) = found.as_ref().filter(|first| !first.agent) else {
                break;
            };
            let Some(source) = first.copy_of().filter(|source| source != path) else {
                break;
            };
            match history.first_change(&source)? {
                Some(origin) => found = Some(origin),
                None => break,
            }
        }
        Ok(found)
    }

    /// A file's text at a commit; a deck's from where it was then, when it was moved since.
    pub fn file_at(&self, rev: &str, path: &str) -> Result<Option<String>> {
        match self.history.get() {
            Some(_) if crate::veil::scope::hidden(path) => Ok(None),
            Some(history) if path.ends_with(".deck") => {
                history.file_at(rev, &history.path_at(rev, path)?)
            }
            Some(history) => history.file_at(rev, path),
            None => Ok(None),
        }
    }

    /// Paths that differ from the last commit.
    pub fn dirty(&self) -> Result<Vec<String>> {
        match self.history.get() {
            Some(history) => history.dirty(),
            None => Ok(Vec::new()),
        }
    }

    /// Human edits waiting for their commit.
    pub fn pending_edits(&self) -> Vec<String> {
        self.state().edits.keys().cloned().collect()
    }

    /// Rebuilds the index from the files.
    pub fn reindex(&self) -> Result<usize> {
        self.with_index(|index| index.rebuild(&self.vault))
    }
}
