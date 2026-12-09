//! What a smart page's answers say about the network beyond `connect-src`: the
//! policy closes peer connections and forms, every answer tells the web view not
//! to look names up ahead of time, and every page is given the script that
//! takes the peer connection away before its own code runs.

use kasten_core::smart::{CSP, csp};
use tauri::http::{Method, StatusCode, header};

use super::protocol::{ask, get, get_in, header_of, text};
use super::{add_page, smart};
use crate::smart::closing::inject;

/// The part of a policy after the directive's name, up to the next `;`.
fn directive<'a>(policy: &'a str, name: &str) -> Option<&'a str> {
    policy
        .split(';')
        .map(str::trim)
        .find_map(|part| part.strip_prefix(name).map(str::trim))
}

#[test]
fn the_policy_allows_no_host_closes_peer_connections_and_forms() {
    for policy in [CSP.to_owned(), csp(false), csp(true)] {
        assert_eq!(directive(&policy, "webrtc"), Some("'block'"), "{policy}");
        assert_eq!(
            directive(&policy, "form-action"),
            Some("'none'"),
            "{policy}"
        );
        assert_eq!(
            directive(&policy, "connect-src"),
            Some("'none'"),
            "{policy}"
        );
        assert_eq!(
            directive(&policy, "default-src"),
            Some("'none'"),
            "{policy}"
        );
        assert_eq!(directive(&policy, "base-uri"), Some("'none'"), "{policy}");
        // No directive names a host, a scheme that reaches one, or a wildcard (pictures may, once a person says so).
        for part in policy.split(';').map(str::trim) {
            let name = part.split(' ').next().unwrap_or_default();
            if name == "img-src" {
                continue;
            }
            for forbidden in ["http:", "https:", "ws:", "wss:", "*", "."] {
                assert!(!part.contains(forbidden), "{part}");
            }
        }
    }
}

#[test]
fn every_answer_tells_the_web_view_not_to_look_names_up_ahead_of_time() {
    let s = smart();
    let id = &s.id;
    let forged = "0".repeat(64);
    let mut paths = vec![
        format!("/{}/{id}/index.html", s.frame),
        format!("/{}/{id}/app.js", s.frame),
        format!("/{}/{id}/assets/pin.svg", s.frame),
        format!("/{}/{id}/missing.js", s.frame),
        format!("/{}/kit/1/kit.js", s.frame),
        format!("/{}/kit/1/lib/closed.js", s.frame),
        format!("/{}/", s.frame),
        format!("/{forged}/{id}/index.html"),
        "/".to_owned(),
    ];
    paths.push(format!("/{}/{id}/../x", s.frame));
    for path in paths {
        let response = ask(
            &s,
            Method::GET,
            &format!("smart://localhost{path}"),
            None,
            false,
        );
        assert_eq!(
            header_of(&response, header::X_DNS_PREFETCH_CONTROL),
            "off",
            "{path}"
        );
    }
    for (method, uri) in [
        (
            Method::HEAD,
            format!("smart://localhost/{}/{id}/index.html", s.frame),
        ),
        (
            Method::POST,
            format!("smart://localhost/{}/{id}/index.html", s.frame),
        ),
        (
            Method::GET,
            format!("smart://evil/{}/{id}/index.html", s.frame),
        ),
    ] {
        let response = ask(&s, method, &uri, Some("null"), true);
        assert_eq!(
            header_of(&response, header::X_DNS_PREFETCH_CONTROL),
            "off",
            "{uri}"
        );
    }
}

