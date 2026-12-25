//! The tool that reads the user's highlights: those of PDFs and of pages kept
//! from the web, filtered and in parts, and nothing from the trash.

mod common;

use std::fs;

use common::vault;
use kasten_core::agent::Session;
use kasten_core::history::Actor;
use kasten_core::text_highlights::{NewTextHighlight, TextAnchor};
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::call;
use serde_json::{Value, json};

const PAGE: &str = "inbox/capture-ideas-here.md";
const PDF: &str = "sources/zettelkasten-primer.pdf";

#[test]
fn an_agent_reads_what_was_marked_and_where_but_not_what_is_in_the_trash() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("claude-code", Instant::now());
    let new = NewTextHighlight {
        anchor: TextAnchor {
            quote: "jot something down".into(),
            prefix: None,
            suffix: None,
            section: Some("Method".into()),
        },
        color: "pink".into(),
        comment: Some("Worth a card".into()),
    };
    let mine = k
        .add_text_highlight(&Actor::Human, PAGE, &new, Instant::now())
        .unwrap();
    let list = |args: Value| call(&k, &s, "list_highlights", args).unwrap();

    let all = list(json!({}));
    let total = all["total"].as_u64().unwrap();
    assert!(total > 1, "{all}");
    let first = &all["highlights"][0];
    assert_eq!(first["source"], PDF);
    let (page, id) = (&first["page"], first["id"].as_str().unwrap());
    assert_eq!(
        first["link"],
        format!("kasten:pdf/{PDF}?page={page}&highlight={id}")
    );
    assert!(first["text"].is_string() && first["color"].is_string());

    // By words of the comment, by colour, and by the page's title.
    for args in [
        json!({ "query": "WORTH jot" }),
        json!({ "color": "pink", "source": "Capture ideas here" }),
    ] {
        let found = list(args);
        assert_eq!(found["total"], 1, "{found}");
        let h = &found["highlights"][0];
        assert_eq!(h["id"], mine.id.as_str());
        assert_eq!(h["comment"], "Worth a card");
        assert_eq!(h["section"], "Method");
        assert_eq!(h["source"], PAGE);
    }
    assert_eq!(list(json!({ "query": "no such words" }))["total"], 0);

    // In parts, each once.
    let mut ids = Vec::new();
    let mut skip = 0;
    loop {
        let part = list(json!({ "limit": 1, "skip": skip }));
        assert_eq!(part["total"], total);
        ids.push(part["highlights"][0]["id"].as_str().unwrap().to_owned());
        match part["next"].as_u64() {
            Some(next) => skip = next,
            None => break,
        }
    }
    let whole: Vec<&str> = all["highlights"]
        .as_array()
        .unwrap()
        .iter()
        .map(|h| h["id"].as_str().unwrap())
        .collect();
    assert_eq!(ids, whole);

    // A file that cannot be read is told of, and a wrong colour or name refused.
    let sidecar = v.0.join("inbox/capture-ideas-here.highlights.json");
    let good = fs::read_to_string(&sidecar).unwrap();
    fs::write(&sidecar, "{").unwrap();
    assert_eq!(list(json!({}))["unreadable"][0]["source"], PAGE);
    fs::write(&sidecar, good).unwrap();
    for bad in [json!({ "color": "red" }), json!({ "source": "Nowhere" })] {
        assert!(call(&k, &s, "list_highlights", bad).is_err());
    }

    k.trash(&Actor::Human, PAGE, Instant::now()).unwrap();
    let after = list(json!({}));
    assert_eq!(after["total"], total - 1);
    assert!(!after.to_string().contains("jot something down"), "{after}");
}
