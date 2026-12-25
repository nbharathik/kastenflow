//! The first backup of a vault, from making the repository on the mock GitHub to
//! the engine sending to it, and looking at a repository that was renamed or
//! that the sign-in cannot see.

use std::path::PathBuf;
use std::sync::Arc;

use kasten_core::history::{BackupState, GitToken};
use kasten_core::{Instant, Kasten};
use serde_json::json;

use super::mock::{Mock, Resp, client, run};
use super::repo;
use crate::app_settings::AppSettings;
use crate::backup::contract::{BackupError, Visibility};
use crate::commands::vault::confirm_in;
use crate::git_host::endpoints::Endpoints;
use crate::git_host::repos::{create_backup, look, make_private};
use crate::git_host::{CreatedBackup, first_backup, visibility};

/// A vault with history and an app settings folder, gone when the test ends.
struct Place {
    base: PathBuf,
    kasten: Arc<Kasten>,
}

impl Place {
    fn new(name: &str) -> Place {
        let base = std::env::temp_dir().join(format!("kasten-first-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let kasten = Kasten::init(base.join("vault"), "Test").unwrap();
        Place {
            base,
            kasten: Arc::new(kasten),
        }
    }

    fn settings(&self) -> PathBuf {
        self.base.join("settings")
    }

    /// What the person is told of the backup.
    fn state(&self) -> BackupState {
        self.kasten.backup_status(Instant::now().millis).state
    }
}

/// Whether the engine would send to the backup by itself.
fn sends(kasten: &Kasten) -> bool {
    kasten.push_wait(Instant::now().millis).is_some()
}

impl Drop for Place {
    fn drop(&mut self) {
        // Only the test's own folder under the system temp folder.
        let _ = std::fs::remove_dir_all(&self.base);
    }
}

/// A GitHub that makes the repositories asked for, private or not.
fn github(private: bool) -> Mock {
    Mock::start(move |req| match (req.method.as_str(), req.route()) {
        ("POST", "/user/repos") => {
            let name = req.json()["name"].as_str().unwrap_or("").to_owned();
            Resp::json(201, repo("ada", &name, private))
        }
        _ => Resp::json(200, json!({ "id": 7 })),
    })
}

fn token() -> GitToken {
    GitToken {
        origin: "https://github.com".into(),
        username: "x-access-token".into(),
        secret: "tok".into(),
    }
}

/// Makes `name` and backs up into it; the engine is asked whether it would
/// send, and nothing goes over the network.
fn back_up_into(
    place: &Place,
    name: &str,
    then: Result<(), String>,
) -> Result<CreatedBackup, BackupError> {
    let mock = github(true);
    let ep = Endpoints::at(&mock.base());
    run(async {
        let made = create_backup(&client(), &ep, "tok", "ada", name).await?;
        let kasten = Arc::clone(&place.kasten);
        first_backup(made, token(), place.settings(), kasten, |kasten| {
            if sends(kasten) {
                then
            } else {
                Err("The engine sends nothing there yet".into())
            }
        })
        .await
    })
}

#[test]
fn the_first_backup_goes_to_the_repository_just_made() {
    let place = Place::new("made");
    let made = back_up_into(&place, "first-made", Ok(())).unwrap();
    assert_eq!(made.problem, None);
    assert_eq!(made.repo.full_name, "ada/first-made");
    let url = "https://github.com/ada/first-made.git";
    assert_eq!(place.kasten.config().git.remote.as_deref(), Some(url));
    let folder = place.kasten.root().display().to_string();
    let kept = AppSettings::load(&place.settings());
    assert_eq!(kept.confirmed_remote(&folder), Some(url));
}

/// The repository stays the vault's backup, so trying again sends to it and
/// does not ask GitHub for a name that is taken by now.
#[test]
fn a_first_backup_that_did_not_go_through_leaves_the_repository_linked() {
    let place = Place::new("offline");
    let made = back_up_into(&place, "first-offline", Err("No connection".into())).unwrap();
    assert_eq!(made.problem.as_deref(), Some("No connection"));
    assert!(sends(&place.kasten));
}

#[test]
fn a_repository_github_made_public_gets_nothing() {
    let mock = github(false);
    let ep = Endpoints::at(&mock.base());
    let err = run(create_backup(&client(), &ep, "tok", "ada", "first-public")).unwrap_err();
    assert!(matches!(err, BackupError::PublicRepo { repo, .. } if repo == "ada/first-public"));
}

/// Linking a repository that was looked at goes on with it at once (Get latest
/// comes next). One nobody looked at yet waits for the look, which is nothing the
/// person has to do; a public one waits for them.
#[test]
fn a_linked_repository_is_used_once_it_was_looked_at() {
    let place = Place::new("linked");
    for (name, found, goes, waits_for_them) in [
        ("linked-new", None, false, false),
        ("linked-seen", Some(Visibility::Private), true, false),
        ("linked-public", Some(Visibility::Public), false, true),
    ] {
        if let Some(found) = found {
            visibility::remember(&format!("ada/{name}"), found, None);
        }
        let url = format!("https://github.com/ada/{name}.git");
        place
            .kasten
            .update_config(|c| {
                c.git.remote = Some(url.clone());
                Ok(())
            })
            .unwrap();
        confirm_in(&place.settings(), &place.kasten, Some(&url)).unwrap();
        assert_eq!(sends(&place.kasten), goes, "{name}");
        let asked = place.state() == BackupState::Unconfirmed;
        assert_eq!(asked, waits_for_them, "{name}");
    }
}

/// GitHub sends a renamed repository's old address on to the new one, for a
/// question and for a change alike.
#[test]
fn a_renamed_repository_is_followed_to_its_new_address() {
    let mock = Mock::start(|req| match req.route() {
        "/repos/ada/old" => {
            let to = format!("http://{}/repositories/7", req.headers["host"]);
            Resp::empty(if req.method == "GET" { 301 } else { 307 }).header("Location", &to)
        }
        "/repositories/7" => Resp::json(200, repo("ada", "new", req.method == "PATCH")),
        "/repos/ada/away" => Resp::empty(301).header("Location", "http://127.0.0.1:9/steal"),
        _ => Resp::empty(404),
    });
    let ep = Endpoints::at(&mock.base());
    let http = client();
    let seen = run(look(&http, &ep, Some("tok"), "ada/old")).unwrap();
    assert_eq!(seen, Visibility::Public);
    let now = run(make_private(&http, &ep, "tok", "ada/old")).unwrap();
    assert_eq!(now, Visibility::Private);
    let last = mock.seen().pop().unwrap();
    assert_eq!(
        (last.method.as_str(), last.json()["private"].clone()),
        ("PATCH", json!(true))
    );
    // The token goes to no other address.
    assert!(run(look(&http, &ep, Some("tok"), "ada/away")).is_err());
}

/// An expired sign-in must not hide that the repository became public, and a
/// repository nobody can see is not public.
#[test]
fn a_look_answers_without_a_working_sign_in() {
    let mock = Mock::start(|req| {
        if req.headers.contains_key("authorization") {
            Resp::json(401, json!({ "message": "Bad credentials" }))
        } else if req.route() == "/repos/ada/open" {
            Resp::json(200, repo("ada", "open", false))
        } else {
            Resp::empty(404)
        }
    });
    let ep = Endpoints::at(&mock.base());
    let http = client();
    for (name, found) in [
        ("open", Visibility::Public),
        ("hidden", Visibility::Unknown),
    ] {
        let full = format!("ada/{name}");
        assert_eq!(run(look(&http, &ep, Some("old"), &full)).unwrap(), found);
    }
}
