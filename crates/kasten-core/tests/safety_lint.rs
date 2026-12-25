//! The data-safety rules, checked over every Rust file in the workspace
//! (test code aside): history is never rewritten, the working tree is
//! never forced over, the app never restarts without writing first, and
//! every delete is one this list names with its reason. A new delete, reset
//! or forced checkout fails here until it is reviewed and added.

use std::fs;
use std::path::{Path, PathBuf};

/// A pattern the rules forbid, with the places allowed to use it and why.
struct Rule {
    pattern: &'static str,
    why: &'static str,
    allowed: &'static [(&'static str, usize, &'static str)],
}

const RULES: &[Rule] = &[
    Rule {
        pattern: "ResetType",
        why: "history only grows: no git reset",
        allowed: &[],
    },
    Rule {
        pattern: ".reset(",
        why: "history only grows: no git reset",
        allowed: &[(
            "app/src-tauri/src/chat/commands.rs",
            1,
            "clears a chat thread in memory, not git",
        )],
    },
    Rule {
        pattern: "+refs",
        why: "the remote is never forced, and no ref is overwritten",
        allowed: &[],
    },
    Rule {
        pattern: "format!(\"+",
        why: "a refspec that starts with + forces the ref it names",
        allowed: &[
            (
                "crates/kasten-core/src/history/fetch.rs",
                1,
                "Kasten's own ref for what a fetch found, which only Get latest reads, as git moves a remote-tracking branch; never a branch",
            ),
            (
                "crates/kasten-core/src/diff.rs",
                1,
                "an added line in a shown diff, not a refspec",
            ),
        ],
    },
    Rule {
        pattern: "force_push",
        why: "the remote is never forced",
        allowed: &[],
    },
    Rule {
        pattern: ".force()",
        why: "a checkout never overwrites files in the vault",
        allowed: &[
            (
                "crates/kasten-core/src/history/copying.rs",
                1,
                "checks out into the fresh folder of a copy Kasten just made for an agent, never the vault",
            ),
            (
                "crates/kasten-core/src/history/bundle.rs",
                1,
                "checks out into a fresh hidden folder Kasten just made, before it becomes the vault",
            ),
            (
                "crates/kasten-core/src/history/fetch.rs",
                1,
                "checks out into a fresh hidden folder Kasten just made, before it becomes the vault",
            ),
        ],
    },
    Rule {
        pattern: ".restart()",
        why: "restarting must write open pages first: use request_restart",
        allowed: &[],
    },
    Rule {
        pattern: "remove_dir_all",
        why: "nothing deletes content",
        allowed: &[
            (
                "crates/kasten-mcp/src/smart_draw/browser.rs",
                1,
                "the folder in the temporary place that this one picture of a smart page was drawn in, which it made itself",
            ),
            (
                "crates/kasten-core/src/engine/guard/copy.rs",
                2,
                "the copy of the vault Kasten made for an agent to work in, in a folder outside the vault: a half-made one, or one whose changes the person took over or let go; only a folder with the marker file Kasten put there",
            ),
            (
                "crates/kasten-core/src/engine/guard/shelter.rs",
                1,
                "the second hold on the history in the app's own folder outside the vault, once the vault's history has all of it",
            ),
            (
                "crates/kasten-core/src/history/bundle.rs",
                2,
                "the scratch repository a check made, and a half-built restore Kasten made, both in folders of its own",
            ),
            (
                "crates/kasten-core/src/engine/backup_trial.rs",
                1,
                "the folder the backup was restored to for a moment to be compared, made by Kasten in the app's cache",
            ),
            (
                "crates/kasten-core/src/history/fetch.rs",
                2,
                "a half-built restore in the hidden folder Kasten made for it, and the scratch copy a check of the backup fetched into a folder of its own",
            ),
            (
                "crates/kasten-core/src/history/renew.rs",
                1,
                "the folder in the local cache a history from the backup was fetched into, once it took its place or could not",
            ),
            (
                "crates/kasten-core/src/history/packing.rs",
                2,
                "the folder in the local cache a pack of the history was made in: this run's, or one a stopped run left",
            ),
            (
                "crates/kasten-core/src/engine/stage/mod.rs",
                1,
                "a chat's staged changes in the local cache, never vault content",
            ),
            (
                "crates/kasten-core/benches/core.rs",
                2,
                "the benchmark's own generated vault under the system temp folder",
            ),
            (
                "crates/kasten-core/benches/core/database.rs",
                1,
                "the benchmark's own generated vault under the system temp folder",
            ),
            (
                "crates/kasten-core/benches/core/finding.rs",
                1,
                "the benchmark's own generated vault under the system temp folder",
            ),
            (
                "crates/kasten-core/benches/core/saves.rs",
                1,
                "the benchmark's own history-enabled copy of its generated vault under the system temp folder",
            ),
            (
                "app/src-tauri/src/studio/tests_serving.rs",
                1,
                "a test's own data folder under the system temp folder (the file is a test module, declared under #[cfg(test)])",
            ),
            (
                "app/src-tauri/src/drops.rs",
                1,
                "copies of files an earlier drop staged in the app's own cache for Import, never the files they came from",
            ),
            (
                "app/src-tauri/src/import_zip.rs",
                2,
                "what an earlier zip, or one that failed or was stopped half way, was unpacked to in the app's own cache for Import, never the zip itself",
            ),
            (
                "app/src-tauri/src/plugins/clean.rs",
                1,
                "a plugin's own payload folder in the app's data (a half-unpacked copy, the copy an upgrade replaces, or the whole payload when a person removes the plugin's download): a copy of a pinned download, never anything in the vault",
            ),
            (
                "app/src-tauri/src/chat/cli/empty_folder.rs",
                1,
                "the empty folder with a name nobody can guess that the app made in the system's temporary folder for a program that is only asked its version or whether it is signed in",
            ),
            (
                "app/src-tauri/src/plugins/latex/cache.rs",
                1,
                "leftovers inside one LaTeX build's own cache folder (.kasten/cache/latex/<hash>/, never committed, rebuilt from the document's folder at the next build); refuses any path that is not strictly below that folder and never follows a link",
            ),
        ],
    },
    Rule {
        pattern: "remove_file",
        why: "nothing deletes content",
        allowed: &[
            (
                "crates/kasten-core/src/automation/ledger.rs",
                1,
                "the record of an automation's old run in the app's own data on this computer, past the hundred kept of each and never one that waits or runs; nothing of the vault",
            ),
            (
                "crates/kasten-core/src/engine/guard/copy_apply.rs",
                1,
                "a file the person said the agent's moved one takes the place of, whose bytes history holds, under the op's rollback",
            ),
            (
                "crates/kasten-core/src/history/copying.rs",
                1,
                "a settings file that cannot be read, in the copy of the vault Kasten just made for an agent, never in the vault",
            ),
            (
                "app/src-tauri/src/downloads.rs",
                3,
                "the file a download is written to until it is whole, under a name of its own in the Downloads folder, and the empty file that kept the real name free for it (made there with create_new a moment before); never a file that was there",
            ),
            (
                "app/src-tauri/src/downloads/folder.rs",
                1,
                "the files an export of a folder made itself (with create_new) in a folder of its own in Downloads, when it is stopped before it is whole; what anything else put there stays",
            ),
            (
                "crates/slides-cli/src/drawn.rs",
                1,
                "the temporary file `slides` was writing when it could not finish",
            ),
            (
                "app/src-tauri/src/import_zip.rs",
                1,
                "a zip found inside a zip of notes, once unpacked, in the app's own cache; never the zip a person picked",
            ),
            (
                "crates/kasten-core/src/agent/live.rs",
                1,
                "the file that says an agent is connected and what it is doing (.kasten/cache/agents/, never committed), once the connection is over or nothing was heard of it for a day",
            ),
            (
                "crates/kasten-core/src/atomic.rs",
                5,
                "the temporary file of an atomic write, and ones interrupted writes left an hour or more ago",
            ),
            (
                "crates/kasten-core/src/engine/guard/files.rs",
                1,
                "a file for agents that holds nothing but what KastenFlow wrote in it, when the person takes those out; history keeps it",
            ),
            (
                "crates/kasten-core/src/import/unfinished.rs",
                2,
                "a file an import wrote before the app or the computer stopped in it, only while it is still as the import wrote it and only where nothing was before, and the note of what that import was writing (.kasten/cache/import.json, never committed)",
            ),
            (
                "crates/kasten-core/src/bridge/files.rs",
                1,
                "a request, an answer, the shared selection or a link in the mailbox (.kasten/cache/bridge/, never committed): the request once it is taken up or has gone unanswered, the answer once it is read or too old, the selection when the app closes or no client has asked for two minutes; refuses any path that is not strictly inside the mailbox and removes a link itself, never what it points to",
            ),
            (
                "crates/kasten-core/src/engine/backup_file.rs",
                4,
                "a half-written backup file, an old one whose history the new, checked file holds, or an old ZIP of plain files Kasten made beside them",
            ),
            (
                "crates/kasten-core/src/engine/plain_copy.rs",
                1,
                "a half-written ZIP of plain files beside the backup files",
            ),
            (
                "crates/kasten-core/src/engine/empty_trash.rs",
                1,
                "a trashed file whose bytes history holds at HEAD, when a person empties the trash",
            ),
            (
                "crates/kasten-core/src/engine/voice.rs",
                1,
                "the sound of a slide the person recorded again or took away, only while history holds its very bytes at HEAD",
            ),
            (
                "crates/kasten-core/src/engine/latest.rs",
                1,
                "Get latest's own journal in the cache",
            ),
            (
                "crates/kasten-core/src/engine/latest_apply.rs",
                1,
                "a file the backup's history removed, only while it holds what this vault's last commit does, so history keeps it",
            ),
            (
                "crates/kasten-core/src/engine/undo_steps.rs",
                1,
                "a file the undone commit made and nothing changed since; its text stays in that commit",
            ),
            (
                "crates/kasten-core/src/old_text/mod.rs",
                2,
                "the search in old versions' own files in the cache (never committed): what it found in history, once a person turns it off, and the mark that it is off, once it is on again; history itself is not touched",
            ),
            (
                "crates/kasten-core/src/hard_links.rs",
                2,
                "the two empty files the hard-link probe itself just made in .kasten/ (create_new, so never a file that was there), removed at once",
            ),
            (
                "crates/kasten-core/src/history/locks.rs",
                3,
                "lock files Kasten made",
            ),
            (
                "crates/kasten-core/src/history/packing.rs",
                2,
                "git's small file of one version, once a pack in .git holds the same version and was read back whole (the second is the retry for a read-only file on Windows): no version goes",
            ),
            (
                "crates/kasten-core/src/engine/away.rs",
                1,
                "Kasten's note in the cache of the pages whose entry is not made yet, once none is left",
            ),
            (
                "crates/kasten-core/src/in_use.rs",
                4,
                "the retry for a file another program has open: it deletes nothing by itself, and each of its callers is in this list",
            ),
            (
                "crates/kasten-core/src/rollback.rs",
                1,
                "a file the failed op itself made",
            ),
            (
                "crates/kasten-mcp/src/setup_files.rs",
                1,
                "the copy written beside an AI app's settings file, when putting it in place failed",
            ),
            (
                "crates/kasten-core/src/underway.rs",
                3,
                "the notes of a change under way in Kasten's own cache, once it is done; and a file an agent's change or a batch had just made when its program was ended, in no commit and only while it still holds exactly what that change wrote",
            ),
            (
                "app/src-tauri/src/plugins/clean.rs",
                1,
                "a download of a plugin's payload that did not check out: a file the installer wrote in the app's own data folder, never anything in the vault",
            ),
            (
                "app/src-tauri/src/mcp_setup/mod.rs",
                1,
                "Connect an app's own `.kastenflow-new` file beside another app's settings, after a write that failed; the settings file itself is never removed, and a backup was made first",
            ),
            (
                "app/src-tauri/src/plugins/latex/cache.rs",
                2,
                "a file or a link left inside one LaTeX build's own cache folder (.kasten/cache/latex/<hash>/, never committed, rebuilt from the document's folder at the next build); refuses any path that is not strictly below that folder, removes a link itself and never what it points to",
            ),
            (
                "app/src-tauri/src/chat/store/remove.rs",
                1,
                "the app's own copy of a chat the person deleted (one by one, or archived chats they named in a bulk delete: a list size only archives, it never deletes), of an attachment they took off a message or whose last chat they deleted, or the half-written temporary file of a save that failed: files in the app's data folder, never anything in the vault, and never on a cap, a timer or at start; only a plain file under the folder it is given",
            ),
            (
                "app/src-tauri/src/calendars/store.rs",
                2,
                "the cached copy of a calendar feed and what its server said about it, in the app's cache folder, when the person removes that calendar: re-fetched from the feed, never anything in the vault",
            ),
        ],
    },
];

