//! Studios: a project kind fixed when it is made, whose files an agent writes whole. The kind is
//! never changed, files are written against the hash they were read with, an agent goes through
//! the modes and the lock, and nothing is deleted.

use std::fs;

use kasten_core::Outcome;
use kasten_core::agent::AgentOp;
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;

use crate::common::NOW;
use crate::smart_support::{done, open_off, session, set_mode};

fn write(page: &str, path: &str, content: &str, base: &str) -> AgentOp {
    AgentOp::StudioWrite {
        page: page.into(),
        path: path.into(),
        content: content.into(),
        base: base.into(),
        reason: None,
    }
}

fn manifest(name: &str) -> String {
    format!(r#"{{"name":"{name}","version":1,"bridge":1,"reads":[{{"project":"trip"}}]}}"#)
}

#[test]
fn a_person_makes_a_studio_whose_kind_is_in_its_header_and_which_is_listed() {
    let (t, k) = open_off();
    let made = k
        .create_studio(&Actor::Human, "Trip", Some("tasks"), NOW)
        .unwrap();
    assert_eq!(made.folder, "trip");
    assert_eq!(made.path, "projects/trip/_project.md");
    let page = fs::read_to_string(t.vault.root().join(&made.path)).unwrap();
    assert!(page.contains("\nkind: studio\n"), "{page}");
    assert!(page.contains("type: project"), "{page}");
    for rel in [
        "app/index.html",
        "app/style.css",
        "app/app.js",
        "app/manifest.json",
    ] {
        assert!(
            t.vault.root().join("projects/trip").join(rel).is_file(),
            "{rel}"
        );
    }
    assert!(k.is_studio("trip"));
    let listed = k.studios().unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].title, "Trip");
    // One commit made all of it, and it reads back with nothing wrong.
    let commit = &k.log(None, 1).unwrap()[0];
    assert!(
        commit.message.starts_with("create: Trip"),
        "{}",
        commit.message
    );
    let listing = k.studio_listing("trip").unwrap();
    assert_eq!(listing.problems, Vec::<String>::new());
    assert_eq!(k.studio_manifest("trip").unwrap().unwrap().name, "Trip");
}

#[test]
fn a_starter_that_is_not_there_makes_nothing() {
    let (t, k) = open_off();
    let err = k
        .create_studio(&Actor::Human, "Trip", Some("nope"), NOW)
        .unwrap_err()
        .to_string();
    assert!(err.contains("no starter"), "{err}");
    assert!(!t.vault.root().join("projects/trip").exists());
    assert!(k.studios().unwrap().is_empty());
}

#[test]
fn the_kind_is_fixed_for_every_kind_of_project_and_no_header_op_takes_it() {
    let (_t, k) = open_off();
    k.create_studio(&Actor::Human, "Trip", None, NOW).unwrap();
    let ordinary = k
        .create_project(&Actor::Human, "Garden", None, NOW)
        .unwrap();
    assert!(!k.is_studio("garden"));
    for page in ["projects/trip/_project.md", ordinary.path.as_str()] {
        let err = k
            .set_project_kind(&Actor::Human, page, "studio")
            .unwrap_err()
            .to_string();
        assert!(err.contains("never changes"), "{err}");
        // The header ops take a fixed list of keys, and `kind` is not on it.
        assert!(
            k.set_meta(&Actor::Human, page, "kind", Some("studio"), NOW)
                .is_err()
        );
        assert!(k.set_meta(&Actor::Human, page, "kind", None, NOW).is_err());
    }
    assert!(k.is_studio("trip"));
    assert!(!k.is_studio("garden"));
    // Nothing can be written into an ordinary project's Studio folders.
    let s = session();
    let refused = k
        .agent_run(&s, &write(&ordinary.path, "app/index.html", "x", ""), NOW)
        .unwrap_err()
        .to_string();
    assert!(refused.contains("not a Studio"), "{refused}");
}

#[test]
fn an_agent_writes_files_against_the_hash_it_read_and_one_undo_takes_the_session_back() {
    let (t, k) = open_off();
    k.create_studio(&Actor::Human, "Trip", None, NOW).unwrap();
    let page = "projects/trip/_project.md";
    let s = session();

    let made = done(
        k.agent_run(&s, &write(page, "app/extra.js", "let a = 1;\n", ""), NOW)
            .unwrap(),
    );
    assert_eq!(made["status"], "created");
    let hash = made["hash"].as_str().unwrap().to_owned();
    let saved = done(
        k.agent_run(&s, &write(page, "app/extra.js", "let a = 2;\n", &hash), NOW)
            .unwrap(),
    );
    assert_eq!(saved["status"], "saved");
    let stale = k
        .agent_run(&s, &write(page, "app/extra.js", "let a = 3;\n", &hash), NOW)
        .unwrap_err()
        .to_string();
    assert!(stale.contains("changed since it was read"), "{stale}");
    let twice = k
        .agent_run(&s, &write(page, "app/extra.js", "let a = 9;\n", ""), NOW)
        .unwrap_err()
        .to_string();
    assert!(twice.contains("already there"), "{twice}");
    // Data goes under data/, as JSON only.
    done(
        k.agent_run(&s, &write(page, "data/todo.json", "{\"a\": [1]}", ""), NOW)
            .unwrap(),
    );
    assert_eq!(
        k.studio_data_get("trip", "todo").unwrap().unwrap(),
        serde_json::json!({"a": [1]})
    );
    assert!(k.studio_data_get("trip", "nothing").unwrap().is_none());
    assert!(
        k.agent_run(&s, &write(page, "data/bad.json", "{ nope", ""), NOW)
            .is_err()
    );
    let commit = &k.log(None, 1).unwrap()[0];
    assert_eq!(commit.session.as_deref(), Some(s.id.as_str()));
    assert!(commit.author.starts_with("agent:"), "{}", commit.author);

    let undone = k.undo_session(&s.id, NOW).unwrap();
    assert_eq!(undone.conflict, None);
    assert!(!t.vault.root().join("projects/trip/app/extra.js").exists());
    assert!(!t.vault.root().join("projects/trip/data/todo.json").exists());
}

