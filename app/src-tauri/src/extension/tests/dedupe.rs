//! A page that is already saved is told, not saved again: the capture route
//! answers 409 with the cards it is saved in, writes nothing, and a request
//! that says `again` keeps a snapshot that points back at the first card.

use std::fs;

use serde_json::json;

use super::super::repeats::{Repeats, Seen};
use super::{Door, Reply};

const ROADMAP: &str = "projects/photo-organiser/pages/photo-organiser-roadmap.md";
const FIRST: &str = r#"{"url":"https://example.com/guide/slip-box","title":"Slip-box basics","text":"One idea per note."}"#;

fn send(door: &Door, token: &str, body: &str) -> Reply {
    door.authed("POST", "/v1/capture", token).json(body).send()
}

#[test]
fn the_same_page_again_is_told_and_nothing_is_written() {
    let door = Door::new();
    let token = door.pair();
    let first = send(&door, &token, FIRST);
    assert_eq!(first.status, 200, "{}", first.body);
    let path = first.json()["path"].as_str().unwrap().to_owned();
    let commits = door.commits();
    let told = door.told.lock().unwrap().len();
    let text = fs::read_to_string(door.vault.join(&path)).unwrap();

    for again in [
        FIRST,
        r#"{"url":"http://www.example.com/guide/slip-box/?utm_source=x#top","title":"Another title","html":"<p>Changed.</p>"}"#,
        r#"{"url":"https://example.com/guide/slip-box","target":{"kind":"project","project":"photo-organiser"}}"#,
    ] {
        let reply = send(&door, &token, again);
        assert_eq!(reply.status, 409, "{}", reply.body);
        assert!(!reply.has_cors());
        assert!(reply.error().starts_with("Already saved"), "{}", reply.body);
        let existing = reply.json()["existing"].as_array().unwrap().clone();
        assert_eq!(existing.len(), 1);
        assert_eq!(existing[0]["path"], path.as_str());
        assert_eq!(existing[0]["title"], "Slip-box basics");
        let mut keys: Vec<&String> = existing[0].as_object().unwrap().keys().collect();
        keys.sort();
        assert_eq!(keys, ["captured", "path", "title"]);
    }
    assert_eq!(door.commits(), commits);
    assert_eq!(
        door.told.lock().unwrap().len(),
        told,
        "the window heard nothing"
    );
    assert_eq!(fs::read_to_string(door.vault.join(&path)).unwrap(), text);
}

#[test]
fn again_keeps_a_snapshot_that_points_back_and_leaves_the_first_alone() {
    let door = Door::new();
    let token = door.pair();
    let first = send(&door, &token, FIRST);
    let path = first.json()["path"].as_str().unwrap().to_owned();
    let id = door.kasten.read(&path).unwrap().meta.id.unwrap();
    let text = fs::read_to_string(door.vault.join(&path)).unwrap();
    let commits = door.commits();

    let reply = send(
        &door,
        &token,
        r#"{"url":"https://example.com/guide/slip-box/","title":"Slip-box basics","text":"The page changed.","again":true}"#,
    );
    assert_eq!(reply.status, 200, "{}", reply.body);
    let second = reply.json()["path"].as_str().unwrap().to_owned();
    assert_ne!(second, path);
    let note = door.kasten.read(&second).unwrap();
    assert_eq!(note.meta.props["snapshot_of"], id.as_str());
    assert_eq!(note.meta.props["via"], "extension");
    assert_eq!(door.commits().len(), commits.len() + 1);
    assert_eq!(fs::read_to_string(door.vault.join(&path)).unwrap(), text);
    // Both are now what the page is saved as.
    assert_eq!(
        door.kasten
            .captured("https://example.com/guide/slip-box")
            .unwrap()
            .len(),
        2
    );
    // A third time is still told, and names both.
    let third = send(&door, &token, FIRST);
    assert_eq!(third.status, 409);
    assert_eq!(third.json()["existing"].as_array().unwrap().len(), 2);
}

