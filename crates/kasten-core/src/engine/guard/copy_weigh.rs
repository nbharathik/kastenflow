//! One change of the copy against the vault as it is now: whether it can be
//! taken over, whether the person changed the same lines meanwhile, and what
//! the file would hold.

use std::io::ErrorKind;
use std::path::Path;

use super::super::Kasten;
use super::super::undo::ChangedFile;
use super::copy_changes::Found;
use crate::board::Canvas;
use crate::deck;
use crate::error::Result;
use crate::frontmatter::{split, yaml_ok};
use crate::guard::{FileWhat, is_guard_file};
use crate::merge::merge3;
use crate::note_name::is_note;
use crate::vault::Vault;

/// A larger file is not shown as text.
const SHOWN_BYTES: usize = 1024 * 1024;

/// How a change stands to the vault.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Stand {
    /// Never taken over: settings, files for agents, and what is locked.
    Refused,
    /// The vault has it so already.
    Same,
    /// The bytes the file gets (None: it goes to the trash).
    Clear(Option<Vec<u8>>),
    /// Both sides changed it, or what the agent left cannot be used: the person picks.
    Both,
}

pub(super) struct Weighed {
    pub found: Found,
    pub stand: Stand,
    /// The bytes the agent was given and left.
    pub base: Option<Vec<u8>>,
    pub after: Option<Vec<u8>>,
    /// What the vault has now where the file was.
    pub current: Option<Vec<u8>>,
    /// What the vault has now where a moved file goes, when something is there.
    pub taken: Option<Vec<u8>>,
}

fn utf8(bytes: &[u8]) -> Option<&str> {
    std::str::from_utf8(bytes).ok()
}

/// The text of a file for a person to read, None when it is none or too long.
pub(super) fn shown_text(path: &str, bytes: Option<&[u8]>) -> Option<String> {
    let bytes = bytes.filter(|b| b.len() <= SHOWN_BYTES)?;
    if is_note(path) {
        return crate::note_text::decode(bytes.to_vec()).map(|(text, _)| text);
    }
    utf8(bytes)
        .filter(|text| !text.contains('\0'))
        .map(str::to_owned)
}

/// Why the tools could not open the deck or board `bytes` at `path`.
pub(super) fn unusable(path: &str, bytes: &[u8]) -> Option<String> {
    if path.ends_with(".deck") {
        return match utf8(bytes) {
            Some(text) => deck::structure_problem(text),
            None => Some("it is not text".to_owned()),
        };
    }
    if path.ends_with(".canvas") && !bytes.is_empty() {
        return match utf8(bytes) {
            Some(text) => Canvas::parse(text).err().map(|err| err.to_string()),
            None => Some("it is not text".to_owned()),
        };
    }
    None
}

/// Both sides' edits in one text, or None when they are on the same lines or
/// would not make a file that reads.
fn merged(path: &str, base: &[u8], mine: &[u8], theirs: &[u8]) -> Option<Vec<u8>> {
    let text = merge3(utf8(base)?, utf8(mine)?, utf8(theirs)?)?;
    let reads =
        !is_note(path) || yaml_ok(split(&text).prefix) || !yaml_ok(split(utf8(mine)?).prefix);
    (reads && unusable(path, text.as_bytes()).is_none()).then(|| text.into_bytes())
}

/// The vault's file at `path` now. A folder there is something in the way.
fn read_now(vault: &Vault, path: &str) -> Result<Option<Vec<u8>>> {
    let file = vault.tracked_file(path)?;
    if file.is_dir() {
        return Ok(Some(Vec::new()));
    }
    match std::fs::read(&file) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(err) if matches!(err.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => {
            Ok(None)
        }
        Err(err) => Err(err.into()),
    }
}

/// Whether `path` is the app's or the person's to decide by its form alone:
/// a hidden file or folder (`.kasten`, `.gitignore`), or a file for agents,
/// however it is spelled.
fn off_limits(path: &str) -> bool {
    path.split('/').any(|part| part.starts_with('.'))
        || is_guard_file(path)
        || is_guard_file(&path.to_uppercase().replace(".MD", ".md"))
}

impl Weighed {
    pub(super) fn conflict(&self) -> bool {
        self.stand == Stand::Both
    }

    pub(super) fn refused(&self) -> bool {
        self.stand == Stand::Refused
    }

    /// The page's title where it has one, else the file's name.
    pub(super) fn title(&self) -> String {
        let path = &self.found.path;
        let bytes = self.after.as_ref().or(self.base.as_ref());
        let of_page = bytes
            .filter(|_| is_note(path))
            .and_then(|b| crate::note_text::decode(b.clone()))
            .map(|(text, _)| crate::note::meta_for(path, &text, 0).title);
        let of_deck = || {
            let deck: serde_json::Value = serde_json::from_slice(bytes?).ok()?;
            Some(deck.get("title")?.as_str()?.to_owned())
        };
        of_page
            .or_else(|| path.ends_with(".deck").then(of_deck).flatten())
            .filter(|title| !title.trim().is_empty())
            .unwrap_or_else(|| path.rsplit('/').next().unwrap_or(path).to_owned())
    }

