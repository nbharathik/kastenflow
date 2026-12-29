//! A misnamed argument is refused, never dropped: a tool that ignored `heading`
//! (the field is `under_heading`) would write at the end of the note, and one that
//! ignored `folder` would move a note to the library. The error names the field and
//! the ones the tool takes, and the vault stays as it was. Checked as the app's chat
//! calls the tools (in-process) and as an MCP client does (over stdio), for a note
//! tool, a `batch` item and a deck tool.

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use common::{Client, OUTLINE, TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{call, specs};
use serde_json::{Value, json};

const WELCOME: &str = "library/welcome-to-kasten.md";
const SKETCH: &str = "projects/photo-organiser/cards/duplicate-score-sketch.md";

/// Every file of the vault but the history and the caches, by path.
fn snapshot(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(root: &Path, dir: &Path, into: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path.file_name().unwrap().to_string_lossy().into_owned();
            if name == ".git" || name == ".kasten" {
                continue;
            }
            if path.is_dir() {
                walk(root, &path, into);
            } else {
                let rel = path
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .replace('\\', "/");
                into.insert(rel, fs::read(&path).unwrap());
            }
        }
    }
    let mut all = BTreeMap::new();
    walk(root, root, &mut all);
    all
}

fn commits(k: &Kasten) -> usize {
    k.log(None, 10_000).unwrap().len()
}

/// The two ways a tool is called, each with its own vault.
enum Caller {
    InProcess(TempDir, Box<Kasten>, Session),
    Stdio(TempDir, Client),
}

impl Caller {
    fn in_process() -> Caller {
        let v = vault();
        let k = Box::new(Kasten::open(&v.0).unwrap());
        Caller::InProcess(v, k, Session::start("kasten-chat", Instant::now()))
    }

    fn stdio() -> Caller {
        let v = vault();
        let c = Client::start(&v.0, "claude-code");
        Caller::Stdio(v, c)
    }

    fn root(&self) -> &Path {
        match self {
            Caller::InProcess(v, ..) | Caller::Stdio(v, _) => &v.0,
        }
    }

    fn call(&mut self, tool: &str, args: Value) -> Result<Value, String> {
        match self {
            Caller::InProcess(_, k, s) => call(k, s, tool, args),
            Caller::Stdio(_, c) => c.call(tool, args),
        }
    }

    /// Calls a tool that must be refused with a message that names `field` and the
    /// fields the tool takes (`expected`), and leaves the vault byte for byte as it was.
    fn refused(&mut self, tool: &str, args: Value, field: &str, expected: &[&str]) {
        let before = snapshot(self.root());
        let commits_before = match self {
            Caller::InProcess(_, k, _) => Some(commits(k)),
            Caller::Stdio(..) => None,
        };
        let err = self.call(tool, args).expect_err(tool);
        assert!(
            err.contains(&format!("unknown field `{field}`")),
            "{tool}: the error names the field: {err}"
        );
        for name in expected {
            assert!(
                err.contains(&format!("`{name}`")),
                "{tool}: the error names `{name}`: {err}"
            );
        }
        assert_eq!(
            snapshot(self.root()),
            before,
            "{tool}: the vault is as it was"
        );
        if let (Caller::InProcess(_, k, _), Some(n)) = (&*self, commits_before) {
            assert_eq!(commits(k), n, "{tool}: no commit");
        }
    }
}

fn both() -> [Caller; 2] {
    [Caller::in_process(), Caller::stdio()]
}

#[test]
fn append_with_heading_is_refused_and_names_under_heading() {
    for mut c in both() {
        c.refused(
            "append",
            json!({"note": WELCOME, "markdown": "Lost.", "heading": "Dump now, organise later"}),
            "heading",
            &["note", "markdown", "under_heading"],
        );
        // The right name still works.
        let done = c
            .call(
                "append",
                json!({"note": WELCOME, "markdown": "Kept.", "under_heading": "Dump now, organise later"}),
            )
            .unwrap();
        assert_eq!(done["status"], "done", "{done}");
    }
}

#[test]
fn move_note_with_folder_is_refused_and_the_note_stays() {
    for mut c in both() {
        c.refused(
            "move_note",
            json!({"note": SKETCH, "folder": "library"}),
            "folder",
            &["note", "project"],
        );
        assert!(c.root().join(SKETCH).exists());
    }
}

#[test]
fn journal_append_with_a_misspelt_project_writes_no_journal_day() {
    for mut c in both() {
        c.refused(
            "journal_append",
            json!({"markdown": "Where?", "date": "2031-01-02", "projct": "photo-organiser"}),
            "projct",
            &["markdown", "date", "under_heading", "project"],
        );
    }
}

