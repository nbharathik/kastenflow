//! What the page around a drawn page says is read with its shape and size held.

use std::collections::BTreeMap;

use super::*;

fn dom(json: &Value) -> String {
    let coded: String = json
        .to_string()
        .bytes()
        .map(|b| {
            if b.is_ascii_alphanumeric() {
                (b as char).to_string()
            } else {
                format!("%{b:02X}")
            }
        })
        .collect();
    format!(
        "<!DOCTYPE html><html><body><pre id=\"kf-said\" hidden=\"\">{coded}</pre></body></html>"
    )
}

#[test]
fn what_stood_on_the_page_is_read_and_cut_to_size() {
    let said = Said::read(&dom(&json!({
        "end": "settled",
        "asks": ["[\"project\",null]"],
        "writes": ["update"],
        "page": { "title": "Böcker", "text": "x".repeat(9000), "height": 1234.5,
            "errors": [{ "kind": "error", "message": "boom", "source": "app.js", "line": 3 }] },
    })))
    .unwrap();
    assert_eq!(
        (said.end.as_str(), said.title.as_str()),
        ("settled", "Böcker")
    );
    assert_eq!((said.height, said.text.len(), said.cut), (1234, 6000, true));
    assert_eq!(said.errors[0].line, Some(3));
    assert_eq!(said.asks.len(), 1);
}

#[test]
fn a_text_of_another_shape_is_no_answer_and_no_panic() {
    for wrong in [
        "",
        "<pre id=\"kf-said\" hidden=\"\">",
        "<pre id=\"kf-said\" hidden=\"\">%4</pre>",
    ] {
        assert_eq!(Said::read(wrong), None, "{wrong}");
    }
    assert_eq!(Said::read(&dom(&json!({ "page": 7 }))), None);
    let empty = Said::read(&dom(&json!({ "end": "silent", "page": null }))).unwrap();
    assert_eq!(empty.end, "silent");
}

#[test]
fn the_page_and_its_files_stand_inside_the_text_without_ending_it() {
    let page = page::Page::of(&[("index.html", "</script><script>out()</script>__DOOR__")]);
    let html = page.html(&json!({ "event": "init" }), &BTreeMap::new(), true);
    assert_eq!(html.matches("</script>").count(), 2);
    assert!(!html.contains("__GIVE__"));
    assert!(html.contains("frame-src 'none'") && html.contains("\"allow-scripts\""));
}

#[test]
fn every_file_the_app_serves_as_the_kit_is_here_too() {
    let list = include_str!("../../../../app/src-tauri/src/smart/kit.rs");
    let closing = ["lib/closed.js", "lib/closed-html.js", "lib/closed-tools.js"];
    let mut names: Vec<&str> = list
        .split('"')
        .filter(|name| name.ends_with(".js") || name.ends_with(".css"))
        .map(|name| name.rsplit("smart-kit/").next().unwrap_or(name))
        .collect();
    names.dedup();
    assert!(names.len() > 18, "{names:?}");
    for name in names {
        let here = closing.contains(&name) || page::KIT.iter().any(|(path, _)| *path == name);
        assert!(here, "{name}");
    }
    for part in [
        "the ways out of the frame",
        "How the closing script reads HTML",
    ] {
        assert!(page::CLOSED.contains(part), "{part}");
    }
}

/// A picture cannot be cleaned afterwards, so nothing hidden may reach the browser.
#[test]
fn what_is_hidden_from_ai_is_not_in_what_is_drawn() {
    use kasten_core::agent::Session;

    let dir = std::env::temp_dir().join(format!("kasten-drawn-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("cards")).unwrap();
    std::fs::write(
        dir.join("cards/quokka-ledger.md"),
        "---\nid: 01HIDDENPAGE00000000000001\ntitle: Quokka ledger\ntags: [money]\nhidden_from_ai: true\n---\nSecret sum\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("cards/plain.md"),
        "---\nid: 01SHOWNPAGE000000000000001\ntitle: Plain\ntags: [money]\nrelated: \"[[Quokka ledger]]\"\n---\nSee [[Quokka ledger]].\n",
    )
    .unwrap();
    let k = Kasten::open(&dir).unwrap();
    let now = kasten_core::Instant::now();
    k.set_plugin_enabled(&kasten_core::history::Actor::Human, "smart", true, now)
        .unwrap();
    let made = crate::tools::call_for_page(
        &k,
        &Session::start("test", now),
        "smart_create",
        json!({ "title": "Sums", "files": [
            { "path": "index.html", "content": "<p>From [[Quokka ledger]]</p>" },
        ] }),
    )
    .unwrap();
    let note = k.read(made["result"]["page"].as_str().unwrap()).unwrap();
    let asks = ["[\"query\",{\"tag\":\"money\"}]".to_owned()];
    let drawn = || {
        let page = page::Page::load(&k, &note, None).unwrap();
        let mut known = BTreeMap::new();
        answers::answer(&k, &note, &asks, &mut known);
        page.html(&json!({ "event": "init" }), &known, true)
    };
    let html = k.for_ai(|_| drawn());
    // Both the page's own words and its answer spoke of the hidden page.
    assert!(html.contains("Plain") && html.matches("hidden page ").count() >= 2);
    for word in ["Quokka", "quokka", "Secret", "01HIDDENPAGE"] {
        assert!(!html.contains(word), "{word}");
    }
    drop(k);
    let _ = std::fs::remove_dir_all(&dir);
}
