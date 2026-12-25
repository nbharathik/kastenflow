//! "Back up now" from the tray: what is typed in the window goes too, every way
//! of backing up that is set up is used, and how it went is always said, in the
//! window and, while that is away, in a notice. What only the person can settle
//! (a repository that became public, changes from another computer, no backup
//! set up) brings the window forward with the backup's panel.

use std::sync::Arc;
use std::time::Duration;

use kasten_core::backup::{BackUpNow, NotBackedUp};
use kasten_core::{Instant, Kasten};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use super::contract::BackupError;
use crate::app_settings::AppSettings;
use crate::closing::{MAIN, ask::write_first};
use crate::git_host::visibility;
use crate::notify::{Notice, tell};

/// How long the window has to write what was typed a moment ago. A backup
/// without it is better than none.
const TYPED: Duration = Duration::from_secs(4);

/// The event that tells the window how it went.
const TOLD: &str = "kasten://backed-up";

/// How it went.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Told {
    words: String,
    ok: bool,
    /// The person has something to settle in the backup's panel.
    settle: bool,
}

/// Backs up, off the menu's thread.
pub fn back_up(app: &AppHandle, kasten: Arc<Kasten>) {
    let app = app.clone();
    let _ = std::thread::Builder::new()
        .name("kasten-backup-now".into())
        .stack_size(crate::STACK_BYTES)
        .spawn(move || {
            let _ = write_first(&app, TYPED);
            let how = crate::crash::caught(|| {
                let remote = visibility::require_cleared(&app, &kasten)
                    .map(|()| kasten.back_up_now(Instant::now().millis));
                Ok(told(remote, backup_file(&app, &kasten)))
            });
            say(
                &app,
                how.unwrap_or_else(|words| Told {
                    words,
                    ok: false,
                    settle: false,
                }),
            );
        });
}

/// Writes the backup file, where a folder is set for this vault: whether there
/// was anything new to write.
fn backup_file(app: &AppHandle, kasten: &Kasten) -> Option<Result<bool, String>> {
    let dir = app.path().app_config_dir().ok()?;
    let folder = super::backup_folder(&AppSettings::load(&dir), kasten)?;
    Some(
        kasten
            .write_backup_file(&folder, &super::computer_name(), Instant::now())
            .map(|file| file.written)
            .map_err(|e| e.to_string()),
    )
}

/// How it went, from what came of the remote and of the backup file.
fn told(remote: Result<BackUpNow, BackupError>, file: Option<Result<bool, String>>) -> Told {
    let well = |words: &str| Told {
        words: words.to_owned(),
        ok: true,
        settle: false,
    };
    let badly = |words: String, settle| Told {
        words,
        ok: false,
        settle,
    };
    let only_file = matches!(
        remote,
        Ok(BackUpNow::Not {
            reason: NotBackedUp::NoBackup | NotBackedUp::NoHistory
        })
    );
    match (remote, file) {
        // Backup files are the way this vault is backed up.
        (_, Some(Ok(written))) if only_file => well(if written {
            "Backed up: a new backup file is in your folder."
        } else {
            "Nothing to back up: the newest backup file already has every change."
        }),
        (Err(err), _) => {
            let settle = matches!(err, BackupError::PublicRepo { .. });
            badly(err.message(), settle)
        }
        (Ok(BackUpNow::Not { reason }), _) if !only_file => {
            let settle = !matches!(reason, NotBackedUp::Failed { .. });
            badly(reason.message(), settle)
        }
        (_, Some(Err(why))) => badly(
            format!("The backup file could not be written: {why}"),
            false,
        ),
        (Ok(answer), _) if answer.is_ok() => well(&answer.message()),
        // No backup of any kind: the panel offers to set one up.
        (Ok(answer), _) => badly(answer.message(), true),
    }
}

fn say(app: &AppHandle, how: Told) {
    crate::page_window::tell(app, "vault-committed", kasten_core::Tick::default());
    if how.settle {
        crate::main_window::show_main(app);
    } else {
        tell(
            app,
            if how.ok {
                Notice::BackedUp {
                    words: how.words.clone(),
                }
            } else {
                Notice::BackupFailing
            },
        );
    }
    let _ = app.emit_to(MAIN, TOLD, &how);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn not(reason: NotBackedUp) -> Result<BackUpNow, BackupError> {
        Ok(BackUpNow::Not { reason })
    }

    #[test]
    fn says_whether_it_worked_and_what_is_left_to_settle() {
        let public = Err(BackupError::PublicRepo {
            message: "ada/notes is public".into(),
            repo: "ada/notes".into(),
        });
        let failed = NotBackedUp::Failed {
            message: "Could not reach GitHub.".into(),
        };
        for (remote, file, words, ok, settle) in [
            (
                Ok(BackUpNow::Done { sent: 2 }),
                None,
                "2 changes",
                true,
                false,
            ),
            (
                Ok(BackUpNow::NothingToDo),
                Some(Ok(true)),
                "every change",
                true,
                false,
            ),
            // Never sent to a repository that became public, whatever else went well.
            (public, Some(Ok(true)), "is public", false, true),
            (
                not(NotBackedUp::Behind),
                None,
                "another computer",
                false,
                true,
            ),
            (not(failed), Some(Ok(true)), "Could not reach", false, false),
            (not(NotBackedUp::NoBackup), None, "No backup", false, true),
            (
                not(NotBackedUp::NoBackup),
                Some(Ok(true)),
                "new backup file",
                true,
                false,
            ),
            (
                Ok(BackUpNow::Done { sent: 1 }),
                Some(Err("disk full".into())),
                "disk full",
                false,
                false,
            ),
            (
                not(NotBackedUp::NoBackup),
                Some(Err("disk full".into())),
                "disk full",
                false,
                false,
            ),
        ] {
            let how = told(remote, file);
            assert!(how.words.contains(words), "{words}: {}", how.words);
            assert_eq!((how.ok, how.settle), (ok, settle), "{words}");
        }
    }
}