#[test]
fn a_read_tool_refuses_a_misnamed_argument_too() {
    for mut c in both() {
        c.refused(
            "read_note",
            json!({"note": WELCOME, "backlinks": true}),
            "backlinks",
            &["note", "with_backlinks"],
        );
    }
}

#[test]
fn a_batch_item_with_a_misnamed_argument_refuses_the_whole_batch() {
    for mut c in both() {
        c.refused(
            "batch",
            json!({"ops": [
                {"tool": "append", "args": {"note": WELCOME, "markdown": "First."}},
                {"tool": "append", "args": {"note": WELCOME, "markdown": "Second.", "heading": "Dump now, organise later"}},
            ]}),
            "heading",
            &["under_heading"],
        );
    }
    // The error says which change it was.
    let mut c = Caller::in_process();
    let err = c
        .call(
            "batch",
            json!({"ops": [{"tool": "move_note", "args": {"note": SKETCH, "folder": "library"}}]}),
        )
        .unwrap_err();
    assert!(err.contains("Change 1 of 1 (move_note)"), "{err}");
    assert!(err.contains("Nothing in the batch was changed"), "{err}");
    // So is a misnamed key of the item itself, and of the batch.
    for args in [
        json!({"ops": [{"tool": "append", "arguments": {"note": WELCOME, "markdown": "x"}}]}),
        json!({"ops": [{"tool": "append", "args": {"note": WELCOME, "markdown": "x"}}], "why": "tidy"}),
    ] {
        c.refused(
            "batch",
            args.clone(),
            if args.get("why").is_some() {
                "why"
            } else {
                "arguments"
            },
            &[],
        );
    }
}

#[test]
fn a_deck_tool_refuses_a_misnamed_argument_and_makes_no_deck() {
    for mut c in both() {
        c.refused(
            "create_deck",
            json!({"outline": OUTLINE, "projct": "photo-organiser"}),
            "projct",
            &["outline", "project"],
        );
    }
}

#[test]
fn a_deck_tool_that_only_looks_is_checked_as_well() {
    // In-process: over stdio the tools that edit and look at a deck are listed only once a vault has a deck.
    let mut c = Caller::in_process();
    c.refused(
        "get_deck",
        json!({"deck": "library/none.deck", "slide": "x"}),
        "slide",
        &["deck"],
    );
}

#[test]
fn a_deck_tool_made_from_an_operation_is_held_to_its_fields_too() {
    // `add_citation`'s schema lists its fields without closing the list; a misspelt one must not be dropped.
    let mut c = Caller::in_process();
    c.refused(
        "add_citation",
        json!({"deck": "library/none.deck", "slide": "1", "keyz": ["a2026"]}),
        "keyz",
        &["slide", "keys"],
    );
}

#[test]
fn a_client_may_send_a_meta_beside_the_arguments() {
    let v = vault();
    let mut c = Client::start(&v.0, "claude-code");
    let result = c.request(
        "tools/call",
        json!({
            "name": "list_notes",
            "arguments": {"limit": 1},
            "_meta": {"progressToken": 7}
        }),
    );
    assert!(
        result["isError"] != json!(true) && result.get("code").is_none(),
        "{result}"
    );
}

/// Prints the size of the listed schemas (run with `--nocapture`). Closing each tool's argument list
/// (`additionalProperties: false`) adds about 30 bytes to every note tool's schema: the note tools were 61,296 bytes
/// before and are about 63,900 now, inside the 75,000 the tool schemas are held to.
#[test]
fn the_tool_list_does_not_grow_past_its_budget() {
    let all = specs();
    let mut decks = slides_core::agent::tools();
    decks.retain(|tool| tool.name != "place_animation");
    let note_tools: Vec<_> = all
        .iter()
        .filter(|t| !decks.iter().any(|d| d.name == t.name))
        .collect();
    let notes: usize = note_tools
        .iter()
        .map(|t| t.input_schema.to_string().len())
        .sum();
    let total: usize = all.iter().map(|t| t.input_schema.to_string().len()).sum();
    eprintln!(
        "schema bytes: note tools {notes}, all tools {total}, tools {}",
        all.len()
    );
    assert_eq!(all.len(), 115 + decks.len() + 1);
    assert!(
        notes <= NOTE_SCHEMA_BUDGET,
        "{notes} bytes of note tool schemas"
    );
    // Every note tool that takes arguments says that its argument list is closed (the deck tools are checked at call
    // time against their own lists, which most do not close in the schema).
    for tool in note_tools.iter().filter(|t| {
        t.input_schema["properties"]
            .as_object()
            .is_some_and(|p| !p.is_empty())
    }) {
        assert_eq!(
            tool.input_schema["additionalProperties"],
            json!(false),
            "{} lists its arguments as closed",
            tool.name
        );
    }
}

/// The most the note tools' schemas may come to, in bytes.
const NOTE_SCHEMA_BUDGET: usize = 75_000;