    /// How the change stands, by the bytes of both sides. `kept` says that
    /// history has the vault's files, so that replacing them loses nothing.
    fn stand(&self, kept: bool) -> Stand {
        let found = &self.found;
        let (current, after) = (self.current.as_deref(), self.after.as_deref());
        let clear = |bytes: Option<Vec<u8>>| {
            // What the agent broke is not taken over unseen.
            let broken = bytes
                .as_ref()
                .is_some_and(|b| unusable(&found.path, b).is_some())
                && !self
                    .base
                    .as_ref()
                    .is_some_and(|b| unusable(found.old_path(), b).is_some());
            if broken || !kept {
                Stand::Both
            } else {
                Stand::Clear(bytes)
            }
        };
        let moves = found.what == FileWhat::Moved;
        let there = if moves {
            self.taken.as_deref()
        } else {
            current
        };
        if there == after && (!moves || current.is_none()) {
            return Stand::Same;
        }
        if moves && self.taken.is_some() {
            return Stand::Both;
        }
        match (self.base.as_deref(), current, after) {
            (base, current, after) if base == current => clear(after.map(<[u8]>::to_vec)),
            (Some(base), Some(mine), Some(theirs)) => {
                match merged(&found.path, base, mine, theirs) {
                    // The person made the same changes, and more.
                    Some(bytes) if !moves && bytes == mine => Stand::Same,
                    Some(bytes) => clear(Some(bytes)),
                    None => Stand::Both,
                }
            }
            _ => Stand::Both,
        }
    }
}

impl Kasten {
    /// Weighs one change of the copy at `folder` against the vault.
    pub(super) fn weigh(&self, folder: &Path, found: Found) -> Result<Weighed> {
        let history = self.history_or_err()?;
        let base = found
            .base
            .as_deref()
            .map(|id| history.bytes_of(id))
            .transpose()?;
        let after = if found.odd || found.what == FileWhat::Deleted {
            None
        } else {
            // A name the vault cannot have is refused below, and not read.
            match Vault::open(folder)?.tracked_file(&found.path) {
                Ok(file) => Some(std::fs::read(file)?),
                Err(_) => None,
            }
        };
        let mut weighed = Weighed {
            stand: Stand::Refused,
            base,
            after,
            current: None,
            taken: None,
            found,
        };
        if self.not_to_take(&weighed) || self.off_a_locked_card(folder, &weighed) {
            return Ok(weighed);
        }
        let found = &weighed.found;
        weighed.current = read_now(&self.vault, found.old_path())?;
        if found.from.is_some() && !self.same_file(found.old_path(), &found.path) {
            weighed.taken = read_now(&self.vault, &found.path)?;
        }
        let there = [
            (found.old_path(), &weighed.current),
            (&found.path, &weighed.taken),
        ];
        let there = there
            .iter()
            .filter(|(_, bytes)| bytes.is_some())
            .map(|(path, _)| (*path).to_owned())
            .collect();
        let kept = history.held(there)?.1.is_empty();
        weighed.stand = weighed.stand(kept);
        Ok(weighed)
    }

    /// Whether two paths are one file that only changed its capitals.
    fn same_file(&self, a: &str, b: &str) -> bool {
        a.to_lowercase() == b.to_lowercase() && self.history.get().is_some_and(|h| h.ignores_case())
    }

    /// Whether the change takes from a locked card what it shows: the file
    /// itself, or, on the board, the card's file for another one while the
    /// first is still there. A card that follows its page's new name may.
    fn off_a_locked_card(&self, folder: &Path, weighed: &Weighed) -> bool {
        let found = &weighed.found;
        if found.what == FileWhat::Deleted {
            return self.no_locked_cards(&found.path, "delete it").is_err();
        }
        let path = found.old_path();
        if !path.ends_with(".canvas") {
            return false;
        }
        let read = |bytes: &Option<Vec<u8>>| {
            let text = bytes.as_deref().and_then(utf8)?;
            Canvas::parse(text).ok()
        };
        let (Some(before), Some(after)) = (read(&weighed.base), read(&weighed.after)) else {
            return false;
        };
        let Ok(now) = self.board_with_locks(path) else {
            return false;
        };
        now.locked_nodes().iter().any(|id| {
            let shown = before.file_on(id);
            shown != after.file_on(id) && shown.is_some_and(|file| folder.join(file).exists())
        })
    }

    /// Whether the change is one that is never taken over.
    fn not_to_take(&self, weighed: &Weighed) -> bool {
        let found = &weighed.found;
        let paths = [Some(found.path.as_str()), found.from.as_deref()];
        if found.odd
            || paths
                .into_iter()
                .flatten()
                .any(|p| off_limits(p) || self.vault.tracked_file(p).is_err())
        {
            return true;
        }
        let text = |bytes: &Option<Vec<u8>>| bytes.as_deref().and_then(utf8).map(str::to_owned);
        let old = ChangedFile {
            path: found.old_path().to_owned(),
            before: text(&weighed.base),
            after: text(&weighed.after),
        };
        let new = found.from.as_ref().map(|_| ChangedFile {
            path: found.path.clone(),
            before: None,
            after: text(&weighed.after),
        });
        // What is locked cannot be seen in a file that does not read: it counts as locked.
        [Some(old), new].into_iter().flatten().any(|changed| {
            self.locked_now(&changed)
                .map_or(true, |what| what.is_some())
        })
    }
}
