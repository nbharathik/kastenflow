//! Who can see the backup repository. A public one pauses pushing until the
//! person makes it private (one call) or says they want a public backup
//! (remembered for that repository on this computer). Checked when a backup
//! is set up, before each one the person asks for, at each start and daily
//! (`looks.rs`). Pausing is the engine's own switch: the remote is taken out of
//! "confirmed" in memory, so nothing is pushed anywhere until the check clears
//! it; the answer is in the backup status. That a repository was public is also
//! kept in the app's settings, so a start without a connection pauses too.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use kasten_core::Kasten;
use tauri::{AppHandle, Manager};

use super::endpoints::Endpoints;
use super::repos;
use crate::app_settings::AppSettings;
use crate::backup::contract::{BackupError, Protection, Visibility};
use crate::chat::commands::ChatState;

/// What GitHub answered since KastenFlow started.
#[derive(Default)]
struct Seen {
    /// The last answer about each repository, and when it came.
    visibility: BTreeMap<String, (Visibility, Instant)>,
    protection: BTreeMap<String, Protection>,
}

static SEEN: Mutex<Option<Seen>> = Mutex::new(None);

fn seen<T>(read: impl FnOnce(&mut Seen) -> T) -> T {
    let mut slot = SEEN.lock().unwrap_or_else(|p| p.into_inner());
    read(slot.get_or_insert_with(Seen::default))
}

/// `owner/name` of a GitHub address, lower-cased; None for any other host. It
/// reads every spelling that a backup can be sent to (`check_remote` in the
/// core): one it missed would be a repository nobody looks at.
pub fn repo_of(url: &str) -> Option<String> {
    let url = url.trim().to_ascii_lowercase();
    let web = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("ssh://"));
    // SSH's short form has a colon where an address has its first slash.
    let (server, path) = match web {
        Some(rest) => rest.split_once('/')?,
        None => url.split_once(':')?,
    };
    let host = server.rsplit_once('@').map_or(server, |(_, host)| host);
    let host = host.split_once(':').map_or(host, |(host, _port)| host);
    let host = host.strip_suffix('.').unwrap_or(host);
    // The last one is where GitHub takes SSH on the port of the web.
    if !matches!(host, "github.com" | "www.github.com" | "ssh.github.com") {
        return None;
    }
    let path = path.trim_matches('/');
    let path = path.strip_suffix(".git").unwrap_or(path);
    super::api::valid_full_name(path).then(|| path.to_owned())
}

/// Whether pushing waits: the repository is public and nobody said they want
/// that.
pub fn should_pause(visibility: Visibility, allowed: bool) -> bool {
    visibility == Visibility::Public && !allowed
}

/// What GitHub just answered about a repository. `Unknown` is an answer too:
/// this sign-in cannot see it, and a public one can be seen by anybody.
pub fn remember(full: &str, visibility: Visibility, protection: Option<Protection>) {
    let key = full.to_lowercase();
    seen(|s| {
        s.visibility
            .insert(key.clone(), (visibility, Instant::now()));
        if let Some(protection) = protection {
            s.protection.insert(key, protection);
        }
    });
}

/// What is known of who can see `full`: GitHub's last answer since KastenFlow
/// started, else that it was public when it was last looked at.
pub fn known(settings: &AppSettings, full: &str) -> Visibility {
    let key = full.to_lowercase();
    match seen(|s| s.visibility.get(&key).map(|(found, _)| *found)) {
        Some(found) => found,
        None if settings.public_seen.contains(&key) => Visibility::Public,
        None => Visibility::Unknown,
    }
}

pub fn last_protection(full: &str) -> Protection {
    seen(|s| {
        s.protection
            .get(&full.to_lowercase())
            .cloned()
            .unwrap_or_default()
    })
}

/// Whether the person said they want `full` to be a public backup.
pub fn allowed(settings: &AppSettings, full: &str) -> bool {
    settings.public_ok.contains(&full.to_lowercase())
}

/// Pauses pushing for a public repository nobody said they want public, or
/// lets it go on (when the person confirmed the remote on this computer).
pub fn apply(app: &AppHandle, kasten: &Kasten, remote: &str, found: Visibility) {
    if let Ok(dir) = app.path().app_config_dir() {
        apply_in(&dir, kasten, remote, found);
    }
}

