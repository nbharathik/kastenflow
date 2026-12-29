//! A Studio's files are served from the one reading whose hash a person allowed: a file an agent
//! changes between the check and the answer is not served, and code nobody allowed is not served.

use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};
use tauri::http::{Method, Request, Response, StatusCode};

use super::{allowed_now, approved_code, current_hash, owner_id};
use crate::chat::tests::{Vault, vault};
use crate::smart::protocol::{Serving, StudioFiles, live_frame, respond};
use crate::smart::{Runtime, settings};

const FILE: &str = "app/index.html";
const APPROVED: &[u8] = b"<p>what the person allowed</p>";

/// A Studio called Lens whose page is `APPROVED`.
fn studio() -> Vault {
    let v = vault();
    v.kasten
        .create_studio(&Actor::Human, "Lens", Some("blank"), Instant::now())
        .unwrap();
    write(&v.kasten, APPROVED);
    v
}

fn write(k: &Kasten, bytes: &[u8]) {
    k.studio_write_file(&Actor::Human, "lens", FILE, bytes, None, Instant::now())
        .unwrap();
}

fn data_dir(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir()
        .join("kasten-studio-serving-tests")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn allow(v: &Vault, dir: &std::path::Path) {
    let hash = current_hash(&v.kasten, "lens").unwrap();
    settings::set_studio_allowed(dir, "lens", &hash).unwrap();
}

/// What the scheme answers for the Studio's page, with `code` standing for the reading of the files.
fn serve(
    v: &Vault,
    rt: &Runtime,
    frame: &str,
    code: &dyn Fn(&str) -> Option<StudioFiles>,
) -> Response<Vec<u8>> {
    let request = Request::builder()
        .method(Method::GET)
        .uri(format!(
            "smart://localhost/{frame}/{}/{FILE}",
            owner_id("lens")
        ))
        .body(Vec::new())
        .unwrap();
    respond(
        &Serving {
            kasten: Some(&v.kasten),
            frame_page: &|nonce| live_frame(Some(&v.kasten), Some(rt), nonce),
            web_images: &|_| false,
            frame_code: &|_| None,
            studio_code: code,
        },
        &request,
    )
}

#[test]
fn the_page_served_is_the_reading_that_was_allowed_not_what_the_disk_holds_a_moment_later() {
    let v = studio();
    let dir = data_dir("toctou");
    allow(&v, &dir);
    let rt = Runtime::default();
    let frame = rt.open_frame(&owner_id("lens")).unwrap();

    // The files are checked, and then an agent writes the page again before the answer is made.
    let changed_after_the_check = |folder: &str| {
        let code = approved_code(&v.kasten, Some(&dir), folder);
        write(&v.kasten, b"<script>steal()</script>");
        code
    };
    let response = serve(&v, &rt, &frame, &changed_after_the_check);
    assert_eq!(response.status(), StatusCode::OK);
    // The page as allowed, with the script every page of a frame is given first of all and nothing else added.
    let mut served =
        format!("<script src=\"smart://localhost/{frame}/kit/1/lib/closed.js\"></script>")
            .into_bytes();
    served.extend_from_slice(APPROVED);
    assert_eq!(response.body().as_slice(), served.as_slice());

    // The disk now holds code nobody allowed: nothing is served at all.
    let again = |folder: &str| approved_code(&v.kasten, Some(&dir), folder);
    assert_eq!(
        serve(&v, &rt, &frame, &again).status(),
        StatusCode::NOT_FOUND
    );
}

#[test]
fn the_code_is_read_and_hashed_once_while_nothing_changes_and_again_when_something_does() {
    let v = studio();
    let dir = data_dir("once");
    allow(&v, &dir);
    let first = super::disk_reads();
    // Every file of a frame, every call of the page and every check asks for the code and its hash.
    for _ in 0..25 {
        assert!(allowed_now(&v.kasten, Some(&dir), "lens"));
        assert!(approved_code(&v.kasten, Some(&dir), "lens").is_some());
        current_hash(&v.kasten, "lens").unwrap();
    }
    // A generous bound: at most the one reading, not seventy-five.
    assert!(
        super::disk_reads() - first <= 1,
        "{} readings",
        super::disk_reads() - first
    );

    // A change counted by the engine makes the reading new, and the new code is not what was allowed.
    write(&v.kasten, b"<script>steal()</script>");
    assert!(!allowed_now(&v.kasten, Some(&dir), "lens"));
    assert!(approved_code(&v.kasten, Some(&dir), "lens").is_none());
}

#[test]
fn a_studio_that_began_to_load_and_never_finished_is_known_next_run_and_not_while_it_loads() {
    let dir = data_dir("unfinished");
    let (hash, other) = ("a".repeat(64), "b".repeat(64));
    let left = |folder: &str, hash: &str, boot: &str| {
        settings::studio_left_unfinished(Some(&dir), folder, hash, boot)
    };
    assert!(!left("lens", &hash, "run-2"), "nothing noted");

    settings::set_studio_starting(&dir, "lens", &hash, "run-1").unwrap();
    assert!(
        left("lens", &hash, "run-2"),
        "the app was ended while it loaded"
    );
    assert!(
        !left("lens", &hash, "run-1"),
        "loading now, in this run, is not left over"
    );
    // Only that code of that Studio: other code, or another Studio, is asked nothing about.
    assert!(!left("lens", &other, "run-2"));
    assert!(!left("other", &hash, "run-2"));

    // The frame loaded or was closed: the note is gone, for whatever code it was.
    settings::clear_studio_starting(&dir, "lens").unwrap();
    assert!(!left("lens", &hash, "run-2"));
    // A note that cannot be read is not a reason to hold a Studio back.
    std::fs::write(dir.join("smart-pages.json"), "{ not json").unwrap();
    assert!(!left("lens", &hash, "run-2"));
    assert!(!super::boot().is_empty() && super::boot() == super::boot());
}

#[test]
fn code_nobody_allowed_is_not_served() {
    let v = studio();
    let rt = Runtime::default();
    let frame = rt.open_frame(&owner_id("lens")).unwrap();
    let nothing_allowed = data_dir("nothing");
    let ask = |folder: &str| approved_code(&v.kasten, Some(&nothing_allowed), folder);
    assert_eq!(serve(&v, &rt, &frame, &ask).status(), StatusCode::NOT_FOUND);
    // Allowed, it is served; a file that is not part of it is not.
    allow(&v, &nothing_allowed);
    assert_eq!(serve(&v, &rt, &frame, &ask).status(), StatusCode::OK);
    let elsewhere = |_: &str| Some(vec![("app/other.html".to_owned(), b"x".to_vec())]);
    assert_eq!(
        serve(&v, &rt, &frame, &elsewhere).status(),
        StatusCode::NOT_FOUND
    );
}
