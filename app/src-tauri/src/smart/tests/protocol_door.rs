//! The door around a smart page: what it is served as, for whom, and what its
//! policy lets the page inside it reach. That a page cannot get past it is
//! tried in a browser by `scripts/smart-walls.mjs`.

use kasten_core::smart::CSP;
use tauri::http::{Method, Request, StatusCode, header};

use super::protocol::{ask, assert_safe_headers, get, get_in, header_of, text};
use super::{add_page, smart};
use crate::smart::protocol::{Serving, StudioFiles, respond};

const POLICY: header::HeaderName = header::CONTENT_SECURITY_POLICY;

/// The random word in a door's policy.
fn word_of(policy: &str) -> String {
    let (_, rest) = policy.split_once("script-src 'nonce-").unwrap();
    rest.split_once('\'').unwrap().0.to_owned()
}

#[test]
fn the_door_shows_the_page_and_names_only_the_apps_scheme() {
    let s = smart();
    for base in ["smart://localhost", "http://smart.localhost"] {
        let at = format!("{base}/{}/door/{}/index.html", s.frame, s.id);
        let response = ask(&s, Method::GET, &at, None, true);
        assert_eq!(response.status(), StatusCode::OK);
        let policy = header_of(&response, POLICY);
        let word = word_of(&policy);
        // Pictures from the web are the page's leave, never the door's.
        let exact = format!(
            "default-src 'none'; script-src 'nonce-{word}'; style-src 'nonce-{word}'; frame-src {base}; connect-src 'none'; webrtc 'block'; base-uri 'none'; form-action 'none'"
        );
        assert_safe_headers(&response, &exact, base);
        assert_eq!(
            header_of(&response, header::CONTENT_TYPE),
            "text/html; charset=utf-8"
        );
        let body = text(&response);
        let page = format!("data-page=\"{base}/{}/{}/index.html\"", s.frame, s.id);
        assert!(body.contains(&page), "{body}");
        assert!(body.contains(&format!("<script nonce=\"{word}\">")));
        assert!(!body.contains("{nonce}") && !body.contains("closed.js"));
        // The word is a new one each time, so no page can know it.
        let again = ask(&s, Method::GET, &at, None, false);
        assert_ne!(word_of(&header_of(&again, POLICY)), word);
        let head = ask(&s, Method::HEAD, &at, None, false);
        assert_eq!(head.status(), StatusCode::OK);
        assert!(head.body().is_empty());
        // The page itself is still served to the frame inside.
        let inner = ask(&s, Method::GET, &at.replace("/door/", "/"), None, false);
        assert_eq!(inner.status(), StatusCode::OK);
        assert_safe_headers(&inner, CSP, "the page inside");
    }
}

