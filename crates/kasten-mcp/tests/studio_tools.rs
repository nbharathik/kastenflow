//! The `studio` tool: one tool with a kind. Help is served on demand, a Studio is made from a
//! starter, its files are listed with hashes and written against them, lint says what to fix, and
//! the same rules hold as for every agent write: a file changed since it was read is never written
//! over, nothing is deleted, an ordinary project is not a Studio.

mod common;

use common::{TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::config_keys::{AgentMode, AgentsConfig};
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{Writes, call, call_in, specs};
use serde_json::{Value, json};

fn open() -> (TempDir, Kasten, Session) {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    (v, k, Session::start("claude-code", Instant::now()))
}

fn studio(k: &Kasten, s: &Session, args: Value) -> Result<Value, String> {
    call(k, s, "studio", args)
}

fn made(k: &Kasten, s: &Session) -> String {
    let made = studio(
        k,
        s,
        json!({"kind": "create", "title": "Trip", "starter": "tasks"}),
    )
    .unwrap();
    assert_eq!(made["status"], json!("done"), "{made}");
    made["result"]["folder"].as_str().unwrap().to_owned()
}

fn hash_of(k: &Kasten, s: &Session, folder: &str, path: &str) -> String {
    studio(
        k,
        s,
        json!({"kind": "read", "project": folder, "path": path}),
    )
    .unwrap()["hash"]
        .as_str()
        .unwrap()
        .to_owned()
}

#[test]
fn the_tool_is_one_tool_with_a_kind_and_help_is_served_on_demand() {
    let all = specs();
    let tool = all
        .iter()
        .find(|t| t.name == "studio")
        .expect("studio is listed");
    let kinds = tool.input_schema.to_string();
    for kind in [
        "help", "create", "files", "read", "write", "manifest", "lint",
    ] {
        assert!(kinds.contains(kind), "{kind}");
    }
    assert!(tool.description.len() < 1200, "{}", tool.description.len());
    let (_t, k, s) = open();
    let help = studio(&k, &s, json!({"kind": "help"})).unwrap()["help"]
        .as_str()
        .unwrap()
        .to_owned();
    for needle in [
        "manifest.json",
        "kasten.data",
        "--color-canvas",
        "Allow to run",
        "smart://kit/1/kit.css",
    ] {
        assert!(help.contains(needle), "{needle}");
    }
    assert!(help.len() < 9000, "{}", help.len());
    for private in ["dev/", "ADR", "decisions/"] {
        assert!(!help.contains(private), "{private}");
    }
}

#[test]
fn a_studio_is_made_listed_read_and_written_against_the_hash_it_was_read_with() {
    let (t, k, s) = open();
    let folder = made(&k, &s);
    assert_eq!(folder, "trip");
    let files = studio(&k, &s, json!({"kind": "files", "project": "Trip"})).unwrap();
    let names: Vec<&str> = files["files"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["path"].as_str().unwrap())
        .collect();
    assert_eq!(
        names,
        [
            "app/app.js",
            "app/index.html",
            "app/manifest.json",
            "app/style.css"
        ]
    );
    assert_eq!(files["problems"], json!([]));
    assert_eq!(files["manifest"]["reads"], json!([{"project": "trip"}]));

    let hash = hash_of(&k, &s, "trip", "app/app.js");
    let saved = studio(&k, &s, json!({
        "kind": "write", "project": "trip", "path": "app/app.js", "content": "// v2\n", "base_hash": hash
    }))
    .unwrap();
    assert_eq!(saved["status"], json!("done"), "{saved}");
    assert_eq!(
        std::fs::read_to_string(t.0.join("projects/trip/app/app.js")).unwrap(),
        "// v2\n"
    );
    let stale = studio(&k, &s, json!({
        "kind": "write", "project": "trip", "path": "app/app.js", "content": "// v3\n", "base_hash": hash
    }))
    .unwrap_err();
    assert!(stale.contains("changed since it was read"), "{stale}");
    // A new file needs no hash; the same path again, without one, is refused.
    let added =
        json!({"kind": "write", "project": "trip", "path": "app/more.css", "content": "a { }\n"});
    assert!(studio(&k, &s, added.clone()).is_ok());
    assert!(studio(&k, &s, added).unwrap_err().contains("already there"));
}

#[test]
fn several_files_are_each_a_change_and_the_first_refusal_stops_the_rest() {
    let (_t, k, s) = open();
    made(&k, &s);
    let out = studio(
        &k,
        &s,
        json!({
            "kind": "write", "project": "trip",
            "files": [
                {"path": "app/a.js", "content": "1\n"},
                {"path": "app/b.exe", "content": "x"},
                {"path": "app/c.js", "content": "3\n"},
            ]
        }),
    )
    .unwrap();
    assert_eq!(out["stopped"], json!(true));
    let results = out["results"].as_array().unwrap();
    assert_eq!(results.len(), 2, "{out}");
    assert!(
        results[1]["error"]
            .as_str()
            .unwrap()
            .contains("is not a file"),
        "{out}"
    );
    let files = studio(&k, &s, json!({"kind": "files", "project": "trip"})).unwrap();
    let names: Vec<&str> = files["files"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["path"].as_str().unwrap())
        .collect();
    assert!(
        names.contains(&"app/a.js") && !names.contains(&"app/c.js"),
        "{names:?}"
    );
}

#[test]
fn lint_finds_the_network_the_refused_calls_and_the_files_that_are_not_there() {
    let (_t, k, s) = open();
    made(&k, &s);
    let clean = studio(&k, &s, json!({"kind": "lint", "project": "trip"})).unwrap();
    assert_eq!(clean["ok"], json!(true), "{clean}");

    let hash = hash_of(&k, &s, "trip", "app/app.js");
    studio(&k, &s, json!({
        "kind": "write", "project": "trip", "path": "app/app.js", "base_hash": hash,
        "content": "fetch('https://example.com/x');\nkasten.append({id: 'a', md: 'x'});\nkasten.data.get('k');\n"
    }))
    .unwrap();
    let hash = hash_of(&k, &s, "trip", "app/index.html");
    studio(&k, &s, json!({
        "kind": "write", "project": "trip", "path": "app/index.html", "base_hash": hash,
        "content": "<html><body><img src=\"pic.png\"><script src=\"gone.js\"></script></body></html>"
    }))
    .unwrap();
    let out = studio(&k, &s, json!({"kind": "lint", "project": "trip"})).unwrap();
    assert_eq!(out["ok"], json!(false));
    let text = out["findings"].to_string();
    for needle in [
        "fetch(",
        "kasten.append(",
        "kasten.data needs",
        "gone.js is not a file",
        "needs an alt text",
        "language",
    ] {
        assert!(text.contains(needle), "{needle}: {text}");
    }
}

#[test]
fn a_file_whose_name_begins_with_data_is_looked_for_like_any_other_and_a_data_address_is_not() {
    let (_t, k, s) = open();
    made(&k, &s);
    let hash = hash_of(&k, &s, "trip", "app/index.html");
    studio(&k, &s, json!({
        "kind": "write", "project": "trip", "path": "app/index.html", "base_hash": hash,
        "content": "<html lang=\"en\"><head><title>T</title><meta name=\"viewport\" content=\"width=device-width\"></head><body><img alt=\"\" src=\"data:image/png;base64,AAAA\"><script src=\"data.js\"></script><link rel=\"stylesheet\" href=\"data/more.css\"></body></html>"
    }))
    .unwrap();
    let out = studio(&k, &s, json!({"kind": "lint", "project": "trip"})).unwrap();
    let text = out["findings"].to_string();
    assert!(text.contains("data.js is not a file"), "{text}");
    assert!(text.contains("data/more.css is not a file"), "{text}");
    assert!(!text.contains("data:image"), "{text}");
}

#[test]
fn the_manifest_is_checked_without_being_written() {
    let (_t, k, s) = open();
    made(&k, &s);
    let bad = studio(
        &k,
        &s,
        json!({"kind": "manifest", "content": "{\"name\":\"A\",\"reads\":[{}]}"}),
    )
    .unwrap();
    assert_eq!(bad["ok"], json!(false));
    assert!(bad["problems"].to_string().contains("exactly one"));
    let own = studio(&k, &s, json!({"kind": "manifest", "project": "trip"})).unwrap();
    assert_eq!(own["ok"], json!(true), "{own}");
}

#[test]
fn an_ordinary_project_is_not_a_studio_and_review_holds_a_write() {
    let (t, k, s) = open();
    let plain = call(&k, &s, "create_project", json!({"title": "Garden"})).unwrap();
    assert_eq!(plain["status"], json!("done"), "{plain}");
    let err = studio(&k, &s, json!({"kind": "files", "project": "garden"})).unwrap_err();
    assert!(err.contains("not a Studio"), "{err}");
    assert!(
        studio(&k, &s, json!({"kind": "create"}))
            .unwrap_err()
            .contains("needs a title")
    );
    assert!(
        studio(
            &k,
            &s,
            json!({"kind": "create", "title": "X", "starter": "nope"})
        )
        .unwrap_err()
        .contains("no starter")
    );

    made(&k, &s);
    let mut config = k.config();
    config.agents = Some(AgentsConfig {
        mode: Some(AgentMode::Review),
        ..AgentsConfig::default()
    });
    k.set_config(config).unwrap();
    let held = call_in(
        &k,
        &s,
        Writes::Direct,
        "studio",
        json!({"kind": "write", "project": "trip", "path": "app/new.js", "content": "1\n"}),
    )
    .unwrap();
    assert_eq!(held["status"], json!("pending_review"), "{held}");
    assert!(!t.0.join("projects/trip/app/new.js").exists());
}
