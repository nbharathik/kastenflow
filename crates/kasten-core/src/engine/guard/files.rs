//! Writing and taking back the files the app keeps for agents, each time as one commit.

use std::fs;
use std::path::Path;

use super::super::Kasten;
use crate::atomic::write_atomic;
use crate::engine::Change;
use crate::error::{Error, Result};
use crate::guard::files::{FILES, PLACES, SETTINGS, foreign, taken_back, weigh};
use crate::guard::{ForeignSettings, GuardFile, GuardFileState};
use crate::history::Actor;
use crate::rollback::Rollback;
use crate::time::Instant;
use crate::vault::Vault;

const OP: &str = "guard_files";
/// The person's `.claude/settings.json` as it was before KastenFlow wrote into
/// it, so that taking its entries out leaves theirs, equal ones too. Only a
/// help: without it, every entry KastenFlow writes counts as its own.
const FIRST: &str = ".kasten/cache/agent-settings.json";

/// A file's text: None when there is none. An error for a link, a folder, or
/// what is not text.
fn text_of(vault: &Vault, path: &str) -> Result<Option<String>> {
    let file = vault.tracked_file(path)?;
    match crate::atomic::read_if_there(&file)? {
        None => Ok(None),
        Some(bytes) => String::from_utf8(bytes)
            .map(Some)
            .map_err(|_| Error::Invalid(format!("{path} is not text"))),
    }
}

fn look(vault: &Vault, path: &str, about: &str) -> GuardFile {
    let (state, before, after) = match text_of(vault, path) {
        Ok(before) => {
            let (state, after) = weigh(path, before.as_deref());
            (state, before, after)
        }
        // A link leads somewhere else, and is the person's to keep.
        Err(_) => (GuardFileState::Unreadable, None, String::new()),
    };
    GuardFile {
        path: path.to_owned(),
        about: about.to_owned(),
        state,
        before,
        after,
    }
}

fn look_at_all(vault: &Vault) -> Vec<GuardFile> {
    FILES
        .iter()
        .map(|(path, about)| look(vault, path, about))
        .collect()
}

/// Runs `run`, and puts everything back when it fails.
fn all_or_nothing(run: impl FnOnce(&mut Rollback) -> Result<()>) -> Result<()> {
    let mut undo = Rollback::default();
    let done = run(&mut undo);
    if done.is_err() {
        undo.put_back();
    }
    done
}

/// Removes a file that held nothing but KastenFlow's part, and the folders that are empty without it.
fn remove(vault: &Vault, file: &Path, before: &str, undo: &mut Rollback) -> Result<()> {
    fs::remove_file(file)?;
    undo.replaced(file, before.as_bytes().to_vec());
    let mut folder = file.parent();
    while let Some(dir) = folder.filter(|dir| *dir != vault.root()) {
        // One that holds something else stays.
        if fs::remove_dir(dir).is_err() {
            break;
        }
        folder = dir.parent();
    }
    Ok(())
}

impl Kasten {
    /// The files as they are and as they would be, for the person to read before the first write.
    pub fn guard_files(&self) -> Result<Vec<GuardFile>> {
        Ok(look_at_all(&self.vault))
    }

    /// What the vault itself starts or sets for an agent's program, for the person to know before one starts.
    pub fn guard_foreign(&self) -> ForeignSettings {
        let found: Vec<(&str, String)> = PLACES
            .iter()
            .filter_map(|path| {
                // Read as the agent's program would, through a link too.
                let bytes = fs::read(self.vault.root().join(path)).ok()?;
                Some((*path, String::from_utf8_lossy(&bytes).into_owned()))
            })
            .collect();
        foreign(&found)
    }

    /// Writes KastenFlow's part into each file that lacks it, as one commit of the person's.
    /// Answers the commit, None when nothing had to change.
    pub fn write_guard_files(&self, now: Instant) -> Result<Option<String>> {
        let lacks = |file: &GuardFile| {
            matches!(
                file.state,
                GuardFileState::Missing | GuardFileState::Outdated
            )
        };
        if !look_at_all(&self.vault).iter().any(lacks) {
            return Ok(None);
        }
        // What the person changed in these files by hand stays a change of its own.
        self.commit_external()?;
        let write = |vault: &Vault| {
            let files: Vec<GuardFile> = look_at_all(vault)
                .into_iter()
                .filter(|f| lacks(f))
                .collect();
            all_or_nothing(|undo| {
                for file in &files {
                    let to = vault.tracked_file(&file.path)?;
                    let before = file.before.as_ref().map(|text| text.clone().into_bytes());
                    undo.write(&to, file.after.as_bytes(), before)?;
                }
                Ok(())
            })?;
            for file in &files {
                if file.path == SETTINGS && file.state == GuardFileState::Missing {
                    remember(vault.root(), file.before.as_deref());
                }
            }
            Ok(Change {
                message: "guard: files for agents".to_owned(),
                paths: files.into_iter().map(|file| file.path).collect(),
                value: (),
            })
        };
        self.apply_committing(&Actor::Human, OP, false, now.millis, &[], write)
            .map(|((), commit)| commit)
    }

    /// Takes KastenFlow's part out again; a file with nothing else in it goes.
    pub fn remove_guard_files(&self, now: Instant) -> Result<Option<String>> {
        if going(&self.vault).is_empty() {
            return Ok(None);
        }
        self.commit_external()?;
        let remove_all = |vault: &Vault| {
            let going = going(vault);
            all_or_nothing(|undo| {
                for (path, before, left) in &going {
                    let file = vault.tracked_file(path)?;
                    match left {
                        Some(text) => {
                            let before = Some(before.clone().into_bytes());
                            undo.write(&file, text.as_bytes(), before)?;
                        }
                        None => remove(vault, &file, before, undo)?,
                    }
                }
                Ok(())
            })?;
            Ok(Change {
                message: "guard: remove the files for agents".to_owned(),
                paths: going
                    .into_iter()
                    .map(|(path, ..)| path.to_owned())
                    .collect(),
                value: (),
            })
        };
        self.apply_committing(&Actor::Human, OP, false, now.millis, &[], remove_all)
            .map(|((), commit)| commit)
    }
}

/// The files that hold something of KastenFlow's: the path, the text now, and the text without it.
fn going(vault: &Vault) -> Vec<(&'static str, String, Option<String>)> {
    let first: Option<String> = fs::read_to_string(vault.root().join(FIRST))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .flatten();
    FILES
        .iter()
        .filter_map(|(path, _)| {
            let before = text_of(vault, path).ok()??;
            let first = first.as_deref().filter(|_| *path == SETTINGS);
            let left = taken_back(path, &before, first)?;
            Some((*path, before, left))
        })
        .collect()
}

fn remember(root: &Path, first: Option<&str>) {
    let text = serde_json::json!(first).to_string();
    // Without it, taking the entries out later is only less exact.
    let _ = write_atomic(&root.join(FIRST), text.as_bytes());
}
