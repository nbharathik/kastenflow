//! A command is answered only when the call came from the app's own page. A
//! sandboxed frame (a smart page's) lives inside the main web view, so the
//! web view's label and address say nothing about it; the `Origin` the web
//! view sends with the call does: a sandboxed frame's is `null`.

use tauri::http::{HeaderMap, HeaderValue, header};

use super::caller::{caller_allowed, origin_of_call};
use super::{CAPTURE_COMMANDS, PRESENTER_COMMANDS, may_call};

/// The origin the app's own page sends with a call on this system, and the one `tauri dev` serves it from.
fn own_origins() -> Vec<&'static str> {
    let own = if cfg!(windows) {
        "http://tauri.localhost"
    } else {
        "tauri://localhost"
    };
    // Tests build like `tauri dev`, which serves the window from Vite.
    vec![own, "http://localhost:1420"]
}

#[test]
fn the_main_window_is_answered_for_the_apps_own_origin() {
    for origin in own_origins() {
        for command in [
            "list_notes",
            "smart_allow_run",
            "empty_trash",
            "open_presenter",
        ] {
            assert!(
                caller_allowed("main", Some(origin), command),
                "{origin} {command}"
            );
        }
    }
}

#[test]
fn a_call_from_a_frame_or_a_foreign_origin_is_refused_in_every_window() {
    let foreign = [
        // A sandboxed frame has no origin of its own.
        "null",
        // The smart scheme, in both of its forms.
        "smart://localhost",
        "http://smart.localhost",
        "https://smart.localhost",
        // The app's other schemes and look-alikes of its own address.
        "http://ipc.localhost",
        "ipc://localhost",
        "http://diagrams.localhost",
        "diagrams://localhost",
        "http://asset.localhost",
        "http://tauri.localhost.evil.example",
        "http://evil.example/tauri.localhost",
        "http://user@tauri.localhost",
        "http://tauri.localhost:8080",
        "tauri://localhost:9000",
        "tauri://elsewhere",
        "http://localhost:8080",
        "http://127.0.0.1",
        "https://example.com",
        "file://",
        "blob:null/1234",
        "data:text/html,hi",
        "about:blank",
        "",
        " ",
        "unreadable",
        "multiple",
    ];
    for origin in foreign {
        assert!(
            !caller_allowed("main", Some(origin), "smart_allow_run"),
            "{origin:?}"
        );
        assert!(
            !caller_allowed("main", Some(origin), "list_notes"),
            "{origin:?}"
        );
        for command in CAPTURE_COMMANDS {
            assert!(
                !caller_allowed("capture", Some(origin), command),
                "{origin:?} {command}"
            );
        }
        for command in PRESENTER_COMMANDS {
            assert!(
                !caller_allowed("presenter", Some(origin), command),
                "{origin:?} {command}"
            );
        }
    }
}

#[test]
fn the_rules_of_each_window_are_unchanged() {
    for origin in own_origins() {
        for command in CAPTURE_COMMANDS {
            assert!(
                caller_allowed("capture", Some(origin), command),
                "{command}"
            );
        }
        for command in PRESENTER_COMMANDS {
            assert!(
                caller_allowed("presenter", Some(origin), command),
                "{command}"
            );
        }
        for (window, command) in [
            ("capture", "empty_trash"),
            ("capture", "read_note"),
            ("presenter", "clear_rehearsals"),
            ("presenter", "allow_embeds"),
            ("somewhere-else", "list_notes"),
            ("web-1", "list_notes"),
            ("smart", "smart_allow_run"),
        ] {
            assert!(
                !caller_allowed(window, Some(origin), command),
                "{window} {command}"
            );
        }
    }
    // With no origin to read, the window's own rules decide, as they did.
    for (window, command) in [
        ("main", "list_notes"),
        ("capture", "capture_done"),
        ("capture", "empty_trash"),
        ("presenter", "presenter_post"),
        ("presenter", "open_presenter"),
        ("web-1", "list_notes"),
    ] {
        assert_eq!(
            caller_allowed(window, None, command),
            may_call(window, command),
            "{window} {command}"
        );
    }
}

#[test]
fn the_origin_is_read_from_the_one_header_the_web_view_sent() {
    let mut headers = HeaderMap::new();
    assert_eq!(origin_of_call(&headers), None);
    headers.insert(header::ORIGIN, HeaderValue::from_static("null"));
    assert_eq!(origin_of_call(&headers).as_deref(), Some("null"));
    headers.insert(
        header::ORIGIN,
        HeaderValue::from_static("http://smart.localhost"),
    );
    assert_eq!(
        origin_of_call(&headers).as_deref(),
        Some("http://smart.localhost")
    );
    // Two of them, or one that is not text, are no origin the app's own page would send.
    headers.append(
        header::ORIGIN,
        HeaderValue::from_static("http://tauri.localhost"),
    );
    let doubled = origin_of_call(&headers).unwrap();
    assert!(
        !caller_allowed("main", Some(&doubled), "list_notes"),
        "{doubled}"
    );
    let mut odd = HeaderMap::new();
    odd.insert(
        header::ORIGIN,
        HeaderValue::from_bytes(&[0xff, 0xfe]).unwrap(),
    );
    let unreadable = origin_of_call(&odd).unwrap();
    assert!(
        !caller_allowed("main", Some(&unreadable), "list_notes"),
        "{unreadable}"
    );
}
