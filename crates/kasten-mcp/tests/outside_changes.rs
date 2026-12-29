//! What another program writes into the vault while an agent works is found by
//! the agent, also with the app closed.

mod common;

use std::fs;
use std::thread::sleep;
use std::time::{Duration, Instant};

use common::{Client, vault};
use serde_json::json;

#[test]
fn a_note_another_program_adds_is_found() {
    let v = vault();
    let mut c = Client::start(&v.0, "claude-code");
    let find = json!({"query": "marmalade"});
    let before = c.call("search", find.clone()).unwrap();
    assert!(!before.to_string().contains("breakfast"), "{before}");

    fs::write(v.0.join("inbox/breakfast.md"), "Toast with marmalade.\n").unwrap();
    let since = Instant::now();
    loop {
        let found = c.call("search", find.clone()).unwrap();
        if found.to_string().contains("inbox/breakfast.md") {
            break;
        }
        assert!(since.elapsed() < Duration::from_secs(20), "{found}");
        sleep(Duration::from_millis(200));
    }
}