#[test]
fn every_page_of_the_folder_is_given_the_closing_script_before_its_own_code() {
    let s = smart();
    let script = |base: &str, frame: &str| {
        format!("<script src=\"{base}/{frame}/kit/1/lib/closed.js\"></script>")
    };
    let body = text(&get(&s, &format!("/{}/index.html", s.id)));
    let ours = script("smart://localhost", &s.frame);
    // After the doctype (so the page keeps its mode), before everything the page loads.
    assert!(
        body.starts_with(&format!("<!doctype html>{ours}<link")),
        "{body}"
    );
    assert_eq!(body.matches("closed.js").count(), 1, "{body}");
    assert!(
        body.find("closed.js") < body.find("kit.js")
            && body.find("closed.js") < body.find("app.js")
    );

    // The windows form of the address, and the frame's own secret.
    let uri = format!("http://smart.localhost/{}/{}/index.html", s.frame, s.id);
    let body = text(&ask(&s, Method::GET, &uri, None, false));
    assert!(
        body.contains(&script("http://smart.localhost", &s.frame)),
        "{body}"
    );

    // The script is there to be served, to this frame, and is the kit's own file.
    let served = get(&s, "/kit/1/lib/closed.js");
    assert_eq!(served.status(), StatusCode::OK);
    assert!(text(&served).contains("RTCPeerConnection"));
    assert_eq!(
        get_in(&s, &"1".repeat(64), "/kit/1/lib/closed.js").status(),
        StatusCode::NOT_FOUND
    );

    // A page's scripts and styles are not pages: they are left as they are.
    assert_eq!(
        get(&s, &format!("/{}/app.js", s.id)).body(),
        b"window.app = 1;"
    );
}

#[test]
fn the_script_goes_first_however_the_page_begins_and_cannot_be_hidden_from_the_parser() {
    let tag = "<script src=\"X\"></script>";
    for (page, expected) in [
        (
            "<!doctype html><p>x</p>",
            format!("<!doctype html>{tag}<p>x</p>"),
        ),
        (
            "<!DOCTYPE HTML ><p>x</p>",
            format!("<!DOCTYPE HTML >{tag}<p>x</p>"),
        ),
        (
            "\u{feff}\n <!doctype html>\n<p>x</p>",
            format!("\u{feff}\n <!doctype html>{tag}\n<p>x</p>"),
        ),
        ("<p>x</p>", format!("{tag}<p>x</p>")),
        ("", tag.to_owned()),
        // A comment, a quoted doctype or a head that is not the first thing cannot take the script's place.
        (
            "<!doctype html><!-- <head> --><p>x</p>",
            format!("<!doctype html>{tag}<!-- <head> --><p>x</p>"),
        ),
        (
            "<!-- <!doctype html> --><p>x</p>",
            format!("{tag}<!-- <!doctype html> --><p>x</p>"),
        ),
        (
            "<!doctype html public \"x>y\"><p>x</p>",
            format!("{tag}<!doctype html public \"x>y\"><p>x</p>"),
        ),
        (
            "<html><head><title>t</title></head></html>",
            format!("{tag}<html><head><title>t</title></head></html>"),
        ),
    ] {
        assert_eq!(inject(page, "X"), expected, "{page:?}");
    }
}

#[test]
fn a_page_in_a_folder_and_one_that_is_not_utf8_get_it_too() {
    let s = smart();
    let (path, id) = add_page(
        s.k(),
        "Views",
        &[
            ("index.html", b"<!doctype html><p>a</p>".to_vec()),
            ("views/b.html", b"<p>b</p>".to_vec()),
        ],
    );
    // Bytes that are not text, put there by hand: the answer says utf-8, so the view reads them as it would, and the script is there.
    let folder = s
        .k()
        .root()
        .join(kasten_core::smart::sidecar_dir(&path).unwrap());
    std::fs::write(folder.join("latin.html"), b"<!doctype html><p>caf\xe9</p>").unwrap();
    let frame = s.rt.open_frame(&id).unwrap();
    for rel in ["index.html", "views/b.html", "latin.html"] {
        let body = text(&get_in(&s, &frame, &format!("/{id}/{rel}")));
        assert!(
            body.contains(&format!("/{frame}/kit/1/lib/closed.js")),
            "{rel}: {body}"
        );
    }
}
