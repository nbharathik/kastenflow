//! The build an agent's server last announced is kept in the cache, so the app can tell when the agent runs an older
//! server than the app ships, and say so once.

use std::fs;

use crate::common::dev_vault;
use kasten_core::agent::{McpSeen, load_mcp_seen, mcp_stale_warning, save_mcp_seen};

fn seen(tools: usize, hash: &str) -> McpSeen {
    McpSeen {
        version: "1.2.5".to_owned(),
        tools,
        router_hash: hash.to_owned(),
        client: "claude-code".to_owned(),
        seen_at: 7,
    }
}

#[test]
fn the_seen_build_is_kept_in_the_cache_and_read_back() {
    let t = dev_vault();
    assert!(load_mcp_seen(t.vault.root()).is_none(), "nothing seen yet");
    save_mcp_seen(t.vault.root(), &seen(120, "abc")).unwrap();
    assert!(t.vault.root().join(".kasten/cache/mcp-seen.json").is_file());
    assert_eq!(load_mcp_seen(t.vault.root()), Some(seen(120, "abc")));
    // The cache holds no note: nothing in the vault's notes changed.
    assert!(
        !t.vault
            .notes()
            .unwrap()
            .iter()
            .any(|n| n.path.contains("mcp-seen"))
    );
}

#[test]
fn a_file_that_does_not_parse_is_no_build_seen() {
    let t = dev_vault();
    let path = t.vault.root().join(".kasten/cache");
    fs::create_dir_all(&path).unwrap();
    fs::write(path.join("mcp-seen.json"), "{ broken").unwrap();
    assert!(load_mcp_seen(t.vault.root()).is_none());
}

#[test]
fn the_warning_comes_only_on_a_mismatch() {
    // The same build: nothing to say.
    assert_eq!(mcp_stale_warning(&seen(120, "abc"), 120, "abc"), None);
    // Fewer tools: older, and the count is in the sentence.
    let older = mcp_stale_warning(&seen(90, "abc"), 120, "abc").unwrap();
    assert!(
        older.contains("older KastenFlow server (90 tools)"),
        "{older}"
    );
    assert!(older.starts_with("Claude Code is using"), "{older}");
    assert!(older.ends_with("Copy the setup line."), "{older}");
    // A different router with as many tools is also not this build.
    assert!(mcp_stale_warning(&seen(120, "other"), 120, "abc").is_some());
    // More tools than the app has is a newer server, not an older one: but the router still differs.
    assert!(mcp_stale_warning(&seen(130, "newer"), 120, "abc").is_some());
}

#[test]
fn an_agent_that_is_not_claude_code_is_named_plainly() {
    let mut other = seen(90, "abc");
    other.client = "codex".to_owned();
    let said = mcp_stale_warning(&other, 120, "abc").unwrap();
    assert!(said.starts_with("An agent is using"), "{said}");
}