#[test]
fn a_door_opens_for_the_page_of_its_own_live_frame_only() {
    let s = smart();
    let (_, other) = add_page(s.k(), "Neighbour", &super::files());
    let id = &s.id;
    for path in [
        "/door".to_owned(),
        "/door/".to_owned(),
        format!("/door/{id}"),
        format!("/door/{id}/"),
        format!("/door/{other}/index.html"),
        format!("/door/{id}/app.js"),
        format!("/door/{id}/assets/pin.svg"),
        format!("/door/{id}/../{other}/index.html"),
        format!("/door/{id}/%2e%2e/index.html"),
        format!("/door/door/{id}/index.html"),
        "/door/kit/1/kit.html".to_owned(),
        "/door/generator/runner.html".to_owned(),
    ] {
        let response = get(&s, &path);
        assert!(
            matches!(
                response.status(),
                StatusCode::NOT_FOUND | StatusCode::BAD_REQUEST
            ),
            "{path}: {}",
            response.status()
        );
        assert_safe_headers(&response, CSP, &path);
    }
    let door = format!("/door/{id}/index.html");
    assert_eq!(
        get_in(&s, &"0".repeat(64), &door).status(),
        StatusCode::NOT_FOUND
    );
    // A code picture's frame has a door of its own kind.
    let picture = s.rt.open_frame(crate::smart::generator::ID).unwrap();
    assert_eq!(
        get_in(&s, &picture, "/door/generator/runner.html").status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(get(&s, &door).status(), StatusCode::OK);
    s.rt.close_frame(&s.frame);
    assert_eq!(get(&s, &door).status(), StatusCode::NOT_FOUND);
    // No page can be called by the word.
    assert!(!crate::smart::page::plausible_id("door"));
}

#[test]
fn a_name_in_the_address_cannot_end_the_attribute_it_is_written_into() {
    let s = smart();
    let path = format!("/door/{}/a%22%3E%3Cscript%3E%27%26b/c%20d.html", s.id);
    let body = text(&get(&s, &path));
    assert!(
        body.contains(&format!(
            "/{}/a%22%3E%3Cscript%3E%27%26b/c%20d.html\"",
            s.id
        )),
        "{body}"
    );
    assert_eq!(body.matches("<script").count(), 1);
}

#[test]
fn a_studio_has_a_door_only_while_its_code_is_allowed() {
    let s = smart();
    let owner = crate::studio::owner_id("lens");
    let frame = s.rt.open_frame(&owner).unwrap();
    let ask = |file: &str, code: &dyn Fn(&str) -> Option<StudioFiles>| {
        let request = Request::builder()
            .uri(format!("smart://localhost/{frame}/door/{owner}/{file}"))
            .body(Vec::new())
            .unwrap();
        respond(
            &Serving {
                kasten: Some(s.k()),
                frame_page: &|nonce| s.rt.frame_page(nonce),
                web_images: &|_| false,
                frame_code: &|_| None,
                studio_code: code,
            },
            &request,
        )
    };
    let allowed = |_: &str| Some(vec![("app/index.html".to_owned(), b"<p>x</p>".to_vec())]);
    let home = ask("app/index.html", &allowed);
    assert_eq!(home.status(), StatusCode::OK);
    assert!(text(&home).contains(&format!("/{frame}/{owner}/app/index.html\"")));
    assert_eq!(
        ask("app/index.html", &|_| None).status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        ask("data/index.html", &allowed).status(),
        StatusCode::NOT_FOUND
    );
}

#[test]
fn what_looks_names_up_is_out_of_a_page_before_it_is_served() {
    let s = smart();
    let (_, id) = add_page(
        s.k(),
        "Hints",
        &[(
            "index.html",
            b"<!doctype html><link rel=\"stylesheet\" href=\"smart://kit/1/kit.css\"><link rel=preload as=script href=smart://kit/1/kit.js><link rel=preconnect href=//x.example><meta http-equiv=refresh content=\"0;url=//x\"><iframe src=//x></iframe>".to_vec(),
        )],
    );
    let frame = s.rt.open_frame(&id).unwrap();
    let body = text(&get_in(&s, &frame, &format!("/{id}/index.html")));
    let kit = format!("smart://localhost/{frame}/kit/1");
    assert!(
        body.ends_with(&format!("<link rel=\"stylesheet\" href=\"{kit}/kit.css\"><link rel=preload as=script href={kit}/kit.js><basefont rel=preconnect href=//x.example><basefont http-equiv=refresh content=\"0;url=//x\"><x-iframe src=//x></x-iframe>")),
        "{body}"
    );
}

#[test]
fn a_picture_is_served_as_a_picture_and_not_as_a_page() {
    let s = smart();
    let ask = |rel: &str, dest: &str| {
        let request = Request::builder()
            .uri(format!("smart://localhost/{}/{}/{rel}", s.frame, s.id))
            .header("sec-fetch-dest", dest)
            .body(Vec::new())
            .unwrap();
        respond(
            &Serving {
                kasten: Some(s.k()),
                frame_page: &|nonce| s.rt.frame_page(nonce),
                web_images: &|_| false,
                frame_code: &|_| None,
                studio_code: &|_| None,
            },
            &request,
        )
        .status()
    };
    assert_eq!(ask("assets/pin.svg", "image"), StatusCode::OK);
    assert_eq!(ask("assets/pin.svg", "iframe"), StatusCode::NOT_FOUND);
    assert_eq!(ask("assets/pin.svg", "document"), StatusCode::NOT_FOUND);
    assert_eq!(ask("index.html", "iframe"), StatusCode::OK);
    // A web view that does not say what it asks for still gets no scripts with one.
    let plain = get(&s, &format!("/{}/assets/pin.svg", s.id));
    assert!(header_of(&plain, POLICY).contains("script-src 'none'"));
}
