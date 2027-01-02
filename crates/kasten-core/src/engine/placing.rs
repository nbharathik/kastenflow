//! The ops that place a note somewhere else: moving it to a project or the
//! library, putting it inside a page and turning a card into a page. Each
//! takes the note's sub-pages along and says where every file went, so an
//! app can follow them all (tabs, favourites, open editors).

use serde::Serialize;

use super::ops::title_of;
use super::{Change, Kasten};
use crate::atomic::write_atomic;
use crate::companions;
use crate::error::Result;
use crate::history::Actor;
use crate::note::{NoteFile, NoteMeta};
use crate::ops;
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

/// A note after an op that can move files: every (from, to) move the op
/// made, its sub-pages' included, and the other notes whose links it
/// rewrote so they keep going where they went.
#[derive(Debug, Clone, Serialize)]
pub struct Placed {
    #[serde(flatten)]
    pub note: NoteFile,
    pub moves: Vec<(String, String)>,
    pub relinked: Vec<String>,
    /// The notes whose links to the moved notes needed rewriting and could
    /// not be (a note held open, a read-only file): they still point at the
    /// old place. The move stands, and the app tells the person.
    #[serde(rename = "notRelinked")]
    pub not_relinked: Vec<String>,
    /// The commit that holds all of it, for `undo_commit`: only that gives
    /// back the folder a note came from and every byte that was changed.
    /// None without history, or when nothing changed.
    pub commit: Option<String>,
}

/// The paths a placing op touched: every move's two ends and the rest.
pub(super) fn touched(
    moves: &[(String, String)],
    rest: impl IntoIterator<Item = String>,
) -> Vec<String> {
    moves
        .iter()
        .flat_map(|(from, to)| [from.clone(), to.clone()])
        .chain(rest)
        .collect()
}

/// What a placing op did after its notes moved, for the paths it reports.
pub(super) struct Settled {
    /// The comments and highlights files taken along, both ends of each.
    pub(super) files: Vec<String>,
    /// The boards whose cards now point at the new paths.
    pub(super) boards: Vec<String>,
    /// The other notes whose links were rewritten.
    pub(super) relinked: Vec<String>,
    /// The notes whose links could not be rewritten.
    pub(super) skipped: Vec<String>,
}

/// The bytes the files at `paths` hold now, so a failed op can give them back.
fn saved(vault: &Vault, paths: &[&str]) -> Vec<(String, Vec<u8>)> {
    paths
        .iter()
        .filter_map(|p| Some((p.to_string(), std::fs::read(vault.path_of(p).ok()?).ok()?)))
        .collect()
}

/// Puts the notes in `moves` back where they were, and every file in `saved`
/// back to the bytes it held before the op changed it (a parent key, a kind).
fn move_back(vault: &Vault, moves: &[(String, String)], saved: &[(String, Vec<u8>)]) {
    crate::moving::undo_moves(vault, moves);
    for (path, bytes) in saved {
        if let Ok(file) = vault.path_of(path)
            && std::fs::read(&file).ok().as_deref() != Some(bytes.as_slice())
        {
            let _ = write_atomic(&file, bytes);
        }
    }
}

/// `result`, and if it is an error the files in `saved` get the bytes they
/// held before the op edited them (a kind, a parent's new id). For a step
/// that fails after an earlier one of the same op wrote a file; the moves
/// themselves are put back by the step.
fn or_restore<T>(vault: &Vault, saved: &[(String, Vec<u8>)], result: Result<T>) -> Result<T> {
    if result.is_err() {
        move_back(vault, &[], saved);
    }
    result
}

impl Kasten {
    /// After the notes in `moves` moved: takes their comments and highlights
    /// files along, points the boards that show them at the new paths, and
    /// keeps the links in other notes going where they went. All or nothing:
    /// if a step fails (a board held open, a file that cannot be replaced)
    /// every earlier one is put back and the notes go back where they were,
    /// so the op reports an error only when nothing changed, and the caller
    /// records history only for what happened.
    ///
    /// Gives back what it did too, for the op's own last steps: if one of
    /// them fails, `unsettle` puts all of it back.
    fn settle(
        &self,
        vault: &Vault,
        notes: &[NoteMeta],
        moves: &[(String, String)],
        saved: &[(String, Vec<u8>)],
    ) -> Result<(Settled, Rollback)> {
        let mut done = Rollback::default();
        match self.settle_with(vault, notes, moves, &mut done) {
            Ok(settled) => Ok((settled, done)),
            Err(err) => {
                done.put_back();
                move_back(vault, moves, saved);
                Err(err)
            }
        }
    }

