//! The rules that keep a page in the browser tab away from Kasten, as
//! tables: what its webview may call, where it may go, what capabilities
//! name, and what the app tells whom. Tests only.

use tauri::Url;

use crate::guard::{Embeds, may_call, may_navigate, serves};

const COMMANDS: &[&str] = &[
    "browser_open",
    "browser_bounds",
    "browser_hide",
    "browser_show",
    "browser_close",
    "browser_nav",
    "browser_capture",
    "browser_capture_confirm",
    "browser_capture_discard",
    "browser_page_meta",
    "browser_enabled",
    "set_browser_enabled",
    "browser_clear_data",
    "browser_child_focus",
    "preview_open",
    "preview_bounds",
    "preview_nav",
    "preview_hide",
    "preview_show",
    "preview_close",
];

/// The labels of browser webviews: tabs, and the one preview.
const WEBVIEWS: &[&str] = &["web-t1abc", "web-1", "web-x_y-Z", "web-preview"];

fn url(text: &str) -> Url {
    Url::parse(text).unwrap()
}

#[test]
fn a_browser_webview_calls_nothing_and_no_other_window_calls_the_browser() {
    for window in WEBVIEWS {
        for command in COMMANDS.iter().chain(&[
            "list_notes",
            "read_note",
            "save_note_body",
            "empty_trash",
            "open_url",
            "clip_url",
            "web_title",
            "web_picture",
            "fetch_source",
            "fetch_picture",
            "chat_send",
            "allow_embeds",
            "frame_policy",
            "fetch_poster",
        ]) {
            assert!(!may_call(window, command), "{window} {command}");
        }
    }
    for command in COMMANDS {
        assert!(may_call("main", command), "{command}");
        assert!(!may_call("capture", command), "{command}");
        assert!(!may_call("presenter", command), "{command}");
    }
}

#[test]
fn a_browser_webview_goes_where_the_policy_says_and_the_main_window_still_goes_nowhere() {
    let embeds = Embeds::default();
    for window in ["web-t1abc", "web-9", "web-preview"] {
        for ok in [
            "https://example.com/a",
            "http://localhost:3000/",
            "about:blank",
        ] {
            assert!(
                may_navigate(window, &url(ok), Some(&embeds)),
                "{window} {ok}"
            );
        }
        for bad in [
            // Kasten's own pages, as each system serves them.
            "http://tauri.localhost/index.html",
            "tauri://localhost/",
            "http://localhost:1420/",
            "http://ipc.localhost/",
            "http://asset.localhost/x",
            "http://diagrams.localhost/index.html",
            "diagrams://localhost/index.html",
            "file:///C:/Windows/win.ini",
            "data:text/html,hi",
            "javascript:alert(1)",
            "https://user:pw@example.com/",
        ] {
            if bad.contains(":1420") && !cfg!(debug_assertions) {
                continue;
            }
            assert!(
                !may_navigate(window, &url(bad), Some(&embeds)),
                "{window} {bad}"
            );
        }
    }
    // Not a browser label: the old rules, which never allowed the open web.
    assert!(!may_navigate("main", &url("https://example.com/"), None));
    assert!(!may_navigate("web", &url("https://example.com/"), None));
    assert!(!may_navigate(
        "webview-1",
        &url("https://example.com/"),
        None
    ));
    assert!(may_navigate("main", &url("about:blank"), None));
}

#[test]
fn the_main_capability_names_its_webview_and_no_capability_reaches_a_browser_webview() {
    let default: serde_json::Value =
        serde_json::from_str(include_str!("../../capabilities/default.json")).unwrap();
    // `windows: ["main"]` would reach every webview added to the window.
    assert!(
        default.get("windows").is_none(),
        "a capability that names the window reaches the browser's webviews"
    );
    assert_eq!(default["webviews"], serde_json::json!(["main"]));
    for text in [
        include_str!("../../capabilities/default.json"),
        include_str!("../../capabilities/capture.json"),
        include_str!("../../capabilities/presenter.json"),
    ] {
        let capability: serde_json::Value = serde_json::from_str(text).unwrap();
        assert!(capability.get("remote").is_none());
        assert!(
            !text.contains("web-"),
            "no capability names a browser webview"
        );
        for key in ["windows", "webviews"] {
            for label in capability
                .get(key)
                .and_then(|l| l.as_array())
                .into_iter()
                .flatten()
            {
                let label = label.as_str().unwrap();
                assert!(!label.contains('*') && !label.starts_with("web"), "{label}");
            }
        }
    }
    let tauri: serde_json::Value =
        serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
    assert!(
        tauri["app"]["security"].get("capabilities").is_none(),
        "capabilities are every file in the folder: a new one is checked above"
    );
}