#[test]
fn what_a_studio_may_not_hold_is_refused_before_anything_is_written() {
    let (t, k) = open_off();
    k.create_studio(&Actor::Human, "Trip", None, NOW).unwrap();
    let page = "projects/trip/_project.md";
    let s = session();
    for path in [
        "../x.js",
        "app/../_project.md",
        "app/x.exe",
        "app/logo.png",
        "app/.hidden.js",
        "pages/x.md",
        "_project.md",
        "apps/x.js",
        "data/a/b.json",
        "data/Big.json",
    ] {
        assert!(
            k.agent_run(&s, &write(page, path, "x", ""), NOW).is_err(),
            "{path}"
        );
    }
    let big = "x".repeat(2 * 1024 * 1024 + 1);
    assert!(
        k.agent_run(&s, &write(page, "app/big.js", &big, ""), NOW)
            .is_err()
    );
    // A manifest that does not pass its checks is never written, and the good one is.
    let bad = k
        .agent_run(
            &s,
            &write(page, "app/manifest.json", &manifest(""), ""),
            NOW,
        )
        .unwrap_err()
        .to_string();
    assert!(
        bad.contains("already there") || bad.contains("needs a name"),
        "{bad}"
    );
    let current = k.studio_file("trip", "app/manifest.json").unwrap();
    let fine = write(page, "app/manifest.json", &manifest("Trip"), &current.hash);
    done(k.agent_run(&s, &fine, NOW).unwrap());
    assert!(!t.vault.root().join("projects/trip/app/x.exe").exists());
    assert!(!t.vault.root().join("projects/trip/x.js").exists());
}

#[test]
fn review_holds_an_agents_studio_write_and_a_locked_studio_is_closed_to_it() {
    let (t, k) = open_off();
    k.create_studio(&Actor::Human, "Trip", None, NOW).unwrap();
    let page = "projects/trip/_project.md";
    let s = session();
    set_mode(&k, AgentMode::Review, &[]);
    let held = k
        .agent_run(&s, &write(page, "app/extra.js", "let a = 1;\n", ""), NOW)
        .unwrap();
    assert!(matches!(held, Outcome::PendingReview { .. }), "{held:?}");
    assert!(!t.vault.root().join("projects/trip/app/extra.js").exists());
    // Making a Studio waits too.
    let make = AgentOp::StudioCreate {
        title: "Garden".into(),
        starter: Some("notes".into()),
        reason: None,
    };
    assert!(matches!(
        k.agent_run(&s, &make, NOW).unwrap(),
        Outcome::PendingReview { .. }
    ));
    assert!(!k.is_studio("garden"));

    set_mode(&k, AgentMode::Balanced, &[]);
    k.set_meta(&Actor::Human, page, "locked", Some("true"), NOW)
        .unwrap();
    let locked = k
        .agent_run(&s, &write(page, "app/extra.js", "let a = 1;\n", ""), NOW)
        .unwrap_err()
        .to_string();
    assert!(locked.contains("locked"), "{locked}");
}

#[test]
fn a_file_already_over_the_size_is_never_written_over_and_the_reason_is_its_own() {
    let (t, k) = open_off();
    k.create_studio(&Actor::Human, "Trip", None, NOW).unwrap();
    let page = "projects/trip/_project.md";
    // A file of 3 MB got there some other way (a sync, a person's own editor).
    let big = t.vault.root().join("projects/trip/app/big.js");
    let bytes = vec![b'a'; 3 * 1024 * 1024];
    fs::write(&big, &bytes).unwrap();
    let s = session();
    for base in ["", "0123456789abcdef"] {
        let err = k
            .agent_run(&s, &write(page, "app/big.js", "let a = 1;\n", base), NOW)
            .unwrap_err()
            .to_string();
        assert!(
            err.contains("larger than a file of a Studio may be"),
            "{base}: {err}"
        );
        assert!(
            !err.contains("changed since") && !err.contains("already there"),
            "{err}"
        );
    }
    // A person who does not mind what is there is not let replace what nobody read either.
    let err = k
        .studio_write_file(&Actor::Human, "trip", "app/big.js", b"x", None, NOW)
        .unwrap_err()
        .to_string();
    assert!(
        err.contains("larger than a file of a Studio may be"),
        "{err}"
    );
    assert_eq!(fs::read(&big).unwrap(), bytes, "the file is as it was");
}