/// `apply`, with the app's settings in `dir`.
fn apply_in(dir: &Path, kasten: &Kasten, remote: &str, found: Visibility) {
    let Some(full) = repo_of(remote) else { return };
    // Kept for a start that cannot ask GitHub. Settings that cannot be written
    // only lose that: this run knows it all the same.
    let _ = AppSettings::update(dir, |s| {
        if found == Visibility::Public {
            s.public_seen.insert(full.clone());
        } else {
            s.public_seen.remove(&full);
        }
    });
    let settings = AppSettings::load(dir);
    if should_pause(found, allowed(&settings, &full)) {
        kasten.confirm_remote(None);
    } else if settings.confirmed_remote(&kasten.root().display().to_string()) == Some(remote) {
        kasten.confirm_remote(Some(remote));
    }
}

/// Looks at the open vault's backup repository (when it is on GitHub) and
/// pauses or resumes pushing. None when there is nothing to look at or GitHub
/// could not be asked; then nothing changes.
pub async fn check_open_vault(app: &AppHandle, kasten: &Kasten) -> Option<Visibility> {
    let remote = kasten.config().git.remote?;
    let full = repo_of(&remote)?;
    let chat = app.state::<ChatState>();
    let http = chat.http().ok()?;
    let token = super::github_token(&chat).ok();
    let found = repos::look(
        &http,
        &Endpoints::github(),
        token.as_ref().map(|t| t.secret.as_str()),
        &full,
    )
    .await
    .ok()?;
    remember(&full, found, None);
    apply(app, kasten, &remote, found);
    Some(found)
}

/// How long GitHub's answer counts as "looked at just now" for a backup that is
/// being set up. The next start, a "Back up now" and a day later ask again.
const FRESH: Duration = Duration::from_secs(10 * 60);

/// Whether pushing to `remote` waits for a look at who can see it: a GitHub
/// address nobody said may be public, unless GitHub answered a moment ago (the
/// repository was just made, or just linked) that it is not public.
pub fn waits_for_a_look(settings: &AppSettings, remote: Option<&str>) -> bool {
    let not_public = |full: &str| {
        seen(|s| {
            s.visibility
                .get(full)
                .is_some_and(|(found, at)| *found != Visibility::Public && at.elapsed() < FRESH)
        })
    };
    remote
        .and_then(repo_of)
        .is_some_and(|full| !allowed(settings, &full) && !not_public(&full))
}

/// Gives the engine the address confirmed on this computer: to send to at once,
/// or to hold until the look at who can see it. A repository that was public
/// when it was last looked at is not given at all: that one waits for the person.
pub fn hand_over(settings: &AppSettings, kasten: &Kasten, remote: Option<&str>) {
    let was_public = remote
        .and_then(repo_of)
        .is_some_and(|full| known(settings, &full) == Visibility::Public);
    if !waits_for_a_look(settings, remote) {
        kasten.confirm_remote(remote);
    } else if was_public {
        kasten.confirm_remote(None);
    } else {
        kasten.hold_remote(remote);
    }
}

/// Goes on without an answer: the address confirmed on this computer is used
/// as it is, unless the repository was public when it was last looked at.
pub(super) fn go_on_without_an_answer(app: &AppHandle, kasten: &Kasten) {
    let Some(remote) = kasten.config().git.remote else {
        return;
    };
    let Some(full) = repo_of(&remote) else { return };
    let Ok(dir) = app.path().app_config_dir() else {
        return;
    };
    let known = known(&AppSettings::load(&dir), &full);
    apply_in(&dir, kasten, &remote, known);
}

/// Whether the open vault's backup is paused because its repository is public.
pub(super) fn is_paused(app: &AppHandle, kasten: &Kasten) -> bool {
    let full = kasten.config().git.remote.as_deref().and_then(repo_of);
    let (Some(full), Ok(dir)) = (full, app.path().app_config_dir()) else {
        return false;
    };
    let settings = AppSettings::load(&dir);
    should_pause(known(&settings, &full), allowed(&settings, &full))
}

