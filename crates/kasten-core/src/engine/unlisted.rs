//! Notes that are in no list and no search, and why: a person who opens an
//! old folder learns here that some of it does not show.

use std::io::ErrorKind;
use std::path::Path;

use serde::Serialize;

use super::Kasten;
use crate::vault::{FileStat, MOST_NOTE_BYTES};

/// A file of the vault that something leaves out, and why, as the rest of a
/// sentence.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unlisted {
    pub path: String,
    pub why: String,
}

/// Why no page can have the path `rel`, though some computers let a file have
/// it. A name that is no Unicode text reaches here with `\u{fffd}` in it.
fn name_in_the_way(rel: &str) -> Option<String> {
    let odd = rel.chars().find(|c| matches!(c, ':' | '\\' | '\u{fffd}'))?;
    Some(if odd == '\u{fffd}' {
        "its name holds letters KastenFlow cannot read. Rename it to see it here".to_owned()
    } else {
        format!(
            "its name holds “{odd}”, which KastenFlow cannot use in a name. Rename it to see it here"
        )
    })
}

/// The text of the note `file` under `root`, or why it is in no list, as the
/// rest of a sentence.
pub(super) fn text_or_why(root: &Path, file: &FileStat) -> std::result::Result<String, String> {
    if let Some(why) = name_in_the_way(&file.path) {
        return Err(why);
    }
    if file.size > MOST_NOTE_BYTES {
        let most = MOST_NOTE_BYTES / 1024 / 1024;
        return Err(format!("it is over {most} MB"));
    }
    crate::note_text::read(&root.join(&file.path)).map_err(|err| match err.kind() {
        ErrorKind::InvalidData => "it is not text KastenFlow can read".to_owned(),
        ErrorKind::PermissionDenied => "your account may not read it".to_owned(),
        _ => format!("it could not be read ({err})"),
    })
}

impl Kasten {
    /// The notes no list holds, by path. They are the ones on disk that the
    /// index has not got, so only those are read.
    pub(super) fn unlisted(&self) -> Vec<Unlisted> {
        let Ok(files) = self.vault.files(crate::note_name::NOTE_EXT) else {
            return Vec::new();
        };
        let Ok(known) = self.index().paths() else {
            return Vec::new();
        };
        files
            .into_iter()
            .filter(|file| !known.contains(&file.path))
            .filter_map(|file| {
                // One that can be read is taken in with the next look.
                let why = text_or_why(self.root(), &file).err()?;
                Some(Unlisted {
                    path: file.path,
                    why,
                })
            })
            .collect()
    }
}