fn data_manifest(data: bool) -> String {
    format!(
        r#"{{"name":"Trip","version":1,"bridge":1,"data":{data},"reads":[{{"project":"trip"}}]}}"#
    )
}

/// Gives the Studio `trip` the manifest above, as a person does.
fn set_manifest(k: &kasten_core::Kasten, data: bool) {
    let current = k.studio_file("trip", "app/manifest.json").unwrap();
    k.studio_write_file(
        &Actor::Human,
        "trip",
        "app/manifest.json",
        data_manifest(data).as_bytes(),
        Some(&current.hash),
        NOW,
    )
    .unwrap();
}

#[test]
fn a_studios_own_data_is_kept_at_once_in_review_and_each_save_goes_over_the_last() {
    let (t, k) = open_off();
    k.create_studio(&Actor::Human, "Trip", None, NOW).unwrap();
    set_manifest(&k, true);
    set_mode(&k, AgentMode::Review, &[]);
    let s = session();
    let first = k
        .studio_data_set(&s, "trip", "todo", &serde_json::json!({"n": 1}), NOW)
        .unwrap();
    assert!(first.created && first.changed);
    // A second save does not wait on the first and is not made against a stale hash.
    let second = k
        .studio_data_set(&s, "trip", "todo", &serde_json::json!({"n": 2}), NOW)
        .unwrap();
    assert!(second.changed && !second.created);
    assert_eq!(
        k.studio_data_get("trip", "todo").unwrap().unwrap(),
        serde_json::json!({"n": 2})
    );
    // It is a commit of the session, so Undo takes it back.
    let commit = &k.log(None, 1).unwrap()[0];
    assert_eq!(commit.session.as_deref(), Some(s.id.as_str()));
    k.undo_session(&s.id, NOW).unwrap();
    assert!(!t.vault.root().join("projects/trip/data/todo.json").exists());
}

#[test]
fn a_studios_data_keeps_the_manifest_the_lock_and_the_path_rules() {
    let (t, k) = open_off();
    k.create_studio(&Actor::Human, "Trip", None, NOW).unwrap();
    let s = session();
    let value = serde_json::json!({"n": 1});
    // The manifest does not say "data": true.
    set_manifest(&k, false);
    let no_data = k
        .studio_data_set(&s, "trip", "todo", &value, NOW)
        .unwrap_err()
        .to_string();
    assert!(no_data.contains("\"data\": true"), "{no_data}");
    set_manifest(&k, true);
    // A key that is not a data key, and a value that is too big.
    assert!(k.studio_data_set(&s, "trip", "../x", &value, NOW).is_err());
    let big = serde_json::json!("x".repeat(300 * 1024));
    assert!(k.studio_data_set(&s, "trip", "big", &big, NOW).is_err());
    // A folder that is no Studio.
    assert!(
        k.studio_data_set(&session(), "nothere", "todo", &value, NOW)
            .is_err()
    );
    // A locked Studio is closed to it.
    k.set_meta(
        &Actor::Human,
        "projects/trip/_project.md",
        "locked",
        Some("true"),
        NOW,
    )
    .unwrap();
    let locked = k
        .studio_data_set(&s, "trip", "todo", &value, NOW)
        .unwrap_err()
        .to_string();
    assert!(locked.contains("locked"), "{locked}");
    assert!(!t.vault.root().join("projects/trip/data/todo.json").exists());
}

#[test]
fn an_agent_makes_a_studio_in_balanced_mode_and_a_person_can_write_a_file_too() {
    let (t, k) = open_off();
    let s = session();
    let make = AgentOp::StudioCreate {
        title: "Garden".into(),
        starter: Some("notes".into()),
        reason: None,
    };
    let made = done(k.agent_run(&s, &make, NOW).unwrap());
    assert_eq!(made["folder"], "garden");
    assert!(k.is_studio("garden"));
    // A person writes a file by hand; an agent cannot use that door.
    let written = k
        .studio_write_file(
            &Actor::Human,
            "garden",
            "app/more.css",
            b"a { }",
            Some(""),
            NOW,
        )
        .unwrap();
    assert!(written.created && written.changed);
    assert!(
        k.studio_write_file(&s.actor(), "garden", "app/more.css", b"b { }", None, NOW)
            .is_err()
    );
    // The code a person allows is every served file, by path.
    let code = k.studio_code("garden").unwrap();
    let names: Vec<&str> = code.iter().map(|(rel, _)| rel.as_str()).collect();
    assert_eq!(
        names,
        [
            "app/app.js",
            "app/index.html",
            "app/manifest.json",
            "app/more.css",
            "app/style.css"
        ]
    );
    assert!(
        t.vault
            .root()
            .join("projects/garden/app/more.css")
            .is_file()
    );
}
