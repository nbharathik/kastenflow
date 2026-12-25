//! Finding the pages a repository of their own, and staying out of every other.

use kasten_core::publish::Site;
use serde_json::json;

use super::super::contract::{LiveState, SiteSetup};
use super::super::site::{Known, create, free_name, live, open_up, take};
use super::super::tree::MARKER;
use super::fake::{Fake, FakeRepo, Plan, TOKEN};
use crate::backup::contract::BackupError;
use crate::git_host::tests::mock::run;

fn known() -> Known {
    Known {
        mark: "site-of-ada".into(),
        ..Known::default()
    }
}

fn private() -> FakeRepo {
    FakeRepo {
        private: true,
        ..FakeRepo::default()
    }
}

fn ready(setup: SiteSetup) -> Site {
    match setup {
        SiteSetup::Ready { site } => site,
        other => panic!("not ready: {other:?}"),
    }
}

#[test]
fn a_new_site_is_private_marked_and_on_the_web() {
    let github = Fake::start(Plan::Pro);
    let site = ready(run(create(&github.hub(&[]), &known(), "site")).unwrap());
    assert_eq!(
        site,
        Site {
            repo: "ada/site".into(),
            url: "https://ada.github.io/site/".into(),
            public: false,
            mark: "site-of-ada".into(),
        }
    );
    let repo = github.repo("ada/site");
    assert!(repo.private);
    assert_eq!(repo.text(MARKER), "site-of-ada\n");
    let commit = repo.commits.values().next().unwrap();
    assert!(commit.parents.is_empty());
    assert_eq!(commit.message, "Update the site");
    assert_eq!(
        commit.author,
        json!({"name": "ada", "email": "ada@users.noreply.github.com"})
    );
    // Its name is taken now; the site itself can be chosen again.
    let again = run(create(&github.hub(&[]), &known(), "site")).unwrap_err();
    assert!(matches!(
        again,
        BackupError::NameTaken {
            existing: Some(_),
            ..
        }
    ));
    assert_eq!(
        ready(run(take(&github.hub(&[]), &known(), "ada/site")).unwrap()),
        site
    );
    assert_eq!(run(free_name(&github.hub(&[]))), "pages");
}

#[test]
fn a_free_account_is_asked_before_anything_is_public() {
    let github = Fake::start(Plan::Free);
    let hub = github.hub(&[]);
    let setup = run(create(&hub, &known(), "free-site")).unwrap();
    let SiteSetup::NeedsPublic { repo, said } = setup else {
        panic!("{setup:?}");
    };
    assert_eq!(repo, "ada/free-site");
    assert!(said.contains("Your current plan does not support"));
    assert!(github.repo("ada/free-site").private);
    let site = ready(run(open_up(&hub, &known(), "ada/free-site")).unwrap());
    assert!(site.public && !github.repo("ada/free-site").private);
}

#[test]
fn a_token_that_may_not_turn_pages_on_leads_to_the_settings() {
    let github = Fake::start(Plan::NotAllowed);
    let hub = github.hub(&[]);
    let setup = run(create(&hub, &known(), "by-hand")).unwrap();
    assert_eq!(
        setup,
        SiteSetup::NeedsPages {
            repo: "ada/by-hand".into(),
            url: "https://github.com/ada/by-hand/settings/pages".into(),
        }
    );
    github.state().repos.get_mut("ada/by-hand").unwrap().pages = Some("main".into());
    let site = ready(run(take(&hub, &known(), "ada/by-hand")).unwrap());
    assert_eq!(site.url, "https://ada.github.io/by-hand/");
}

#[test]
fn a_backup_is_never_touched() {
    let github = Fake::start(Plan::Pro);
    github.add("ada/Notes", private());
    github.add(
        "ada/marked",
        FakeRepo {
            description: Some("KastenFlow vault backup".into()),
            ..private()
        },
    );
    let hub = github.hub(&["ada/notes"]);
    for full in ["ada/Notes", "ada/notes", "ada/marked", "../x", "ada"] {
        assert!(run(take(&hub, &known(), full)).is_err(), "{full}");
        assert!(run(open_up(&hub, &known(), full)).is_err(), "{full}");
    }
    assert_eq!(github.writes(), 0);
}

#[test]
fn a_repository_with_something_else_in_it_is_left_alone() {
    let github = Fake::start(Plan::Pro);
    let mut code = private();
    code.push(&[("README.md", "My code")]);
    let mut other = private();
    other.push(&[(MARKER, "site-of-bob\n")]);
    github.add("ada/code", code);
    github.add("ada/other", other);
    for full in ["ada/code", "ada/other"] {
        assert!(run(take(&github.hub(&[]), &known(), full)).is_err());
        assert!(run(open_up(&github.hub(&[]), &known(), full)).is_err());
    }
    assert_eq!(github.writes(), 0);
}

