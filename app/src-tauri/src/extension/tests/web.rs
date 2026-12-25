//! What the extension's newer routes keep: a picture of an area (one commit,
//! PNG only, a bigger body than a capture's), a PDF the app fetches (once, and
//! a refusal in plain words), and the pictures of a capture, handed on once.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::Engine;
use serde_json::json;

use super::super::pdfs::Fetched;
use super::{Door, OTHER, Reply};

/// The start of a PNG of 100 by 40, with `more` bytes after it.
fn png(more: usize) -> String {
    let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
    bytes.extend_from_slice(&[0, 0, 0, 100, 0, 0, 0, 40, 8, 6, 0, 0, 0]);
    bytes.extend(std::iter::repeat_n(7, more));
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn area(png: &str) -> serde_json::Value {
    json!({ "url": "https://example.com/a", "title": "A page", "png": png, "day": "2026-09-20" })
}

fn post(door: &Door, token: &str, path: &str, body: &serde_json::Value) -> Reply {
    door.authed("POST", path, token)
        .json(&body.to_string())
        .send()
}

#[test]
fn a_picture_is_one_commit_with_its_card_and_goes_twice_only_once() {
    let door = Door::new();
    let token = door.pair();
    let before = door.commits().len();
    // Over what any other route takes.
    let body = area(&png(3 << 20)).to_string();
    let send = || {
        door.authed("POST", "/v1/picture", &token)
            .header("X-Kasten-Clip", "clip-1")
            .json(&body)
            .send()
    };
    let reply = send();
    assert_eq!(reply.status, 200, "{}", reply.body);
    assert_eq!(reply.json()["place"], "Captures");
    assert_eq!(send().json(), reply.json());
    assert_eq!(door.commits().len(), before + 1);
    let path = reply.json()["path"].as_str().unwrap().to_owned();
    let text = door.kasten.read(&path).unwrap().text;
    assert!(
        text.contains("](../assets/example-com-2026-09-20.png)"),
        "{text}"
    );
    assert!(text.contains("on 2026-09-20."), "{text}");
    assert_eq!(door.told.lock().unwrap()[0][0], path);
    let id = door.kasten.log(None, 1).unwrap()[0].id.clone();
    door.kasten
        .undo_commit(&id, kasten_core::Instant::now())
        .unwrap();
    assert!(door.kasten.read(&path).is_err());
}

#[test]
fn a_picture_meant_for_a_page_goes_to_the_inbox() {
    let door = Door::new();
    let token = door.pair();
    let mut body = area(&png(0));
    body["target"] = json!({ "kind": "page", "path": "inbox/x.md" });
    let reply = post(&door, &token, "/v1/picture", &body);
    assert_eq!(reply.json()["place"], "Captures", "{}", reply.body);
}

#[test]
fn what_is_no_picture_or_comes_from_elsewhere_is_refused_and_writes_nothing() {
    let door = Door::new();
    let token = door.pair();
    let before = door.commits().len();
    let svg = base64::engine::general_purpose::STANDARD.encode("<svg onload=\"x()\"/>");
    for (png, status) in [(svg.as_str(), 422), ("", 422), ("not base64!", 400)] {
        assert_eq!(
            post(&door, &token, "/v1/picture", &area(png)).status,
            status
        );
    }
    let mut odd = area(&png(0));
    odd["path"] = json!("../x.png");
    assert_eq!(post(&door, &token, "/v1/picture", &odd).status, 400);
    let big = post(&door, &token, "/v1/picture", &area(&png(10 << 20)));
    assert_eq!(big.status, 413);
    for path in ["/v1/picture", "/v1/pdf"] {
        let body = area(&png(0)).to_string();
        let plain = |origin: &str, token: &str| {
            door.req("POST", path)
                .origin(origin)
                .token(token)
                .json(&body)
                .send()
                .status
        };
        assert_eq!(plain("https://example.com", &token), 403);
        assert_eq!(plain(OTHER, &token), 401);
        assert_eq!(plain(super::ORIGIN, "wrong"), 401);
        assert_eq!(door.authed("GET", path, &token).send().status, 405);
        let typed = door
            .authed("POST", path, &token)
            .bytes("image/png", vec![1])
            .send();
        assert_eq!(typed.status, 415);
    }
    assert_eq!(door.commits().len(), before);
}

/// A door whose app answers every PDF with what `answer` says, after a moment.
fn with_pdfs(answer: fn(&str) -> Fetched) -> (Door, Arc<AtomicUsize>) {
    let asked = Arc::new(AtomicUsize::new(0));
    let count = Arc::clone(&asked);
    let door = Door::lent(super::Setup::default(), move |shared| {
        shared.pdfs = Some(Box::new(move |url, _title| {
            count.fetch_add(1, Ordering::SeqCst);
            Box::pin(async move {
                tokio::time::sleep(Duration::from_millis(50)).await;
                answer(&url)
            })
        }));
    });
    (door, asked)
}

#[test]
fn a_pdf_is_fetched_once_and_says_whether_it_was_there() {
    let (door, asked) = with_pdfs(|_| Ok(("sources/a.pdf".to_owned(), false)));
    let token = door.pair();
    let body = json!({ "url": "https://example.com/a.pdf", "title": "A paper" }).to_string();
    let send = || {
        door.authed("POST", "/v1/pdf", &token)
            .header("X-Kasten-Clip", "clip-1")
            .json(&body)
            .send()
    };
    let reply = send();
    assert_eq!(reply.status, 200, "{}", reply.body);
    assert_eq!(
        reply.json(),
        json!({ "ok": true, "path": "sources/a.pdf", "title": "A paper", "place": "Sources", "already": false })
    );
    assert_eq!(send().json(), reply.json());
    assert_eq!(asked.load(Ordering::SeqCst), 1);
    assert_eq!(*door.told.lock().unwrap(), [["sources/a.pdf"]]);
}

#[test]
fn a_pdf_the_site_keeps_to_itself_is_said_plainly_and_can_be_tried_again() {
    let (door, asked) = with_pdfs(|_| Err("That address leads to a web page".to_owned()));
    let token = door.pair();
    let body = json!({ "url": "https://example.com/a.pdf" });
    for _ in 0..2 {
        let reply = post(&door, &token, "/v1/pdf", &body);
        assert_eq!(reply.status, 422);
        assert!(
            reply.error().starts_with(
                "The site did not hand over the PDF. Download it and drop it into KastenFlow."
            ),
            "{}",
            reply.body
        );
    }
    assert_eq!(asked.load(Ordering::SeqCst), 2);
    for url in [
        "file:///etc/x.pdf",
        "https://me:pw@example.com/a.pdf",
        "a.pdf",
    ] {
        let reply = post(&door, &token, "/v1/pdf", &json!({ "url": url }));
        assert_eq!(reply.status, 422, "{url}");
    }
    assert_eq!(
        asked.load(Ordering::SeqCst),
        2,
        "none of those was asked for"
    );
}

#[test]
fn the_pictures_of_a_capture_are_handed_on_once_it_is_kept() {
    let handed = Arc::new(Mutex::new(Vec::new()));
    let list = Arc::clone(&handed);
    let door = Door::lent(super::Setup::default(), move |shared| {
        shared.pictures = Some(Box::new(move |_, note, page, pictures| {
            list.lock()
                .unwrap()
                .push((note.to_owned(), page.to_owned(), pictures));
        }));
    });
    let token = door.pair();
    let body = json!({
        "url": "https://example.com/b",
        "title": "B",
        "html": "<p><img src=\"https://cdn.example.com/p.png\" alt=\"\"></p>",
    });
    let reply = post(&door, &token, "/v1/capture", &body);
    assert_eq!(reply.status, 200, "{}", reply.body);
    let path = reply.json()["path"].as_str().unwrap().to_owned();
    assert_eq!(
        *handed.lock().unwrap(),
        [(
            path,
            "https://example.com/b".to_owned(),
            vec!["https://cdn.example.com/p.png".to_owned()]
        )]
    );
    // The same page again keeps nothing, so nothing is fetched.
    assert_eq!(post(&door, &token, "/v1/capture", &body).status, 409);
    assert_eq!(handed.lock().unwrap().len(), 1);
}
