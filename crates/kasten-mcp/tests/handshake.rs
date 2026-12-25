//! Which build is this? An agent that kept an older server running offers an older tool list than the app ships, so
//! the server says its build: in `server_status`, in the version it announces, and in a file each connection leaves
//! in the cache for the app to compare with its own build.

mod common;

use std::time::Duration;

use common::{Client, vault};
use kasten_core::agent::{Session, load_mcp_seen};
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{call, specs};
use serde_json::{Value, json};

#[test]
fn the_status_carries_the_build_block() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("kasten-chat", Instant::now());
    let status = call(&k, &s, "server_status", Value::Null).unwrap();
    let build = &status["build"];
    assert_eq!(build["version"], json!(kasten_core::VERSION), "{build}");
    assert_eq!(build["tools"], json!(specs().len()), "{build}");
    for hash in ["router_hash", "tools_hash", "instructions_hash"] {
        assert_eq!(
            build[hash].as_str().map(str::len),
            Some(16),
            "{hash}: {build}"
        );
    }
    assert_eq!(build["transport"], json!("in-process"));
    let (tools, router_hash) = kasten_mcp::build::shipped();
    assert_eq!(build["router_hash"], json!(router_hash));
    assert_eq!(build["tools"], json!(tools));
    assert_eq!(
        build["announced"],
        json!(format!("{}+r{}", kasten_core::VERSION, &router_hash[..8]))
    );
}

#[test]
fn the_tools_hash_follows_what_is_listed_and_the_router_hash_does_not() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let s = Session::start("kasten-chat", Instant::now());
    let before = call(&k, &s, "server_status", Value::Null).unwrap();
    std::thread::sleep(Duration::from_millis(200));
    std::fs::write(
        v.0.join(".kasten/config.yaml"),
        "name: Dev vault\nplugins:\n  latex: true\n",
    )
    .unwrap();
    std::thread::sleep(Duration::from_millis(200));
    let after = call(&k, &s, "server_status", Value::Null).unwrap();
    assert_ne!(before["build"]["tools_hash"], after["build"]["tools_hash"]);
    assert_eq!(
        before["build"]["router_hash"],
        after["build"]["router_hash"]
    );
    // What an agent is told first is the same whatever is on, so its provider can keep it.
    assert_eq!(
        before["build"]["instructions_hash"],
        after["build"]["instructions_hash"]
    );
}

#[test]
fn over_mcp_the_server_announces_its_hash_and_names_its_transport() {
    let v = vault();
    let mut c = Client::start(&v.0, "claude-code");
    let (_, router_hash) = kasten_mcp::build::shipped();
    assert_eq!(
        c.server_version,
        format!("{}+r{}", kasten_core::VERSION, &router_hash[..8])
    );
    let status = c.call("server_status", json!({})).unwrap();
    assert_eq!(status["build"]["transport"], json!("stdio"), "{status}");
    assert_eq!(status["build"]["router_hash"], json!(router_hash));
}

#[test]
fn a_connection_leaves_the_build_it_was_offered_once_and_looking_at_the_status_leaves_nothing() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    assert!(load_mcp_seen(&v.0).is_none(), "no client yet");
    let mut c = Client::start(&v.0, "claude-code");
    // The notification that the handshake is done is handled as the server gets to it.
    c.tools();
    let mut seen = load_mcp_seen(&v.0);
    for _ in 0..50 {
        if seen.is_some() {
            break;
        }
        std::thread::sleep(Duration::from_millis(100));
        seen = load_mcp_seen(&v.0);
    }
    let seen = seen.expect("the connection left its build in the cache");
    let (tools, router_hash) = kasten_mcp::build::shipped();
    assert_eq!(seen.tools, tools);
    assert_eq!(seen.router_hash, router_hash);
    assert_eq!(seen.version, kasten_core::VERSION);
    assert!(seen.seen_at > 0);

    // Calls and the status do not write it again: only a new connection does.
    c.call("server_status", json!({})).unwrap();
    c.call("server_status", json!({})).unwrap();
    assert_eq!(load_mcp_seen(&v.0), Some(seen));
    // It is a cache file, not a note: the vault's history and files are as they were.
    assert!(k.dirty().unwrap().is_empty());
}
