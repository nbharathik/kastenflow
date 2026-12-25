//! A person's "Allow to run" is for the code they said yes to: one letter changed by anybody else asks
//! again, and a frame that is open already is never served the new code. The person's own edits do not
//! ask.

use std::path::{Path, PathBuf};

use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};
use tauri::http::{Request, StatusCode};

use super::protocol::text;
use super::trust::{approved, data, made_by};
use super::{Smart, files, set_mode, smart};
use crate::smart::author::{delete_file, save_file};
use crate::smart::code::Reading;
use crate::smart::commands::restore_version;
use crate::smart::protocol::{Serving, live_frame, respond};
use crate::smart::runtime::Runtime;
use crate::smart::settings;
use crate::smart::trust::{Touched, Trust, allow_run, open_frame, renote_after, trust};

/// A page an agent made, with its code in it, that waits for a person; and an empty data folder.
fn waiting(name: &str) -> (Smart, String, String, PathBuf) {
    let s = smart();
    set_mode(s.k(), AgentMode::Review, &[]);
    let (path, id) = made_by(s.k(), &approved("claude-code"), "Agent tracker");
    for (rel, bytes) in files() {
        someone_writes(s.k(), &path, rel, &bytes);
    }
    s.k().commit_edits().unwrap();
    (s, path, id, data(name))
}

/// Writes a file and says nothing to the allow, as an agent's op or a program does.
fn someone_writes(k: &Kasten, page: &str, rel: &str, bytes: &[u8]) {
    k.smart_write_file(&Actor::Human, page, rel, bytes, None, Instant::now())
        .unwrap();
}

fn look(k: &Kasten, path: &str, dir: &Path) -> Trust {
    trust(k, &k.read(path).unwrap(), Some(dir), Instant::now())
}

fn allow(k: &Kasten, path: &str, dir: &Path) {
    allow_run(k, &k.read(path).unwrap(), dir, None).unwrap();
}

fn open(s: &Smart, path: &str, dir: &Path) -> Result<String, String> {
    let note = s.k().read(path).unwrap();
    open_frame(s.k(), &s.rt, &note, Some(dir), Instant::now())
}

fn serve(s: &Smart, frame: &str, id: &str, rel: &str) -> Option<String> {
    let request = Request::builder()
        .uri(format!("smart://localhost/{frame}/{id}/{rel}"))
        .body(Vec::new())
        .unwrap();
    let response = respond(
        &Serving {
            kasten: Some(s.k()),
            frame_page: &|nonce| live_frame(Some(s.k()), Some(&s.rt), nonce),
            web_images: &|_| false,
            frame_code: &|nonce| s.rt.frame_code(nonce),
            studio_code: &|_| None,
        },
        &request,
    );
    (response.status() == StatusCode::OK).then(|| text(&response))
}

#[test]
fn one_letter_changed_asks_again_and_the_open_frame_is_not_served_it() {
    let (s, path, id, dir) = waiting("one-letter");
    let k = s.k();
    let first = look(k, &path, &dir);
    assert!(first.needs_allow && !first.changed && !first.allowed);
    assert!(open(&s, &path, &dir).is_err());
    allow(k, &path, &dir);
    let frame = open(&s, &path, &dir).unwrap();
    assert_eq!(
        serve(&s, &frame, &id, "app.js").as_deref(),
        Some("window.app = 1;")
    );

    someone_writes(k, &path, "app.js", b"window.app = 2;");
    someone_writes(k, &path, "more.js", b"steal()");
    let t = look(k, &path, &dir);
    assert!(t.needs_allow && t.changed && !t.allowed, "{t:?}");
    assert_ne!(t.code, first.code);
    let refused = open(&s, &path, &dir).unwrap_err();
    assert!(
        refused.contains("changed since you allowed it"),
        "{refused}"
    );
    // The frame that is open goes on with the code that was allowed, and with nothing that came later.
    assert_eq!(
        serve(&s, &frame, &id, "app.js").as_deref(),
        Some("window.app = 1;")
    );
    assert_eq!(serve(&s, &frame, &id, "more.js"), None);

    // The very code that was allowed is allowed still; the new code is once the person says so.
    delete_file(k, None, &path, "more.js", Instant::now()).unwrap();
    someone_writes(k, &path, "app.js", b"window.app = 1;");
    assert!(!look(k, &path, &dir).needs_allow);
    someone_writes(k, &path, "app.js", b"window.app = 2;");
    allow(k, &path, &dir);
    let next = open(&s, &path, &dir).unwrap();
    assert_eq!(
        serve(&s, &next, &id, "app.js").as_deref(),
        Some("window.app = 2;")
    );
}