#[test]
fn a_public_repository_is_taken_only_after_a_yes() {
    let github = Fake::start(Plan::Free);
    github.add("ada/picked", FakeRepo::default());
    let hub = github.hub(&[]);
    let setup = run(take(&hub, &known(), "ada/picked")).unwrap();
    assert!(matches!(setup, SiteSetup::NeedsPublic { .. }));
    assert_eq!(github.writes(), 0);
    assert!(ready(run(open_up(&hub, &known(), "ada/picked")).unwrap()).public);
    // Said once, it is not asked again.
    ready(run(take(&hub, &known(), "ada/picked")).unwrap());
}

#[test]
fn nothing_but_the_site_ever_becomes_public() {
    let github = Fake::start(Plan::Free);
    let marked = || {
        let mut repo = private();
        repo.push(&[(MARKER, "site-of-ada\n")]);
        repo
    };
    let mut file = private();
    file.push(&[(MARKER, "site-of-ada\n"), ("diary.md", "secret")]);
    let mut history = private();
    history.push(&[("diary.md", "secret")]);
    history.push(&[(MARKER, "site-of-ada\n")]);
    let mut history_only = marked();
    history_only.push(&[("index.html", "x")]);
    let mut branch = marked();
    let id = branch.branches["main"].clone();
    branch.branches.insert("draft".into(), id.clone());
    let mut tag = marked();
    tag.tags.insert("v1".into(), id);
    let mut pull = marked();
    pull.beside = vec!["pull"];
    for (name, repo) in [
        ("ada/file", file),
        ("ada/history", history),
        ("ada/history-only", history_only),
        ("ada/branch", branch),
        ("ada/tag", tag),
        ("ada/pull", pull),
    ] {
        github.add(name, repo);
        let err = run(open_up(&github.hub(&[]), &known(), name)).unwrap_err();
        assert!(err.message().contains("was left private"), "{name}: {err}");
        assert!(github.repo(name).private, "{name}");
    }
    assert_eq!(github.writes(), 0);
}

#[test]
fn what_stands_beside_the_files_never_becomes_public_either() {
    let github = Fake::start(Plan::Free);
    for beside in [
        vec!["wiki"],
        vec!["discussions"],
        vec!["issues", "issue"],
        vec!["issues", "no rights"],
        vec!["silent"],
    ] {
        github.add(
            "ada/used",
            FakeRepo {
                beside,
                ..private()
            },
        );
        let err = run(open_up(&github.hub(&[]), &known(), "ada/used")).unwrap_err();
        assert!(err.message().contains("Choose a new repository"), "{err}");
        assert!(github.repo("ada/used").private);
    }
    assert_eq!(github.writes(), 0);
    // Issues that are on, with none in it, tell nothing.
    let beside = vec!["issues"];
    github.add(
        "ada/fresh",
        FakeRepo {
            beside,
            ..private()
        },
    );
    ready(run(open_up(&github.hub(&[]), &known(), "ada/fresh")).unwrap());
}

#[test]
fn a_new_site_waits_until_the_old_one_is_empty() {
    let github = Fake::start(Plan::Pro);
    github.add("ada/empty", private());
    let known = Known {
        site: Some(Site {
            repo: "ada/old".into(),
            ..Site::default()
        }),
        slugs: vec!["trip".into()],
        ..known()
    };
    assert!(run(create(&github.hub(&[]), &known, "new")).is_err());
    assert!(run(take(&github.hub(&[]), &known, "ada/empty")).is_err());
    assert_eq!(github.writes(), 0);
}

#[test]
fn no_error_holds_the_token() {
    let github = Fake::start(Plan::Pro);
    for (method, end) in [("POST", "/user/repos"), ("PUT", MARKER), ("POST", "/pages")] {
        github.state().broken = Some((method, end));
        let name = format!("broken-{}", end.len());
        let err = run(create(&github.hub(&[]), &known(), &name)).unwrap_err();
        assert!(!format!("{err:?}").contains(TOKEN), "{err:?}");
    }
}

#[test]
fn a_finished_build_counts_only_for_what_was_sent_last() {
    let github = Fake::start(Plan::Pro);
    let hub = github.hub(&[]);
    let site = ready(run(create(&hub, &known(), "built")).unwrap());
    let tip = github.repo("ada/built").branches["main"].clone();
    let old = "0".repeat(40);
    for (build, state) in [
        (json!({"status": "built", "commit": tip}), LiveState::Live),
        (
            json!({"status": "built", "commit": old}),
            LiveState::Building,
        ),
        (
            json!({"status": "queued", "commit": tip}),
            LiveState::Building,
        ),
        (json!({"status": null}), LiveState::Unknown),
        (
            json!({"status": "errored", "commit": tip, "error": {"message": "Too large"}}),
            LiveState::Failed,
        ),
    ] {
        github.state().build = build;
        let now = run(live(&hub, &site)).unwrap();
        assert_eq!(now.state, state);
        assert_eq!(now.said.is_some(), state == LiveState::Failed);
    }
}