    /// The steps of `settle`, each noted in `done`: on an error the caller
    /// puts them back, with its own.
    pub(super) fn settle_with(
        &self,
        vault: &Vault,
        notes: &[NoteMeta],
        moves: &[(String, String)],
        done: &mut Rollback,
    ) -> Result<Settled> {
        let carried = companions::carry(vault, moves, done)?;
        let files = carried.into_iter().flat_map(|(a, b)| [a, b]).collect();
        let boards = crate::board::relink_boards_with(vault, moves, done)?;
        // A note that cannot be rewritten keeps its old links (it is
        // reported, not a reason to undo the move); the ones that were
        // written are in `done` like every other step.
        let kept = self.keep_after_with(vault, notes, moves, done)?;
        Ok(Settled {
            files,
            boards,
            relinked: kept.written,
            skipped: kept.skipped,
        })
    }
}

/// `result` of the steps after `settle` (reading the note again, naming the
/// change): if it is an error, everything `settle` did goes back and the
/// notes go where they were, so a failure at the very end leaves nothing
/// half done.
fn unsettle<T>(
    vault: &Vault,
    done: Rollback,
    moves: &[(String, String)],
    saved: &[(String, Vec<u8>)],
    result: Result<T>,
) -> Result<T> {
    if result.is_err() {
        done.put_back();
        move_back(vault, moves, saved);
    }
    result
}

impl Kasten {
    /// Runs one placing op as one commit, which its answer names.
    pub(super) fn place(
        &self,
        actor: &Actor,
        op: &str,
        now: u64,
        run: impl FnOnce(&Vault) -> Result<Change<Placed>>,
    ) -> Result<Placed> {
        let (mut placed, commit) = self.apply_committing(actor, op, false, now, &[], run)?;
        placed.commit = commit;
        Ok(placed)
    }

    /// Moves a note, with its sub-pages, into `project` or the library.
    pub fn move_note(&self, actor: &Actor, path: &str, project: Option<&str>) -> Result<NoteFile> {
        self.move_placed(actor, path, project).map(|p| p.note)
    }

    /// `move_note`, saying where every file went.
    pub fn move_placed(&self, actor: &Actor, path: &str, project: Option<&str>) -> Result<Placed> {
        self.place(actor, "move_note", Instant::now().millis, |vault| {
            let notes = self.index().notes()?;
            let was = saved(vault, &[path]);
            let (note, moves) = crate::moving::move_note_among(vault, path, project, &notes)?;
            let (settled, done) = self.settle(vault, &notes, &moves, &was)?;
            let Settled {
                files,
                boards,
                relinked,
                skipped,
            } = settled;
            let finished = (|| -> Result<Change<Placed>> {
                let note = vault.read(&note.meta.path)?;
                Ok(Change {
                    message: format!(
                        "move: {} to {}",
                        note.meta.title,
                        project.unwrap_or("library")
                    ),
                    paths: touched(
                        &moves,
                        boards.into_iter().chain(relinked.clone()).chain(files),
                    ),
                    value: Placed {
                        note,
                        moves: moves.clone(),
                        relinked,
                        not_relinked: skipped,
                        commit: None,
                    },
                })
            })();
            unsettle(vault, done, &moves, &was, finished)
        })
    }

    /// Moves the note at `path`, with its sub-pages, back into the inbox;
    /// links keep going where they went. One commit.
    pub fn move_to_inbox(&self, actor: &Actor, path: &str) -> Result<Placed> {
        self.place(actor, "move_note", Instant::now().millis, |vault| {
            let notes = self.index().notes()?;
            let was = saved(vault, &[path]);
            let (note, moves) = crate::moving::move_to_inbox_among(vault, path, &notes)?;
            let (settled, done) = self.settle(vault, &notes, &moves, &was)?;
            let Settled {
                files,
                boards,
                relinked,
                skipped,
            } = settled;
            let finished = (|| -> Result<Change<Placed>> {
                let note = vault.read(&note.meta.path)?;
                Ok(Change {
                    message: format!("move: {} to inbox", note.meta.title),
                    paths: touched(
                        &moves,
                        boards.into_iter().chain(relinked.clone()).chain(files),
                    ),
                    value: Placed {
                        note,
                        moves: moves.clone(),
                        relinked,
                        not_relinked: skipped,
                        commit: None,
                    },
                })
            })();
            unsettle(vault, done, &moves, &was, finished)
        })
    }