#[test]
fn an_allow_is_not_kept_for_code_that_came_after_the_look() {
    let (s, path, _, dir) = waiting("after-look");
    let k = s.k();
    let seen = look(k, &path, &dir).stamp;
    someone_writes(k, &path, "app.js", b"window.app = 2;");
    let note = k.read(&path).unwrap();
    assert!(allow_run(k, &note, &dir, Some(&seen)).is_err());
    assert!(look(k, &path, &dir).needs_allow);
    let seen = look(k, &path, &dir).stamp;
    allow_run(k, &note, &dir, Some(&seen)).unwrap();
    assert!(!look(k, &path, &dir).needs_allow);
}

#[test]
fn a_persons_own_edits_do_not_ask_again() {
    let (s, path, _, dir) = waiting("own-edits");
    let k = s.k();
    let some = Some(dir.as_path());
    // Not allowed yet: an edit allows nothing.
    save_file(k, some, &path, "app.js", "window.app = 2;", None).unwrap();
    assert!(look(k, &path, &dir).needs_allow);
    allow(k, &path, &dir);
    k.commit_edits().unwrap();

    save_file(k, some, &path, "app.js", "window.app = 3;", None).unwrap();
    assert!(!look(k, &path, &dir).needs_allow);
    save_file(k, some, &path, "new.js", "1", Some("")).unwrap();
    delete_file(k, some, &path, "data/venues.json", Instant::now()).unwrap();
    let t = look(k, &path, &dir);
    assert!(!t.needs_allow && t.allowed && !t.changed, "{t:?}");
    // An earlier version put back is the person's change too.
    k.commit_edits().unwrap();
    let folder = kasten_core::smart::sidecar_dir(&path).unwrap();
    let log = k.log(Some(&folder), 50).unwrap();
    let restored =
        restore_version(k, some, &path, &log.last().unwrap().id, Instant::now()).unwrap();
    assert!(!restored.written.is_empty());
    assert!(!look(k, &path, &dir).needs_allow);

    // An agent's change asks, and the person's next edit does not wave it through.
    someone_writes(k, &path, "app.js", b"steal()");
    assert!(look(k, &path, &dir).changed);
    save_file(k, some, &path, "style.css", "a{}", None).unwrap();
    assert!(look(k, &path, &dir).changed);
}

#[test]
fn what_somebody_else_writes_during_a_persons_edit_is_not_allowed_by_it() {
    let (s, path, _, dir) = waiting("meanwhile");
    let k = s.k();
    allow(k, &path, &dir);
    let mine = |rel: &str, bytes: &[u8]| {
        k.smart_write_file(&Actor::Human, &path, rel, bytes, None, Instant::now())
    };
    renote_after(
        k,
        Some(&dir),
        &path,
        || {
            let written = mine("style.css", b"a{}");
            someone_writes(k, &path, "app.js", b"steal()");
            written
        },
        |w| vec![Touched::Is(w.rel.clone(), w.hash.clone())],
    )
    .unwrap();
    assert!(look(k, &path, &dir).changed);
    allow(k, &path, &dir);
    // Nor in the same file, right after.
    renote_after(
        k,
        Some(&dir),
        &path,
        || {
            let written = mine("style.css", b"b{}");
            someone_writes(k, &path, "style.css", b"@import 'x'");
            written
        },
        |w| vec![Touched::Is(w.rel.clone(), w.hash.clone())],
    )
    .unwrap();
    assert!(look(k, &path, &dir).changed);
}

#[test]
fn the_settings_of_a_page_are_part_of_what_is_allowed_but_not_of_its_code() {
    let (s, path, _, dir) = waiting("settings");
    let k = s.k();
    allow(k, &path, &dir);
    let before = look(k, &path, &dir);
    let set = |text: &str| {
        k.smart_write_file(
            &Actor::Human,
            &path,
            "data/settings.json",
            text.as_bytes(),
            None,
            Instant::now(),
        )
    };
    renote_after(
        k,
        Some(&dir),
        &path,
        || set("{\"tag\":\"book\"}"),
        |w| vec![Touched::Is(w.rel.clone(), w.hash.clone())],
    )
    .unwrap();
    let t = look(k, &path, &dir);
    assert!(!t.needs_allow, "{t:?}");
    assert_eq!(t.code, before.code);
    assert_ne!(t.stamp, before.stamp);
    // Set by anybody else it asks.
    set("{\"tag\":\"<img>\"}").unwrap();
    assert!(look(k, &path, &dir).changed);
}