/// The sentence for a backup repository that is public and nobody wants public.
fn public_sentence(full: &str) -> String {
    format!(
        "{full} is public, so anyone can read it, and the backup is paused. Make it private, or say you want a public backup, in Settings, Backup and sync"
    )
}

/// What the person's own "Back up now" may do for a repository found to be
/// `found`: not push to a public one nobody said they want public.
fn push_verdict(found: Visibility, allowed: bool, full: &str) -> Result<(), BackupError> {
    if should_pause(found, allowed) {
        return Err(BackupError::PublicRepo {
            message: public_sentence(full),
            repo: full.to_owned(),
        });
    }
    Ok(())
}

/// Before anything the person asks of the backup: when it is a GitHub
/// repository not said to be public on purpose, looks at who can see it, and
/// refuses when it is public. When GitHub cannot be asked, what was last seen of
/// the repository decides. An address this computer has not confirmed is not
/// looked at: the engine refuses that one itself.
pub fn require_cleared(app: &AppHandle, kasten: &Kasten) -> Result<(), BackupError> {
    let Some(remote) = kasten.config().git.remote else {
        return Ok(());
    };
    let Some(full) = repo_of(&remote) else {
        return Ok(());
    };
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| BackupError::other(e.to_string()))?;
    let settings = AppSettings::load(&dir);
    let ours =
        settings.confirmed_remote(&kasten.root().display().to_string()) == Some(remote.as_str());
    if allowed(&settings, &full) || !ours {
        return Ok(());
    }
    let answer = crate::crash::caught(|| {
        Ok(tauri::async_runtime::block_on(check_open_vault(
            app, kasten,
        )))
    });
    let found = match answer {
        Ok(Some(found)) => found,
        _ => {
            go_on_without_an_answer(app, kasten);
            known(&settings, &full)
        }
    };
    push_verdict(found, false, &full)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_a_repository_from_a_github_address() {
        for url in [
            "https://github.com/Ada/Notes.git",
            "https://github.com/ada/notes",
            "git@github.com:ada/notes.git",
            "ssh://git@github.com/ada/notes.git",
            "https://github.com/ada/notes/",
            "https://GitHub.com/ada/notes.git",
            "HTTPS://github.com/ada/notes.GIT",
            "https://www.github.com/ada/notes",
            "https://github.com:443/ada/notes.git",
            "https://github.com./ada/notes.git",
            "github.com:ada/notes.git",
            "git@GitHub.com:/ada/notes.git",
            "ssh://github.com/ada/notes.git",
            "ssh://git@github.com:22/ada/notes.git",
            "ssh://git@ssh.github.com:443/ada/notes.git",
        ] {
            assert!(
                kasten_core::history::check_remote(url).is_ok(),
                "{url} is one to push to"
            );
            assert_eq!(repo_of(url).as_deref(), Some("ada/notes"), "{url}");
        }
        for url in [
            "https://gitlab.com/ada/notes.git",
            "https://github.com.evil.example/ada/notes.git",
            "https://github.com/ada",
            "https://github.com/ada/notes/extra",
            "https://github.com@evil.example/ada/notes.git",
            "git@evil.example:github.com/ada/notes.git",
            "https://notgithub.com/ada/notes.git",
            "c:/github.com/ada/notes.git",
            "/local/path.git",
            "",
        ] {
            assert_eq!(repo_of(url), None, "{url}");
        }
    }

    #[test]
    fn a_github_backup_waits_at_open_for_the_first_look_unless_public_is_allowed() {
        let mut settings = AppSettings::default();
        let github = Some("https://github.com/ada/notes.git");
        assert!(waits_for_a_look(&settings, github));
        assert!(!waits_for_a_look(
            &settings,
            Some("https://gitlab.com/ada/notes.git")
        ));
        assert!(!waits_for_a_look(&settings, Some("/local/path.git")));
        assert!(!waits_for_a_look(&settings, None));
        settings.public_ok.insert("ada/notes".into());
        assert!(!waits_for_a_look(&settings, github));
    }

    #[test]
    fn a_repository_looked_at_a_moment_ago_waits_only_if_it_is_public() {
        let settings = AppSettings::default();
        for (name, found, waits) in [
            ("just-private", Visibility::Private, false),
            // This sign-in cannot see it, which it could if it were public.
            ("just-hidden", Visibility::Unknown, false),
            ("just-public", Visibility::Public, true),
        ] {
            remember(&format!("ada/{name}"), found, None);
            let url = format!("https://github.com/Ada/{name}.git");
            assert_eq!(waits_for_a_look(&settings, Some(&url)), waits, "{name}");
        }
    }

    /// A public repository stays stopped over a restart without a connection,
    /// until it is private or the person says they want it public.
    #[test]
    fn a_public_repository_is_remembered_until_it_is_not_public_or_allowed() {
        let base = std::env::temp_dir().join(format!("kasten-public-seen-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let (dir, vault) = (base.join("settings"), base.join("vault"));
        let kasten = Kasten::init(&vault, "Test").unwrap();
        let url = "https://github.com/ada/was-public.git";
        let folder = kasten.root().display().to_string();
        AppSettings::update(&dir, |s| s.confirm_remote(&folder, Some(url))).unwrap();
        kasten
            .update_config(|c| {
                c.git.remote = Some(url.to_owned());
                Ok(())
            })
            .unwrap();
        let paused = || {
            use kasten_core::history::BackupState;
            kasten.backup_status(1).state == BackupState::Unconfirmed
        };
        apply_in(&dir, &kasten, url, Visibility::Private);
        assert!(!paused());
        apply_in(&dir, &kasten, url, Visibility::Public);
        assert!(paused());
        // Nothing was asked in this run, as after a restart without a connection.
        let known = |dir: &Path| known(&AppSettings::load(dir), "ada/was-public");
        assert_eq!(known(&dir), Visibility::Public);
        apply_in(&dir, &kasten, url, known(&dir));
        assert!(paused());
        AppSettings::update(&dir, |s| s.public_ok.insert("ada/was-public".into())).unwrap();
        apply_in(&dir, &kasten, url, known(&dir));
        assert!(!paused(), "the person said go on");
        AppSettings::update(&dir, |s| s.public_ok.clear()).unwrap();
        apply_in(&dir, &kasten, url, Visibility::Private);
        assert!(!paused());
        assert_eq!(known(&dir), Visibility::Unknown);
        drop(kasten);
        // Only the test's own folder under the system temp folder.
        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn a_backup_now_is_refused_for_a_public_repository_nobody_wanted_public() {
        let err = push_verdict(Visibility::Public, false, "ada/notes").unwrap_err();
        // The window offers the ways out for this kind.
        assert!(matches!(&err, BackupError::PublicRepo { repo, .. } if repo == "ada/notes"));
        let why = err.message();
        assert!(why.contains("ada/notes") && why.contains("public"), "{why}");
        assert!(push_verdict(Visibility::Private, false, "ada/notes").is_ok());
        assert!(push_verdict(Visibility::Unknown, false, "ada/notes").is_ok());
        assert!(push_verdict(Visibility::Public, true, "ada/notes").is_ok());
    }

    #[test]
    fn only_a_public_repository_nobody_wanted_public_pauses() {
        assert!(should_pause(Visibility::Public, false));
        assert!(!should_pause(Visibility::Public, true));
        assert!(!should_pause(Visibility::Private, false));
        assert!(!should_pause(Visibility::Unknown, false));
    }

    #[test]
    fn what_was_seen_is_remembered_by_lower_case_name() {
        let full = "Visibility-Test/Notes";
        let settings = AppSettings::default();
        assert_eq!(known(&settings, full), Visibility::Unknown);
        remember(full, Visibility::Public, None);
        assert_eq!(
            known(&settings, "visibility-test/notes"),
            Visibility::Public
        );
        remember(full, Visibility::Private, Some(Protection::default()));
        assert_eq!(known(&settings, full), Visibility::Private);
    }

    #[test]
    fn a_public_backup_is_allowed_only_where_the_person_said_so() {
        let mut settings = AppSettings::default();
        assert!(!allowed(&settings, "ada/notes"));
        settings.public_ok.insert("ada/notes".into());
        assert!(allowed(&settings, "Ada/Notes"));
        assert!(!allowed(&settings, "ada/other"));
    }
}
