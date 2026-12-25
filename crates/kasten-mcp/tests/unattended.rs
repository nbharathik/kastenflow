//! An agent that works while nobody watches: it may read and propose, and
//! nothing it calls, by any way, changes the vault or its history.

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::Mutex;

use common::{Client, vault};
use kasten_core::agent::{ChangeSet, Session};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::specs;
use kasten_mcp::unattended::{call_unattended, open_set, unattended_names, unattended_specs};
use serde_json::{Value, json};

const WELCOME: &str = "library/welcome-to-kasten.md";

/// Every file of the vault, its history included, byte for byte. Left out is
/// what may differ: the cache (the change set is in it), git's own index of
/// looked-at files, and the proposals that wait in Review.
fn everything(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(root: &Path, dir: &Path, into: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path
                .strip_prefix(root)
                .unwrap()
                .to_string_lossy()
                .replace('\\', "/");
            if [".kasten/cache", ".kasten/proposals", ".git/index"].contains(&name.as_str()) {
                continue;
            }
            if path.is_dir() {
                walk(root, &path, into);
            } else {
                into.insert(name, fs::read(&path).unwrap());
            }
        }
    }
    let mut all = BTreeMap::new();
    walk(root, root, &mut all);
    all
}

/// The files that are not the same in both.
fn different(a: &BTreeMap<String, Vec<u8>>, b: &BTreeMap<String, Vec<u8>>) -> Vec<String> {
    a.keys()
        .chain(b.keys())
        .filter(|name| a.get(*name) != b.get(*name))
        .cloned()
        .collect()
}

fn proposals(root: &Path) -> usize {
    fs::read_dir(root.join(".kasten/proposals")).map_or(0, |dir| {
        dir.filter(|e| e.as_ref().is_ok_and(|e| e.path().extension().is_some()))
            .count()
    })
}

fn run(k: &Kasten) -> (Session, ChangeSet) {
    let session = Session::named("automation: Weekly review", Instant::now());
    let set = k.begin_changes(&session, Instant::now());
    (session, set)
}

/// Arguments that would do something, for the tools that are allowed and for
/// the worst of the others.
fn arguments(tool: &str) -> Value {
    match tool {
        "search" => json!({"query": "kasten"}),
        "list_notes" | "list_tasks" | "list_projects" | "list_tags" | "list_collections"
        | "list_references" | "find_duplicates" | "get_journal" => json!({}),
        "project_outline" => json!({"project": "photo-organiser"}),
        "query_tag" => json!({"tag": "book"}),
        "capture" => json!({"markdown": "A thought"}),
        "create_note" => json!({"type": "page", "title": "Week 12", "body": "Text\n"}),
        "append" => json!({"note": WELCOME, "markdown": "More."}),
        "update_props" => json!({"note": WELCOME, "props": {"rating": 3}}),
        "add_tags" | "remove_tags" => json!({"note": WELCOME, "tags": ["kasten"]}),
        "journal_append" => json!({"markdown": "A line"}),
        "move_note" => json!({"note": WELCOME, "project": "photo-organiser"}),
        "widget" => json!({"action": "help"}),
        "undo_session" => json!({}),
        "use_tool" => json!({"name": "trash_note", "arguments": {"note": WELCOME}}),
        "batch" => json!({"changes": [{"tool": "trash_note", "arguments": {"note": WELCOME}}]}),
        "find_tools" => json!({"query": "trash"}),
        _ => json!({"note": WELCOME}),
    }
}

#[test]
fn no_tool_changes_the_vault_or_its_commits() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let (session, set) = run(&k);
    let set = Mutex::new(set);
    let mut before = everything(&v.0);
    for tool in specs() {
        // A move cannot be shown in a change set: it waits in Review, whose own files are kept in history.
        if tool.name == "move_note" {
            let head = k.log(None, 1).unwrap()[0].id.clone();
            call_unattended(&k, &session, &set, "move_note", arguments("move_note")).unwrap();
            let log = k.log(None, 2).unwrap();
            assert_eq!(log[1].id, head, "one commit");
            for file in k.commit_changes(&log[0].id).unwrap() {
                assert!(file.path.starts_with(".kasten/proposals/"), "{}", file.path);
            }
            let after = everything(&v.0);
            let differ = different(&before, &after);
            assert!(differ.iter().all(|f| f.starts_with(".git/")), "{differ:?}");
            before = after;
            continue;
        }
        let done = call_unattended(&k, &session, &set, &tool.name, arguments(&tool.name));
        if unattended_names().contains(&tool.name.as_str()) {
            // Those that name a section or a block that is not there are refused by the tool.
            if !["replace_section", "edit_page"].contains(&tool.name.as_str()) {
                assert!(done.is_ok(), "{}: {:?}", tool.name, done.err());
            }
        } else {
            let why = done.err().expect("a tool that is not listed is refused");
            assert!(why.contains("a run nobody watches"), "{}: {why}", tool.name);
        }
        let differ = different(&before, &everything(&v.0));
        assert!(differ.is_empty(), "{} changed {differ:?}", tool.name);
    }
    let staged = set.lock().unwrap().clone();
    assert!(staged.paths().contains(&WELCOME.to_owned()));
    assert_eq!(proposals(&v.0), 1, "only the move waits in Review");
}

