//! A person's change of a page's setting from the window: the page they
//! allowed keeps running and keeps its leave for web pictures. And the reads
//! the index narrows still ask the reader's grant for every note.

use kasten_core::Instant;
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::smart::QuerySpec;
use serde_json::{Value, json};

use super::trust::{approved, data, made_by};
use super::{files, set_mode, smart};
use crate::smart::page::fingerprint;
use crate::smart::page_settings::set;
use crate::smart::trust::{allow_run, set_pictures, trust};
use crate::smart::{reads, settings};

const YAML: &[u8] =
    b"title: Tracker\nsettings:\n  - { key: tag, label: Notes tagged, type: tag, default: book }\n";

#[test]
fn a_changed_setting_does_not_make_an_allowed_page_ask_or_lose_its_web_pictures() {
    let s = smart();
    let k = s.k();
    let now = Instant::now();
    set_mode(k, AgentMode::Review, &[]);
    let (path, id) = made_by(k, &approved("claude-code"), "Agent tracker");
    for (rel, bytes) in files() {
        k.smart_write_file(&Actor::Human, &path, rel, &bytes, None, now)
            .unwrap();
    }
    k.smart_write_file(&Actor::Human, &path, "smart.yaml", YAML, None, now)
        .unwrap();
    k.commit_edits().unwrap();
    let dir = data("page-settings");
    allow_run(k, &k.read(&path).unwrap(), &dir, None).unwrap();
    settings::set_web_images(&dir, &id, true, &fingerprint(k, &path)).unwrap();
    let waits = || trust(k, &k.read(&path).unwrap(), Some(&dir), now).needs_allow;
    let pictures = || settings::web_images(Some(&dir), &id, &|| fingerprint(k, &path));

    let list = set(k, Some(&dir), &path, "tag", Some(&json!("#paper")), now).unwrap();
    assert_eq!(
        serde_json::to_value(&list).unwrap(),
        json!([{"key": "tag", "label": "Notes tagged", "type": "tag", "options": [], "min": null, "max": null, "default": "book", "value": "paper"}])
    );
    assert!(!waits());
    assert!(pictures());
    // A refused value changes neither, and the leave is still for these files only.
    assert!(set(k, Some(&dir), &path, "tag", Some(&json!(3)), now).is_err());
    assert!(!waits() && pictures());
    k.smart_write_file(&Actor::Human, &path, "app.js", b"other()", None, now)
        .unwrap();
    set(k, Some(&dir), &path, "tag", Some(&json!("idea")), now).unwrap();
    assert!(waits());
    assert!(!pictures());

    // A leave is for the code that was looked at, not for what came in its place meanwhile.
    let seen = crate::smart::code::Reading::of(k, &path).unwrap().stamp;
    k.smart_write_file(&Actor::Human, &path, "app.js", b"another()", None, now)
        .unwrap();
    assert!(set_pictures(k, &dir, &path, true, Some(&seen)).is_err());
    assert!(!pictures());
    let seen = crate::smart::code::Reading::of(k, &path).unwrap().stamp;
    set_pictures(k, &dir, &path, true, Some(&seen)).unwrap();
    assert!(pictures());
    set_pictures(k, &dir, &path, false, Some("old")).unwrap();
    assert!(!pictures());
}

#[test]
fn a_reader_with_a_grant_is_asked_about_every_note_it_gets() {
    let s = smart();
    let k = s.k();
    let paths = |rows: &Value| -> Vec<String> {
        let rows = rows.as_array().unwrap().iter();
        rows.map(|r| r["path"].as_str().unwrap().to_owned())
            .collect()
    };
    let mut spec = QuerySpec::for_tag("paper");
    let all = paths(&reads::query(k, &spec).unwrap());
    let last = all.last().unwrap().clone();
    assert!(all.len() > 1);
    // The limit is counted among the granted notes.
    spec.limit = Some(1);
    let some = reads::query_in(k, &spec, &|path| path == last).unwrap();
    assert_eq!(paths(&some), [last]);
    let none = reads::query_in(k, &spec, &|_| false).unwrap();
    assert!(paths(&none).is_empty());

    let tasks = paths(&reads::tasks(k, None, None, None).unwrap());
    let held = tasks[0].clone();
    let rest = paths(&reads::tasks_in(k, None, None, None, &|path| path != held).unwrap());
    let want: Vec<String> = tasks.into_iter().filter(|path| *path != held).collect();
    assert_eq!(rest, want);
}
