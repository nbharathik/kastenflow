//! A page written as plain files (by an agent with file tools of its own, a
//! sync tool or a script) has no maker the app can vouch for: until its first
//! commit is made, and after it as the `external` kind, it waits for "Allow to
//! run" in every mode but Autonomous. A page a person makes in the app is the
//! person's, as ever.

use std::fs;

use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten, Kind, NewNote};

use super::trust::data;
use super::{Smart, files, set_mode, smart};
use crate::smart::settings;
use crate::smart::trust::{Trust, may_open, trust};

/// Writes a smart page the way a program does, with `std::fs` and no op: the
/// page's text (a copy of the fixture page's, with an id of its own) and its
/// folder. The index is told, nothing is committed. Gives the page's path.
fn write_outside(s: &Smart, name: &str, id: &str) -> String {
    let k = s.k();
    let text = k.read(&s.path).unwrap().text.replace(&s.id, id);
    let path = std::path::Path::new(&s.path)
        .with_file_name(format!("{name}.md"))
        .to_string_lossy()
        .replace('\\', "/");
    fs::write(k.root().join(&path), text).unwrap();
    let folder = k
        .root()
        .join(kasten_core::smart::sidecar_dir(&path).unwrap());
    for (rel, bytes) in files() {
        let target = folder.join(rel);
        fs::create_dir_all(target.parent().unwrap()).unwrap();
        fs::write(target, bytes).unwrap();
    }
    k.reindex().unwrap();
    path
}

fn trust_of(k: &Kasten, path: &str, dir: &std::path::Path) -> Trust {
    trust(k, &k.read(path).unwrap(), Some(dir), Instant::now())
}

#[test]
fn a_page_written_as_files_waits_once_its_external_commit_is_made() {
    let s = smart();
    let k = s.k();
    let path = write_outside(&s, "written-outside", "01OUTSIDE00000000000000AA");
    assert!(k.commit_external().unwrap().is_some());
    let first = k.first_commit(&path).unwrap().unwrap();
    assert!(first.summary.starts_with("external:"), "{}", first.summary);
    assert!(!first.agent);

    let dir = data("outside-external");
    let t = trust_of(k, &path, &dir);
    assert!(t.needs_allow && t.unknown_maker && !t.allowed, "{t:?}");
    assert!(t.written_outside && !t.vault_blocked, "{t:?}");
    assert_eq!(t.made_by, None);
    let note = k.read(&path).unwrap();
    let refused = may_open(k, &note, Some(&dir), Instant::now()).unwrap_err();
    assert!(refused.contains("Allow"), "{refused}");
    assert!(refused.contains("outside KastenFlow"), "{refused}");

    // A person's click, kept by the page's id: it runs, and the other pages are as they were.
    settings::set_allowed(&dir, note.meta.id.as_deref().unwrap()).unwrap();
    let t = trust_of(k, &path, &dir);
    assert!(
        !t.needs_allow && !t.unknown_maker && !t.written_outside && t.allowed,
        "{t:?}"
    );
    assert!(may_open(k, &note, Some(&dir), Instant::now()).is_ok());
    assert!(!trust_of(k, &s.path, &dir).needs_allow);
}

#[test]
fn a_page_written_as_files_waits_before_any_commit_is_made() {
    let s = smart();
    let k = s.k();
    let path = write_outside(&s, "not-yet-committed", "01OUTSIDE00000000000000BB");
    assert!(k.first_commit(&path).unwrap().is_none());
    let dir = data("outside-none");
    let t = trust_of(k, &path, &dir);
    assert!(t.needs_allow && t.unknown_maker, "{t:?}");
    let note = k.read(&path).unwrap();
    assert!(may_open(k, &note, Some(&dir), Instant::now()).is_err());
    // Nothing was kept from that answer: once the commit is made it is the external page's all the same.
    assert!(k.commit_external().unwrap().is_some());
    assert!(trust_of(k, &path, &dir).needs_allow);
}

#[test]
fn a_page_a_person_made_through_the_app_is_not_held() {
    let s = smart();
    let k = s.k();
    let dir = data("outside-person");
    // Committed (the app's own human commit)...
    assert!(!trust_of(k, &s.path, &dir).needs_allow);
    // ...and made a moment ago, its commit still waiting for the quiet spell.
    let now = Instant::now();
    let page = k
        .create(
            &Actor::Human,
            &NewNote {
                kind: Kind::Page,
                title: "Just now".to_owned(),
                date: "2026-10-10".to_owned(),
                project: None,
                parent: None,
                template: None,
                icon: None,
            },
            now,
        )
        .unwrap();
    k.set_meta(&Actor::Human, &page.meta.path, "layout", Some("smart"), now)
        .unwrap();
    let t = trust_of(k, &page.meta.path, &dir);
    assert!(!t.needs_allow && !t.unknown_maker, "{t:?}");
    k.commit_edits().unwrap();
    assert!(!trust_of(k, &page.meta.path, &dir).needs_allow);
}

#[test]
fn only_autonomous_mode_runs_a_page_written_as_files_unasked() {
    let s = smart();
    let k = s.k();
    let path = write_outside(&s, "by-mode", "01OUTSIDE00000000000000CC");
    k.commit_external().unwrap();
    let dir = data("outside-modes");
    for mode in [AgentMode::Review, AgentMode::Balanced] {
        set_mode(k, mode, &[]);
        assert!(trust_of(k, &path, &dir).needs_allow, "{mode:?}");
    }
    set_mode(k, AgentMode::Autonomous, &[]);
    let t = trust_of(k, &path, &dir);
    assert!(
        !t.needs_allow && !t.unknown_maker && !t.written_outside,
        "{t:?}"
    );
}