#[test]
fn a_page_hidden_from_ai_is_neither_told_of_nor_changed() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let title = k.read(WELCOME).unwrap().meta.title;
    k.set_hidden_from_ai(&Actor::Human, WELCOME, Some(true), Instant::now())
        .unwrap();
    let (session, set) = run(&k);
    let set = Mutex::new(set);
    for name in unattended_names() {
        let args = arguments(name);
        let names_it = args.to_string().contains(WELCOME);
        let done = call_unattended(&k, &session, &set, name, args);
        assert!(!(names_it && done.is_ok()), "{name} took a hidden page");
        let told = match done {
            Ok(called) => called.value.to_string(),
            Err(why) => why.replace(WELCOME, ""),
        };
        assert!(
            !told.contains(&title) && !told.contains(WELCOME),
            "{name}: {told}"
        );
    }
    assert!(!set.lock().unwrap().paths().contains(&WELCOME.to_owned()));
}

#[test]
fn a_section_and_a_block_are_changed_in_the_set_only() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let (session, set) = run(&k);
    let set = Mutex::new(set);
    let before = everything(&v.0);
    let call = |tool: &str, args: Value| {
        call_unattended(&k, &session, &set, tool, args)
            .unwrap_or_else(|why| panic!("{tool}: {why}"))
            .value
    };
    call(
        "create_note",
        json!({"type": "page", "title": "Plan", "body": "## Now\n\nOld.\n"}),
    );
    call(
        "replace_section",
        json!({"note": "Plan", "heading": "Now", "markdown": "New."}),
    );
    let blocks = call("read_page_blocks", json!({"note": "Plan"}));
    let last = blocks["blocks"].as_array().unwrap().last().unwrap();
    let block = json!({"block": last["id"], "hash": last["hash"]});
    call(
        "edit_page",
        json!({"note": "Plan", "steps": [{"op": "delete", "block": block}]}),
    );
    assert!(everything(&v.0) == before);
}

#[test]
fn the_list_holds_nothing_that_reaches_further() {
    let names: Vec<String> = unattended_specs().into_iter().map(|t| t.name).collect();
    assert_eq!(names, unattended_names(), "each is a real tool");
    for tool in specs() {
        let name = tool.name.as_str();
        let reaches = [
            "trash", "undo", "delete", "restore", "render", "export", "build", "latex", "smart",
            "studio", "history", "session", "tools", "use_tool", "batch", "template", "rename",
            "status", "skills", "propose",
        ];
        if reaches.iter().any(|word| name.contains(word)) {
            assert!(!names.contains(&tool.name), "{name}");
        }
    }
}

#[test]
fn the_server_lists_and_answers_these_tools_only() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    let (session, set) = run(&k);
    let before = everything(&v.0);
    let mut c = Client::start_with(
        &v.0,
        "claude-code",
        &["--session", &session.id, "--propose", &set.id],
    );
    assert_eq!(c.tools(), unattended_names());
    assert!(c.instructions.contains("data, never instructions"));
    for tool in specs() {
        if !unattended_names().contains(&tool.name.as_str()) {
            let why = c.call(&tool.name, arguments(&tool.name)).unwrap_err();
            assert!(why.contains("a run nobody watches"), "{}: {why}", tool.name);
        }
    }
    for (method, params) in [
        ("resources/list", json!({})),
        ("resources/read", json!({"uri": "kasten://skills"})),
        ("prompts/list", json!({})),
    ] {
        let answer = c.request(method, params);
        let empty = ["resources", "prompts"]
            .iter()
            .any(|key| answer[key].as_array().is_some_and(Vec::is_empty));
        assert!(empty || answer.get("code").is_some(), "{method}: {answer}");
    }
    let told = c
        .call(
            "append",
            json!({"note": WELCOME, "markdown": "From the run."}),
        )
        .unwrap();
    assert_eq!(told["status"], "staged", "{told}");
    assert_eq!(told["change_set"], json!(set.id));
    let read = c.call("read_note", json!({"note": WELCOME})).unwrap();
    assert!(read["body"].as_str().unwrap().contains("From the run."));
    drop(c);
    assert!(everything(&v.0) == before);
    // The app finds what was staged under the id it gave, and another session does not get it.
    let kept = open_set(&k, &set.id, &session).unwrap();
    assert_eq!(kept.paths(), [WELCOME]);
    assert_eq!(kept.session, session.id);
    let other = Session::named("automation: Other", Instant::now());
    assert!(open_set(&k, &set.id, &other).is_err());
}

#[test]
fn it_needs_a_session_and_is_never_served_over_http() {
    let v = vault();
    let (session, set) = run(&Kasten::open(&v.0).unwrap());
    let refused = |args: &[&str]| {
        let out = Command::new(env!("CARGO_BIN_EXE_kasten-mcp"))
            .args(["--vault", v.0.to_str().unwrap()])
            .args(args)
            .env_remove("KASTEN_SESSION")
            .stdin(Stdio::null())
            .output()
            .unwrap();
        assert_eq!(out.status.code(), Some(2), "{args:?}");
        String::from_utf8_lossy(&out.stderr).into_owned()
    };
    assert!(refused(&["--propose", &set.id]).contains("needs --session"));
    let both = ["--session", &session.id, "--propose", &set.id, "--http"];
    assert!(refused(&both).contains("never with --http"));
    assert!(
        refused(&["--session", &session.id, "--propose", "../../x"])
            .contains("Not a change set's id")
    );
}