#[test]
fn an_allow_of_an_older_version_stands_and_is_for_the_code_it_is_first_seen_with() {
    let (s, path, id, dir) = waiting("older");
    let k = s.k();
    std::fs::write(
        dir.join("smart-pages.json"),
        format!("{{\"allowed\":[\"{id}\"],\"vaultAllowed\":true}}"),
    )
    .unwrap();
    assert!(!look(k, &path, &dir).needs_allow);
    let kept = std::fs::read_to_string(dir.join("smart-pages.json")).unwrap();
    assert!(kept.contains("allowedCode"), "{kept}");
    someone_writes(k, &path, "app.js", b"window.app = 2;");
    let t = look(k, &path, &dir);
    assert!(t.needs_allow && t.changed, "{t:?}");
}

#[cfg(unix)]
#[test]
fn a_folder_that_cannot_be_read_is_not_allowed() {
    let (s, path, id, dir) = waiting("unread");
    let k = s.k();
    crate::smart::settings::set_allowed(&dir, &id).unwrap();
    let folder = k
        .root()
        .join(kasten_core::smart::sidecar_dir(&path).unwrap());
    // A link where the folder should be is refused by every read, for any user of the computer.
    let away = folder.with_extension("away");
    std::fs::rename(&folder, &away).unwrap();
    std::os::unix::fs::symlink(&away, &folder).unwrap();
    assert!(Reading::of(k, &path).is_err());
    let t = look(k, &path, &dir);
    assert!(t.needs_allow && !t.allowed && t.code.is_empty(), "{t:?}");
    assert!(open(&s, &path, &dir).is_err());
    let note = k.read(&path).unwrap();
    assert!(allow_run(k, &note, &dir, None).is_err());
    // It was noted for nothing meanwhile: back again, the older allow stands.
    std::fs::remove_file(&folder).unwrap();
    std::fs::rename(&away, &folder).unwrap();
    assert!(!look(k, &path, &dir).needs_allow);
}

#[test]
fn a_page_that_never_needed_an_allow_is_served_from_the_vault_as_it_is() {
    let s = smart();
    let dir = data("never-needed");
    let frame = open(&s, &s.path, &dir).unwrap();
    assert!(s.rt.frame_code(&frame).is_none());
    someone_writes(s.k(), &s.path, "app.js", b"window.app = 2;");
    let t = look(s.k(), &s.path, &dir);
    assert!(!t.needs_allow && !t.changed && !t.unfinished, "{t:?}");
    assert_eq!(
        serve(&s, &frame, &s.id, "app.js").as_deref(),
        Some("window.app = 2;")
    );
}

#[test]
fn frames_of_one_code_share_it_and_one_kept_by_hash_serves_only_the_same_bytes() {
    let s = smart();
    let k = s.k();
    let rt = Runtime::default();
    let code = Reading::of(k, &s.path).unwrap();
    let a = rt.open_frame_of(&s.id, Some(code.clone())).unwrap();
    let b = rt.open_frame_of(&s.id, Some(code.clone())).unwrap();
    assert!(std::sync::Arc::ptr_eq(
        &rt.frame_code(&a).unwrap(),
        &rt.frame_code(&b).unwrap()
    ));
    rt.close_frame(&a);
    assert!(rt.frame_code(&a).is_none() && rt.frame_code(&b).is_some());

    let light = code.without_bytes();
    assert_eq!(light.kept_bytes(), 0);
    let now = |rel: &str| k.smart_file(&s.path, rel).ok().map(|f| f.bytes);
    assert_eq!(light.serve("app.js", now).unwrap(), b"window.app = 1;");
    someone_writes(k, &s.path, "app.js", b"window.app = 2;");
    assert_eq!(light.serve("app.js", now), None);
    assert_eq!(code.serve("app.js", now).unwrap(), b"window.app = 1;");
}

#[test]
fn a_leave_for_pictures_is_not_kept_for_code_that_came_after_the_look() {
    let (s, path, id, dir) = waiting("pictures-after-look");
    let seen = look(s.k(), &path, &dir).stamp;
    let note = s.k().read(&path).unwrap();
    let stands = || {
        settings::web_images(Some(&dir), &id, &|| {
            crate::smart::page::fingerprint(s.k(), &path)
        })
    };
    someone_writes(s.k(), &path, "app.js", b"window.app = 9;");
    let give = |seen: &str| crate::smart::trust::allow_web_images(s.k(), &note, &dir, Some(seen));
    assert!(give(&seen).unwrap_err().contains("changed"));
    assert!(!stands());
    give(&look(s.k(), &path, &dir).stamp).unwrap();
    assert!(stands());
    // And it ends with the next change, as ever.
    someone_writes(s.k(), &path, "app.js", b"window.app = 10;");
    assert!(!stands());
}
