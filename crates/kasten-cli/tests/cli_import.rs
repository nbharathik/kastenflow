//! `kastenflow import` over an export of each app: looking first writes
//! nothing, the import brings what the look said, and Undo takes all of it.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use kasten_core::{Instant, Kasten, ulid_at};
use serde_json::Value;

struct Dir(PathBuf);

impl Drop for Dir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn run(dir: &Path, args: &[&str]) -> String {
    let out = Command::new(env!("CARGO_BIN_EXE_kastenflow"))
        .args(args)
        .arg("--vault")
        .arg(dir.join("vault"))
        .env_remove("KASTEN_VAULT")
        // A person types these, though a coding agent may run the tests.
        .env_remove("KASTEN_AGENT")
        .env_remove("CLAUDECODE")
        .env_remove("CODEX_SANDBOX")
        .env_remove("CODEX_SANDBOX_NETWORK_DISABLED")
        .env_remove("OPENCODE")
        .env_remove("GEMINI_CLI")
        .env_remove("CURSOR_AGENT")
        .env_remove("COPILOT_CLI")
        .env("KASTEN_CONFIG_DIR", dir.join("config"))
        .output()
        .unwrap();
    let said = String::from_utf8_lossy(&out.stdout).into_owned();
    assert!(
        out.status.success(),
        "{args:?}: {said}{}",
        String::from_utf8_lossy(&out.stderr)
    );
    said
}

/// Every file of the folder with its bytes, but for the app's and git's own.
fn files(root: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut out = BTreeMap::new();
    let mut open = vec![root.to_owned()];
    while let Some(dir) = open.pop() {
        for entry in fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if [".git", ".kasten"].iter().any(|own| path.ends_with(own)) {
                continue;
            }
            if path.is_dir() {
                open.push(path);
            } else {
                out.insert(path.clone(), fs::read(&path).unwrap());
            }
        }
    }
    out
}

#[test]
fn a_look_writes_nothing_and_says_what_the_import_then_does() {
    let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/import");
    for (name, kind) in [
        ("apple-notes", "markdown"),
        ("bear", "markdown"),
        ("evernote", "evernote"),
        ("heptabase", "heptabase"),
        ("logseq", "logseq"),
        ("notion", "notion"),
        ("notion-rich", "notion"),
        ("obsidian", "obsidian"),
        ("obsidian-rich", "obsidian"),
        ("roam", "roam"),
    ] {
        let id = ulid_at(Instant::now().millis);
        let dir = Dir(std::env::temp_dir().join(format!("kasten-cli-import-{id}")));
        let vault = dir.0.join("vault");
        Kasten::init(&vault, "Notes").unwrap();
        let source = fixtures.join(name);
        let source = source.to_str().unwrap();
        let (before, exported) = (files(&vault), files(Path::new(source)));

        let look: Value =
            serde_json::from_str(&run(&dir.0, &["import", source, "--dry-run", "--json"])).unwrap();
        assert!(files(&vault) == before, "{name}: looking wrote something");
        assert_eq!(look["kind"], kind, "{name}");

        let done: Value =
            serde_json::from_str(&run(&dir.0, &["import", source, "--kind", kind, "--json"]))
                .unwrap();
        for count in [
            "notes",
            "days",
            "daysAppended",
            "boards",
            "files",
            "tags",
            "pictures",
            "todos",
        ] {
            assert_eq!(done["summary"][count], look[count], "{name}: {count}");
        }
        assert!(files(&vault).len() > before.len(), "{name}");
        assert!(
            files(Path::new(source)) == exported,
            "{name}: the export changed"
        );

        run(&dir.0, &["undo", done["commit"].as_str().unwrap()]);
        assert!(files(&vault) == before, "{name}: Undo left something");
    }
}
