//! Asking a program for its version and whether it is signed in: it runs in an
//! empty folder of its own, never in the vault or the person's home, with the
//! limits a chat has, and nothing of it stays. The program is a small shell
//! script, never a coding agent.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use crate::chat::cli::Agent;
use crate::chat::cli::detect::{list, test};
use crate::chat::cli::prefs::{AgentPrefs, AllPrefs};

/// Notes where it runs, what is there and what it was given, then answers as
/// a CLI that is signed in. It writes a file only where nothing is yet, so a
/// run in the wrong folder leaves nothing in it.
const PROGRAM: &str = r#"#!/bin/sh
here=$(dirname "$0")
found=$(ls -A)
{ echo "cwd=$(pwd -P)"; echo "found=$found" | tr '\n' ' '; echo; env; } >> "$here/seen.txt"
[ -z "$found" ] && echo mine > written-by-it.txt
case "$1" in
  --version) echo "2.1.211" ;;
  *) echo "Signed in" ;;
esac
"#;

/// A folder of the test's own, with the program in it.
fn with_program(name: &str) -> (PathBuf, AgentPrefs) {
    let dir =
        std::env::temp_dir().join(format!("kasten-agent-asked-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let program = dir.join("agent");
    fs::write(&program, PROGRAM).unwrap();
    fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
    let prefs = AgentPrefs {
        command: program.display().to_string(),
        ..AgentPrefs::default()
    };
    (dir, prefs)
}

/// What the program noted, and the folders it ran in.
fn seen(dir: &Path) -> (String, Vec<PathBuf>) {
    let text = fs::read_to_string(dir.join("seen.txt")).unwrap();
    let places = text
        .lines()
        .filter_map(|l| l.strip_prefix("cwd="))
        .map(PathBuf::from)
        .collect();
    (text, places)
}

#[test]
fn a_test_runs_in_an_empty_folder_that_goes_away() {
    let (dir, prefs) = with_program("test");
    let check = test(Agent::OpenCode, &prefs);
    assert!(check.ok, "{}", check.message);
    assert_eq!(check.version.as_deref(), Some("2.1.211"));
    assert_eq!(check.signed_in, Some(true));

    let (text, places) = seen(&dir);
    assert_eq!(places.len(), 2, "its version, then the sign-in: {text}");
    for place in &places {
        assert!(!place.exists(), "it ran in {}", place.display());
    }
    assert!(text.contains("\nfound= \n"), "it found something: {text}");
    // The same limits as a chat, and nothing that says where the vault is.
    for limit in [
        "OPENCODE_DISABLE_PROJECT_CONFIG=true",
        "OPENCODE_DISABLE_AUTOUPDATE=true",
        "OPENCODE_PERMISSION=",
    ] {
        assert!(text.contains(limit), "{limit} is missing: {text}");
    }
    assert!(!text.contains("OPENCODE_CONFIG_CONTENT"), "{text}");
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn the_list_asks_for_the_versions_in_an_empty_folder_too() {
    let (dir, prefs) = with_program("list");
    let mut all = AllPrefs::default();
    for agent in Agent::ALL {
        all.set(agent, prefs.clone());
    }
    let listed = list(&all);
    assert!(
        listed
            .iter()
            .all(|a| a.version.as_deref() == Some("2.1.211")),
        "{listed:?}"
    );
    let (text, places) = seen(&dir);
    assert_eq!(places.len(), Agent::ALL.len(), "{text}");
    for place in &places {
        assert!(!place.exists(), "it ran in {}", place.display());
    }
    fs::remove_dir_all(&dir).unwrap();
}