#[test]
fn no_scheme_the_app_serves_files_by_answers_a_browser_webview() {
    // Every web view can send a request to each of these, so each one asks who sent it. Tauri would
    // answer for the vault's files itself, to any web view, if the app did not.
    let app = include_str!("../lib.rs");
    for (scheme, registered, presenter) in [
        ("asset", "(vault_files::SCHEME, vault_files::handler)", true),
        ("smart", "smart::protocol::handler", true),
        (
            "diagrams",
            "serves(ctx.webview_label(), diagrams::protocol::SCHEME)",
            false,
        ),
    ] {
        for window in WEBVIEWS {
            assert!(!serves(window, scheme), "{window} {scheme}");
        }
        assert!(!serves("capture", scheme) && !serves("identify-0", scheme));
        assert!(serves("main", scheme), "{scheme}");
        assert_eq!(serves("presenter", scheme), presenter, "{scheme}");
        assert!(app.contains(registered), "{scheme} is left to Tauri");
    }
    assert_eq!(
        app.matches("uri_scheme_protocol(").count(),
        3,
        "a new scheme says who it answers, and is checked above"
    );
}

#[test]
fn a_page_is_given_no_camera_microphone_place_or_clipboard() {
    // Linux refuses what nobody answers and Windows asks the person, unless the app says otherwise.
    let view = include_str!("view.rs");
    assert!(!view.contains("enable_clipboard_access"));
    // macOS: the web view library allows the camera and the microphone to every page, and what stops
    // them is that the app states no use for them.
    let folder = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let stated = std::fs::read_to_string(folder.join("Info.plist")).unwrap_or_default();
    assert!(!stated.contains("UsageDescription"), "{stated}");
    let tauri: serde_json::Value =
        serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
    for key in ["infoPlist", "entitlements"] {
        assert!(tauri["bundle"]["macOS"].get(key).is_none(), "{key}");
    }
}

#[test]
fn every_browser_command_the_window_may_call_is_registered() {
    let handlers = include_str!("../handlers.rs");
    for command in COMMANDS {
        assert!(
            handlers.contains(&format!("::{command},")),
            "{command} is not in the handler list"
        );
    }
}

#[test]
fn the_preview_has_no_tab_and_a_tab_has_no_preview() {
    // The preview's webview is one of the browser's (so the policy and the guard hold it) ...
    assert!(crate::browser::policy::id_of("web-preview").is_some());
    assert!(!may_navigate("web-preview", &url("file:///C:/x"), None));
    assert!(may_navigate(
        "web-preview",
        &url("https://example.com/"),
        None
    ));
    // ... but a tab's commands refuse its id, whatever the window asks.
    assert!(super::label_of("preview").is_err());
    assert!(super::label_of("web-preview").is_ok());
}

#[test]
fn what_the_app_tells_is_told_to_the_main_window_alone() {
    // Events for the app's own view of the vault, the chat and the search by
    // meaning go to `main` only; a plain broadcast would also reach any
    // other webview in the process.
    for (name, text) in [
        ("keys", include_str!("keys.rs")),
        ("preview", include_str!("preview.rs")),
        ("runtime", include_str!("../runtime.rs")),
        ("backup", include_str!("../backup/mod.rs")),
        ("chat", include_str!("../chat/commands.rs")),
        ("chat state", include_str!("../chat/state.rs")),
        ("meaning", include_str!("../meaning/mod.rs")),
        ("tray", include_str!("../tray.rs")),
        ("write", include_str!("../chat/write.rs")),
        ("write prompt", include_str!("../chat/write_prompt.rs")),
    ] {
        assert!(!text.contains(".emit("), "{name} broadcasts an event");
    }
    let write = include_str!("../chat/write.rs");
    assert!(
        write.contains("emit_to(") && !write.contains("Channel"),
        "an answer's text is not on an IPC channel"
    );
}