#[test]
fn again_on_a_new_page_is_just_a_capture_and_a_quote_is_never_held_back() {
    let door = Door::new();
    let token = door.pair();
    let fresh = send(
        &door,
        &token,
        r#"{"url":"https://example.com/new","text":"Words.","again":true}"#,
    );
    assert_eq!(fresh.status, 200, "{}", fresh.body);
    let path = fresh.json()["path"].as_str().unwrap().to_owned();
    assert!(
        door.kasten
            .read(&path)
            .unwrap()
            .meta
            .props
            .get("snapshot_of")
            .is_none()
    );

    // A quote added to a page is a different thing from a second card.
    send(&door, &token, FIRST);
    let quoted = send(
        &door,
        &token,
        &format!(
            r#"{{"url":"https://example.com/guide/slip-box","text":"Quote me.","target":{{"kind":"page","path":"{ROADMAP}"}}}}"#
        ),
    );
    assert_eq!(quoted.status, 200, "{}", quoted.body);
    assert_eq!(quoted.json()["path"], ROADMAP);
}

#[test]
fn a_clip_that_is_sent_again_with_its_id_is_kept_once() {
    let door = Door::new();
    let token = door.pair();
    let quote = format!(
        r#"{{"url":"https://example.com/a","text":"Quote me once.","target":{{"kind":"page","path":"{ROADMAP}"}}}}"#
    );
    let send = |id: &str, body: &str| {
        door.authed("POST", "/v1/capture", &token)
            .header("X-Kasten-Clip", id)
            .json(body)
            .send()
    };
    // The answer to the first was never heard, so the browser sends the clip again.
    let first = send("0f3b6a52-1111", &quote);
    let commits = door.commits();
    let again = send("0f3b6a52-1111", &quote);
    assert_eq!((first.status, again.status), (200, 200), "{}", again.body);
    assert_eq!(first.json(), again.json());
    assert_eq!(door.commits(), commits);
    let page = door.kasten.read(ROADMAP).unwrap().text;
    assert_eq!(page.matches("Quote me once.").count(), 1);

    // One that was refused is tried anew, and another clip with the same words is its own.
    let refused = send("0f3b6a52-2222", r#"{"url":"file:///etc/passwd"}"#);
    assert_eq!(refused.status, 422);
    assert_eq!(send("0f3b6a52-2222", &quote).status, 200);
    let page = door.kasten.read(ROADMAP).unwrap().text;
    assert_eq!(page.matches("Quote me once.").count(), 2);
    // What is no id is not taken for one.
    assert_eq!(send("a b", &quote).status, 200);
    assert_eq!(send("a b", &quote).status, 200);
    let page = door.kasten.read(ROADMAP).unwrap().text;
    assert_eq!(page.matches("Quote me once.").count(), 4);
}

#[test]
fn a_clip_that_is_being_kept_is_not_kept_a_second_time_meanwhile() {
    let mut repeats = Repeats::default();
    assert_eq!(repeats.begin("a"), Seen::New);
    assert_eq!(repeats.begin("a"), Seen::Now);
    repeats.end("a", Some(json!({ "ok": true })));
    assert_eq!(repeats.begin("a"), Seen::Kept(json!({ "ok": true })));
    // Only so many are remembered.
    for i in 0..100 {
        assert_eq!(repeats.begin(&format!("b{i}")), Seen::New);
    }
    assert_eq!(repeats.begin("a"), Seen::New);
}

#[test]
fn again_must_be_true_or_false() {
    let door = Door::new();
    let token = door.pair();
    let commits = door.commits();
    for bad in [r#""yes""#, "1", "null"] {
        let reply = send(
            &door,
            &token,
            &format!(r#"{{"url":"https://example.com/x","text":"Words.","again":{bad}}}"#),
        );
        assert_eq!(reply.status, 400, "{bad}: {}", reply.body);
    }
    assert_eq!(door.commits(), commits);
}

#[test]
fn a_clip_that_is_still_being_kept_is_no_reason_to_hold_the_others_back() {
    let door = Door::new();
    let token = door.pair();
    let named = format!("{} stuck-1", super::ORIGIN);
    super::held(&door.shared.repeats).begin(&named);
    let send = |id: &str| {
        door.authed("POST", "/v1/capture", &token)
            .header("X-Kasten-Clip", id)
            .json(FIRST)
            .send()
    };
    // The browser reads 429 as "ask nothing more for now", and 409 without
    // cards as a word on this one clip.
    let stuck = send("stuck-1");
    assert_eq!(stuck.status, 409, "{}", stuck.body);
    assert!(stuck.error().contains("still keeping"), "{}", stuck.body);
    assert!(stuck.json().get("existing").is_none(), "{}", stuck.body);
    assert_eq!(send("next-1").status, 200);
}
