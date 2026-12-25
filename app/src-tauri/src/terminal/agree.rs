//! The person's yes to agents working in a vault from the terminal. It is
//! asked once for each vault and kept on this computer, never in the vault: a
//! vault that somebody shares could bring its own yes. When what is agreed to
//! changes, its version goes up and the question comes once more.

use std::path::Path;

use crate::app_settings::AppSettings;

/// The version of what the person is shown before they say yes.
pub const TERMS: u32 = 1;

/// Whether the person said yes for the vault in `folder`.
pub fn agreed(settings: &AppSettings, folder: &str) -> bool {
    settings
        .terminal_agreed
        .get(folder)
        .is_some_and(|terms| *terms >= TERMS)
}

/// Keeps the yes for the vault in `folder`, or takes it back.
pub fn set(config: &Path, folder: &str, yes: bool) -> Result<(), String> {
    AppSettings::update(config, |settings| {
        if yes {
            settings.terminal_agreed.insert(folder.to_owned(), TERMS);
        } else {
            settings.terminal_agreed.remove(folder);
        }
    })
    .map_err(|e| format!("Your answer could not be kept: {e}"))
}
