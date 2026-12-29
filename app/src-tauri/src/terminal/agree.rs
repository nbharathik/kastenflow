//! The person's yes to agents working in a vault from the terminal. It is
//! asked once for each vault and kept on this computer, never in the vault: a
//! vault that somebody shares could bring its own yes. When what is agreed to
//! changes, its version goes up and the question comes once more.

use std::path::Path;

use sha2::{Digest, Sha256};

use crate::app_settings::AppSettings;

/// The version of what the person is shown before they say yes.
pub const TERMS: u32 = 1;

/// A hash of `all` a vault brings along for agents (`ForeignSettings::all`); empty when it is nothing.
pub fn mark(all: &str) -> String {
    if all.is_empty() {
        return String::new();
    }
    format!("{:x}", Sha256::digest(all.as_bytes()))
}

/// Whether the person said yes for the vault in `folder`, with what it brings
/// along as it is now (`mark`): what arrives later, as with a sync, is asked about.
pub fn agreed(settings: &AppSettings, folder: &str, mark: &str) -> bool {
    let known = settings.terminal_programs.get(folder);
    settings
        .terminal_agreed
        .get(folder)
        .is_some_and(|terms| *terms >= TERMS)
        && (mark.is_empty() || known.is_some_and(|known| known == mark))
}

/// Keeps the yes for the vault in `folder` and what it brings along (`mark`), or takes it back (None).
pub fn set(config: &Path, folder: &str, mark: Option<&str>) -> Result<(), String> {
    AppSettings::update(config, |settings| {
        if let Some(mark) = mark {
            settings.terminal_agreed.insert(folder.to_owned(), TERMS);
            settings
                .terminal_programs
                .insert(folder.to_owned(), mark.to_owned());
        } else {
            settings.terminal_agreed.remove(folder);
            settings.terminal_programs.remove(folder);
        }
    })
    .map_err(|e| format!("Your answer could not be kept: {e}"))
}
