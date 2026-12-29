//! The person's own maths commands through the engine: one file, read whole and
//! saved whole. A save names the text it started from, so a change made
//! elsewhere (another computer, a text editor) is never written over.

use std::fs;

use super::{Change, Kasten};
use crate::atomic::{create_atomic, write_atomic};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::latex::{MACROS_FILE, MAX_MACROS_BYTES, MathMacros, MathMacrosSaved};
use crate::note::content_hash;
use crate::time::Instant;
use crate::vault::Vault;

fn read(vault: &Vault) -> Result<MathMacros> {
    let file = vault.file_of(MACROS_FILE, &[".tex"])?;
    let too_big = || {
        Error::Invalid(format!(
            "{MACROS_FILE} may be at most {} KB",
            MAX_MACROS_BYTES / 1024
        ))
    };
    match fs::metadata(&file) {
        Ok(meta) if meta.len() > MAX_MACROS_BYTES as u64 => return Err(too_big()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Ok(MathMacros {
                text: String::new(),
                hash: String::new(),
            });
        }
        _ => {}
    }
    let text = fs::read_to_string(&file).map_err(|err| match err.kind() {
        std::io::ErrorKind::InvalidData => {
            Error::Invalid(format!("{MACROS_FILE} is not UTF-8 text"))
        }
        _ => Error::Io(err),
    })?;
    let hash = content_hash(&text);
    Ok(MathMacros { text, hash })
}

impl Kasten {
    /// The person's own maths commands; empty when there are none.
    pub fn math_macros(&self) -> Result<MathMacros> {
        read(&self.vault)
    }

    /// Keeps `text` as the person's maths commands, written against the file
    /// with `base_hash` (empty for none). One commit, which Undo takes back.
    pub fn save_math_macros(
        &self,
        actor: &Actor,
        base_hash: &str,
        text: &str,
        now: Instant,
    ) -> Result<MathMacrosSaved> {
        if text.len() > MAX_MACROS_BYTES {
            return Err(Error::Invalid(format!(
                "Your maths commands may be at most {} KB",
                MAX_MACROS_BYTES / 1024
            )));
        }
        self.apply(actor, "save_math_macros", false, now.millis, |vault| {
            let current = read(vault)?;
            let nothing = |value| Change {
                message: String::new(),
                paths: Vec::new(),
                value,
            };
            if current.text == text {
                return Ok(nothing(MathMacrosSaved::Saved { file: current }));
            }
            if current.hash != base_hash {
                return Ok(nothing(MathMacrosSaved::Changed { file: current }));
            }
            let file = vault.file_of(MACROS_FILE, &[".tex"])?;
            if current.hash.is_empty() {
                create_atomic(&file, text.as_bytes())?;
            } else {
                write_atomic(&file, text.as_bytes())?;
            }
            Ok(Change {
                message: "maths: update your commands".to_owned(),
                paths: vec![MACROS_FILE.to_owned()],
                value: MathMacrosSaved::Saved {
                    file: MathMacros {
                        text: text.to_owned(),
                        hash: content_hash(text),
                    },
                },
            })
        })
    }
}