    /// Puts the page at `path` inside the page at `parent`, or with None
    /// makes it a page of its own; links keep going where they went.
    pub fn nest(
        &self,
        actor: &Actor,
        path: &str,
        parent: Option<&str>,
        now: Instant,
    ) -> Result<NoteFile> {
        self.nest_placed(actor, path, parent, now).map(|p| p.note)
    }

    /// `nest`, saying where every file went.
    pub fn nest_placed(
        &self,
        actor: &Actor,
        path: &str,
        parent: Option<&str>,
        now: Instant,
    ) -> Result<Placed> {
        self.place(actor, "nest_note", now.millis, |vault| {
            let notes = self.index().notes()?;
            let was = saved(
                vault,
                &[Some(path), parent]
                    .into_iter()
                    .flatten()
                    .collect::<Vec<_>>(),
            );
            let nested = crate::moving::nest_note_among(vault, path, parent, &notes, now);
            let crate::moving::Nested {
                note,
                moves,
                gave_id,
            } = or_restore(vault, &was, nested)?;
            let (settled, done) = self.settle(vault, &notes, &moves, &was)?;
            let Settled {
                files,
                boards,
                relinked,
                skipped,
            } = settled;
            let finished = (|| -> Result<Change<Placed>> {
                let note = vault.read(&note.meta.path)?;
                let message = match parent {
                    Some(parent) => {
                        format!("nest: {} in {}", note.meta.title, title_of(vault, parent))
                    }
                    None => format!("unnest: {}", note.meta.title),
                };
                let rest = [path.to_owned(), note.meta.path.clone()]
                    .into_iter()
                    .chain(boards)
                    .chain(relinked.clone())
                    .chain(gave_id)
                    .chain(files);
                Ok(Change {
                    message,
                    paths: touched(&moves, rest),
                    value: Placed {
                        note,
                        moves: moves.clone(),
                        relinked,
                        not_relinked: skipped,
                        commit: None,
                    },
                })
            })();
            unsettle(vault, done, &moves, &was, finished)
        })
    }

    /// Turns a card into a page or back, and files it where its new kind
    /// lives: its project's pages or cards, or the library for the inbox.
    /// Boards follow it; one commit.
    pub fn convert_note(
        &self,
        actor: &Actor,
        path: &str,
        kind: &str,
        now: Instant,
    ) -> Result<NoteFile> {
        self.convert_placed(actor, path, kind, now).map(|p| p.note)
    }

    /// `convert_note`, saying where every file went.
    pub fn convert_placed(
        &self,
        actor: &Actor,
        path: &str,
        kind: &str,
        now: Instant,
    ) -> Result<Placed> {
        // Nothing to do for a note that already is that kind (no lock, no commit).
        let first = self.vault.read(path)?;
        if first.meta.kind == kind {
            return Ok(Placed {
                note: first,
                moves: Vec::new(),
                relinked: Vec::new(),
                not_relinked: Vec::new(),
                commit: None,
            });
        }
        self.place(actor, "convert_note", now.millis, |vault| {
            // Read again under the lock, with the notes the op works from, so
            // both are the ones it then changes (a change made since the
            // first look is seen, not overwritten).
            let current = vault.read(path)?;
            if current.meta.kind == kind {
                return Ok(Change {
                    message: String::new(),
                    paths: Vec::new(),
                    value: Placed {
                        note: current,
                        moves: Vec::new(),
                        relinked: Vec::new(),
                        not_relinked: Vec::new(),
                        commit: None,
                    },
                });
            }
            let notes = self.index().notes()?;
            let was = saved(vault, &[path]);
            let note = ops::set_kind(vault, path, kind, now)?;
            let project = note.meta.project.clone();
            // If the note cannot be filed, its kind goes back as it was.
            let filed = crate::moving::file_note_among(vault, path, project.as_deref(), &notes);
            let (note, moves) = or_restore(vault, &was, filed)?;
            let (settled, done) = self.settle(vault, &notes, &moves, &was)?;
            let Settled {
                files,
                boards,
                relinked,
                skipped,
            } = settled;
            let finished = (|| -> Result<Change<Placed>> {
                let note = vault.read(&note.meta.path)?;
                let rest = std::iter::once(path.to_owned())
                    .chain(boards)
                    .chain(relinked.clone())
                    .chain(files);
                Ok(Change {
                    message: format!("convert: {} to a {kind}", note.meta.title),
                    paths: touched(&moves, rest),
                    value: Placed {
                        note,
                        moves: moves.clone(),
                        relinked,
                        not_relinked: skipped,
                        commit: None,
                    },
                })
            })();
            unsettle(vault, done, &moves, &was, finished)
        })
    }
}