fn workspace() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// Every Rust source file outside test folders and build output.
fn sources(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if path.is_dir() {
            if !matches!(
                name.as_str(),
                "target" | "node_modules" | "tests" | "gen" | ".git" | "dist"
            ) {
                sources(&path, out);
            }
        } else if name.ends_with(".rs") && !name.ends_with("_tests.rs") && name != "tests.rs" {
            out.push(path);
        }
    }
}

/// The file's lines outside `#[cfg(test)]` items, with their numbers.
fn live_lines(text: &str) -> Vec<(usize, &str)> {
    let lines: Vec<&str> = text.lines().collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < lines.len() {
        if lines[i].trim() == "#[cfg(test)]" {
            // Skip the item the attribute is on: to its closing brace, or
            // one line when it has none.
            i += 1;
            let mut depth = 0i32;
            let mut opened = false;
            while i < lines.len() {
                let line = lines[i];
                depth += line.matches('{').count() as i32 - line.matches('}').count() as i32;
                opened |= line.contains('{');
                i += 1;
                if (opened && depth <= 0) || (!opened && line.trim_end().ends_with(';')) {
                    break;
                }
            }
            continue;
        }
        out.push((i + 1, lines[i]));
        i += 1;
    }
    out
}

#[test]
fn every_delete_reset_and_forced_write_is_one_the_rules_allow() {
    let root = workspace();
    let mut files = Vec::new();
    for dir in ["crates", "app/src-tauri/src"] {
        sources(&root.join(dir), &mut files);
    }
    assert!(files.len() > 100, "found only {} files", files.len());
    let me = Path::new(file!()).file_name().unwrap().to_owned();
    let mut problems = Vec::new();
    for file in &files {
        if file.file_name() == Some(me.as_os_str()) {
            continue;
        }
        let rel = file
            .strip_prefix(&root)
            .unwrap_or(file)
            .to_string_lossy()
            .replace('\\', "/");
        let text = fs::read_to_string(file).unwrap();
        let live = live_lines(&text);
        for rule in RULES {
            let found: Vec<usize> = live
                .iter()
                .filter(|(_, line)| {
                    !line.trim_start().starts_with("//") && line.contains(rule.pattern)
                })
                .map(|(n, _)| *n)
                .collect();
            let allowed = rule
                .allowed
                .iter()
                .find(|(path, _, _)| rel.ends_with(path))
                .map_or(0, |(_, n, _)| *n);
            // Exactly as many as allowed: a new one needs review, and an
            // allowance nothing uses any more goes.
            if found.len() != allowed {
                problems.push(format!(
                    "{rel} lines {found:?}: `{}` ({}); allowed here {allowed} time(s)",
                    rule.pattern, rule.why
                ));
            }
        }
    }
    assert!(
        problems.is_empty(),
        "Review these, then allow them with a reason:\n{}",
        problems.join("\n")
    );
}

#[test]
fn skips_only_the_test_items() {
    let text = "fn a() { remove_file(); }\n#[cfg(test)]\nuse x;\nfn b() {}\n#[cfg(test)]\nmod tests {\n    fn c() { remove_file(); }\n}\nfn d() {}\n";
    let kept: Vec<&str> = live_lines(text).into_iter().map(|(_, l)| l).collect();
    assert_eq!(
        kept,
        ["fn a() { remove_file(); }", "fn b() {}", "fn d() {}"]
    );
}
