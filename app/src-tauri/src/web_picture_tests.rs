//! Pictures from a small server on 127.0.0.1 that a public-looking name leads
//! to, so no real site is ever asked: what goes along with the request, what
//! counts as a picture, and what is refused.

use std::net::SocketAddr;

use super::*;
use crate::calendars::test_server::{Reply, run, serve, status};
use crate::chat::clients::web_builder;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n and the rest";

fn reply(body: &[u8]) -> Reply {
    Reply {
        status: 200,
        headers: vec![("Content-Type", "image/png".into())],
        body: body.to_vec(),
        open_ended: false,
    }
}

/// The app's web client, to which `pictures.example` is the server at `base`.
fn client(base: &str) -> (Client, String) {
    let at: SocketAddr = base.trim_start_matches("http://").parse().unwrap();
    let client = web_builder()
        .no_proxy()
        .resolve("pictures.example", at)
        .build()
        .unwrap();
    (client, format!("http://pictures.example:{}", at.port()))
}

fn get(base: &str, path: &str, most: usize) -> Result<Vec<u8>, String> {
    let (client, site) = client(base);
    let (url, name) = checked(&format!("{site}{path}"))?;
    run(fetch(&client, url, &name, most))
}

#[test]
fn a_picture_comes_as_it_is_with_no_cookie_and_no_referrer() {
    let (base, server) = serve(2, |n, _| {
        if n > 0 {
            return reply(PNG);
        }
        let mut on = status(302);
        on.headers.push(("Location", "/b.png".into()));
        on.headers.push(("Set-Cookie", "seen=1".into()));
        on
    });
    assert_eq!(get(&base, "/a.png?key=secret", 1000).unwrap(), PNG);
    let heads = server.join().unwrap();
    assert!(heads[1].starts_with("GET /b.png"), "{}", heads[1]);
    for head in heads {
        let head = head.to_lowercase();
        assert!(
            !head.contains("cookie:") && !head.contains("referer:"),
            "{head}"
        );
    }
}

#[test]
fn an_address_on_this_computer_or_the_local_network_is_refused() {
    for bad in [
        "http://localhost/a.png",
        "http://127.0.0.1:8080/a.png",
        "http://192.168.1.1/a.png",
        "http://[::1]/a.png",
        "http://nas/a.png",
        "http://printer.local/a.png",
        "http://169.254.169.254/latest",
        "file:///etc/passwd",
        "data:image/png;base64,AAAA",
        "https://me:word@example.com/a.png",
        "pic.png",
    ] {
        assert!(checked(bad).is_err(), "{bad}");
    }
    assert_eq!(
        checked("https://example.com/a.png?x=1").unwrap().1,
        "example.com"
    );
}

#[test]
fn a_redirect_to_a_local_address_is_refused() {
    let (base, server) = serve(1, |_, head| {
        let port = head.split("pictures.example:").nth(1).unwrap();
        let port = port.split_whitespace().next().unwrap();
        let mut on = status(302);
        on.headers
            .push(("Location", format!("http://127.0.0.1:{port}/router.png")));
        on
    });
    let err = get(&base, "/a.png?key=secret", 1000).unwrap_err();
    assert!(err.contains("does not follow"), "{err}");
    assert!(!err.contains("secret") && !err.contains("127.0.0.1"));
    assert_eq!(server.join().unwrap().len(), 1);
}

#[test]
fn a_picture_over_the_limit_is_not_read_to_its_end() {
    for open_ended in [false, true] {
        let (base, server) = serve(1, move |_, _| Reply {
            open_ended,
            ..reply(&[PNG, &[0; 300_000]].concat())
        });
        let err = get(&base, "/big.png", 100_000).unwrap_err();
        assert!(err.contains("is over"), "{err}");
        server.join().unwrap();
    }
}

#[test]
fn a_site_that_has_no_picture_is_named_without_the_address() {
    for (code, words) in [(404, "no longer"), (403, "did not give")] {
        let (base, _server) = serve(1, move |_, _| status(code));
        let err = get(&base, "/a.png?key=secret", 1000).unwrap_err();
        assert!(
            err.contains(words) && err.contains("pictures.example"),
            "{err}"
        );
        assert!(!err.contains("secret"), "{err}");
    }
}

#[test]
fn the_bytes_say_what_a_picture_is() {
    for picture in [
        PNG,
        b"\xFF\xD8\xFF\xE0 jpeg",
        b"GIF89a....",
        b"RIFF\0\0\0\0WEBPVP8 ....",
        b"\0\0\0\x20ftypavif\0\0\0\0",
    ] {
        assert_eq!(shown("a.example", picture.to_vec()).unwrap(), picture);
    }
    for other in [
        &b"<!doctype html><title>Sign in</title>"[..],
        b"<!doctype html><body><svg></svg><p>Sign in",
        b"%PDF-1.7",
        b"BM and enough bytes for a bitmap's head",
        b"MZ",
        b"",
    ] {
        assert!(
            shown("a.example", other.to_vec()).is_err(),
            "{}",
            String::from_utf8_lossy(other)
        );
    }
}

#[test]
fn an_svg_loses_its_scripts_and_outside_links() {
    let svg = r#"<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" onload="alert(1)"><script>alert(2)</script><image href="https://a.example/t.png"/><rect width="9" height="9" fill="red"/></svg>"#;
    let clean = String::from_utf8(shown("a.example", svg.into()).unwrap()).unwrap();
    assert!(clean.contains("<rect"), "{clean}");
    assert!(
        !clean.contains("alert") && !clean.contains("a.example"),
        "{clean}"
    );
}
