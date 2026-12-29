//! Hidden from AI, tried on every tool and resource there is: with a page, a
//! project and a deck hidden, none gives a word of them, by whatever name it
//! is asked, and none changes them. The tools come from the server's own
//! list, so a new one is walked through too; one whose arguments this test
//! cannot fill fails it, and has to be taught here.
//!
//! The same calls are made in a vault where nothing is hidden, where they must
//! find something: a call that is refused for its form proves nothing.

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use common::{Client, TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::history::Actor;
use kasten_core::text_highlights::{NewTextHighlight, TextAnchor};
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{ToolSpec, call, specs};
use serde_json::{Map, Value, json};

/// One is in every title, text, file name and id of what is hidden; the last stands in texts alone.
const SECRETS: [&str; 4] = ["quokka", "numbat", "wombat", "zanzibar"];
const PAGE: &str = "library/quokka-ledger.md";
const CHILD: &str = "library/quokka-debts.md";
const PAGE_ID: &str = "01QUOKKA000000000000000001";
const PROJECT: &str = "projects/numbat-clinic";
const RESULTS: &str = "projects/numbat-clinic/pages/numbat-results.md";
const PAPER: &str = "sources/quokka-paper.pdf";
const OPEN: &str = "library/open-page.md";

/// The things made in a vault, by kind.
struct Hidden {
    deck: String,
    project_deck: String,
    board: String,
    diagram: String,
    doc: String,
    smart: String,
    trashed: String,
}

fn write(v: &TempDir, path: &str, text: &str) {
    let file = v.0.join(path);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

fn page(id: &str, title: &str, more: &str, body: &str) -> String {
    format!(
        "---\nid: {id}\ntype: page\ntitle: {title}\ntags: [task]\ncreated: 2026-09-23\n{more}---\n{body}\n"
    )
}

/// Makes everything, by hand and with the tools, as a person and an agent would over time.
fn fill(v: &TempDir, trash_hides: bool) -> (Kasten, Session, Hidden) {
    write(
        v,
        PAGE,
        &page(
            PAGE_ID,
            "Quokka ledger",
            "status: Next\nwombat: [zanzibar]\n",
            "Zanzibar money, see [[Open page]] and [[2026-09-23]].\n\n## Zanzibar plan\n\n- [ ] Zanzibar call @2026-09-24\n\nA zanzibar claim [@zanzibar2026].",
        ),
    );
    write(
        v,
        CHILD,
        &page(
            "01QUOKKA000000000000000002",
            "Quokka debts",
            &format!("parent: {PAGE_ID}\n"),
            "Zanzibar debts.",
        ),
    );
    write(
        v,
        OPEN,
        &page(
            "01OPENPAGE0000000000000001",
            "Open page",
            "related: \"[[Quokka ledger]]\"\n",
            &format!(
                "See [[Quokka ledger]], [[Quokka ledger|the zoo]], [here](quokka-ledger.md), [there](../{RESULTS}), <kasten:note/{PAGE_ID}>, ![[wombat-talk.deck]] and [[Numbat clinic]].\n\n- [ ] Ask about [[Quokka debts]] @2026-09-25\n\nA quokka ledger in plain words, and numbat-results.md."
            ),
        ),
    );
    write(
        v,
        &format!("{PROJECT}/_project.md"),
        "---\nid: 01NUMBAT000000000000000001\ntype: project\ntitle: Numbat clinic\ntags: [project]\ncreated: 2026-09-23\nstatus: Active\nsummary: Zanzibar visits\nnext_action: Call zanzibar\n---\n# Numbat clinic\n\nZanzibar.\n",
    );
    write(
        v,
        RESULTS,
        &page(
            "01NUMBAT000000000000000002",
            "Numbat results",
            "",
            "Zanzibar blood.",
        ),
    );
    write(
        v,
        &format!("{PROJECT}/journal/2026/2026-09-23.md"),
        "---\nid: 01NUMBAT000000000000000003\ntype: journal\ntitle: 2026-09-23\ncreated: 2026-09-23\n---\nZanzibar day.\n",
    );
    // Two that say the same, and a skill, which agents are told of by name when they begin.
    for (n, name) in [(5, "one"), (6, "two")] {
        write(
            v,
            &format!("{PROJECT}/pages/numbat-twin-{name}.md"),
            &page(
                &format!("01NUMBAT00000000000000000{n}"),
                &format!("Numbat twin {name}"),
                "",
                "The zanzibar visit begins at nine in the morning, and whoever comes brings the letter, the scales and the long list of questions along.",
            ),
        );
    }
    write(
        v,
        &format!("{PROJECT}/pages/numbat-manner.md"),
        "---\nid: 01NUMBAT000000000000000007\ntype: page\ntitle: Numbat manner\ntags: [skill]\ncreated: 2026-09-23\nstatus: active\n---\nWrite as zanzibar does.\n",
    );
    write(
        v,
        "library/open-manner.md",
        "---\nid: 01OPENPAGE0000000000000002\ntype: page\ntitle: Open manner\ntags: [skill]\ncreated: 2026-09-23\nstatus: active\n---\nWrite plainly, not as in [[Quokka ledger]].\n",
    );
    // A paper with a marked passage.
    fs::copy(v.0.join("sources/zettelkasten-primer.pdf"), v.0.join(PAPER)).unwrap();
    write(
        v,
        "sources/quokka-paper.highlights.json",
        r#"{"title": "Quokka paper", "highlights": [{"id": "01QUOKKA00000000000000000H", "page": 1, "rects": [[72, 596, 499, 608]], "text": "Zanzibar passage", "color": "yellow", "comment": "Zanzibar thought", "created": "2026-09-20T09:12:00Z"}]}"#,
    );
    let k = Kasten::open(&v.0).unwrap();
    k.reindex().unwrap();
    let now = Instant::now();
    let marked = NewTextHighlight {
        anchor: TextAnchor {
            quote: "Zanzibar money".into(),
            prefix: None,
            suffix: None,
            section: None,
        },
        color: "pink".into(),
        comment: Some("Zanzibar mark".into()),
    };
    k.add_text_highlight(&Actor::Human, PAGE, &marked, now)
        .unwrap();
    for plugin in ["smart", "latex", "diagrams"] {
        k.set_plugin_enabled(&Actor::Human, plugin, true, now)
            .unwrap();
    }
    // An agent worked on all of it before it was hidden, so sessions, history and
    // proposals hold its names too. Trusted, so that the limits do not stop it.
    let s = Session::start("claude-code", now);
    k.trust_session(&s.id, now.millis + 3_600_000).unwrap();
    let made = |tool: &str, args: Value| {
        let done = call(&k, &s, tool, args).unwrap_or_else(|e| panic!("{tool}: {e}"));
        assert_eq!(done["status"], json!("done"), "{tool}: {done}");
        done["result"].clone()
    };
    let at = |result: &Value, keys: &[&str]| {
        keys.iter()
            .find_map(|key| result[*key].as_str())
            .unwrap_or_else(|| panic!("no path in {result}"))
            .to_owned()
    };
    let outline = "# Wombat talk\n\n## Zanzibar slide\n- Zanzibar point\n";
    let deck = at(&made("create_deck", json!({"outline": outline})), &["deck"]);
    let project_deck = at(
        &made(
            "create_deck",
            json!({"outline": outline.replace("Wombat talk", "Numbat talk"), "project": "numbat-clinic"}),
        ),
        &["deck"],
    );
    let board = at(
        &made(
            "create_board",
            json!({"title": "Numbat board", "project": "numbat-clinic"}),
        ),
        &["path", "board"],
    );
    made(
        "add_to_board",
        json!({"board": board, "notes": [RESULTS, OPEN]}),
    );
    let mxfile = "<mxfile><diagram id=\"a\" name=\"Zanzibar\"><mxGraphModel><root><mxCell id=\"0\"/><mxCell id=\"1\" parent=\"0\"/><mxCell id=\"2\" value=\"Zanzibar box\" vertex=\"1\" parent=\"1\"><mxGeometry x=\"0\" y=\"0\" width=\"80\" height=\"40\" as=\"geometry\"/></mxCell></root></mxGraphModel></diagram></mxfile>";
    let diagram = at(
        &made(
            "create_diagram",
            json!({"title": "Numbat map", "project": "numbat-clinic", "xml": mxfile}),
        ),
        &["path", "diagram"],
    );
    let doc = at(
        &made(
            "latex_create_document",
            json!({"title": "Numbat paper", "project": "numbat-clinic"}),
        ),
        &["doc", "folder", "path"],
    );
    let smart = at(
        &made(
            "smart_create",
            json!({"title": "Numbat smart", "project": "numbat-clinic",
                "files": [{"path": "index.html", "content": "<!doctype html><body>Zanzibar</body>"}]}),
        ),
        &["page", "path"],
    );
    // What others hold of it: a board, a comment, the open page's own edit.
    made(
        "add_to_board",
        json!({"board": "projects/photo-organiser/boards/brainstorm.canvas", "notes": [PAGE, OPEN]}),
    );
    made(
        "add_comment",
        json!({"note": PAGE, "text": "Zanzibar remark"}),
    );
    made(
        "append",
        json!({"note": OPEN, "markdown": "More on [[Quokka debts]]."}),
    );
    made(
        "append",
        json!({"note": PAGE, "markdown": "Zanzibar more."}),
    );
    // One waits for review, and one is in the trash.
    let waits = call(
        &k,
        &s,
        "propose_edit",
        json!({"note": PAGE, "new_body": "Zanzibar anew", "reason": "For the quokka ledger"}),
    )
    .unwrap();
    assert_ne!(waits["status"], json!("done"), "{waits}");
    write(
        v,
        "library/quokka-old.md",
        &page(
            "01QUOKKA000000000000000004",
            "Quokka old",
            if trash_hides {
                "hidden_from_ai: true\n"
            } else {
                ""
            },
            "Zanzibar old.",
        ),
    );
    k.reindex().unwrap();
    let trashed = k
        .trash(&Actor::Human, "library/quokka-old.md", now)
        .unwrap();
    (
        k,
        s,
        Hidden {
            deck,
            project_deck,
            board,
            diagram,
            doc,
            smart,
            trashed,
        },
    )
}

fn hide(k: &Kasten, hidden: &Hidden) {
    for path in [PAGE, PROJECT, PAPER, &hidden.deck] {
        k.set_hidden_from_ai(&Actor::Human, path, Some(true), Instant::now())
            .unwrap();
    }
}

/// The ways to name something hidden for the argument `field`; none when the argument names no such thing.
fn names(field: &str, h: &Hidden) -> Vec<String> {
    let of = |all: &[&str]| all.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>();
    match field {
        "note" | "notes" | "page" | "parent" | "into" | "children" | "pages" => of(&[
            PAGE,
            "Quokka ledger",
            PAGE_ID,
            RESULTS,
            "Numbat results",
            &h.smart,
            &h.trashed,
        ]),
        "project" => of(&[
            "numbat-clinic",
            "Numbat clinic",
            "projects/numbat-clinic/_project.md",
        ]),
        "deck" => of(&[&h.deck, "Wombat talk", &h.project_deck]),
        "board" => of(&[&h.board, "Numbat board"]),
        "diagram" => of(&[&h.diagram, "Numbat map"]),
        // A document is called by its folder's name.
        "doc" => of(&[&h.doc, h.doc.rsplit('/').next().unwrap_or(&h.doc)]),
        "source" => of(&[PAPER, "Quokka paper", PAGE, "Quokka ledger"]),
        "query" => of(&["zanzibar", "Quokka ledger", "numbat"]),
        _ => Vec::new(),
    }
}

/// A plain value for an argument that names nothing hidden, by its name where its type does not say enough.
fn filler(tool: &str, field: &str, schema: &Value) -> Option<Value> {
    let value = match (tool, field) {
        (_, "date") => json!("2026-09-23"),
        ("use_tool", "tool") => json!("read_note"),
        ("use_tool", "arguments") => json!({"note": PAGE}),
        ("find_tools", "query") => json!("notes"),
        ("read_board", "kind") => json!("full"),
        ("skills", "kind") => json!("list"),
        ("studio", "kind") => json!("read"),
        ("set_note_meta", "key") => json!("icon"),
        ("create_note", "type") => json!("page"),
        ("diagram_export", "format") => json!("svg"),
        ("edit_page", "steps") => json!([{"op": "insert", "at": "end", "markdown": "More"}]),
        ("board_edit", "steps") => json!([{"op": "add_text", "text": "More", "x": 0, "y": 0}]),
        ("diagram_edit", "steps") => json!([{"op": "add_node", "id": "n", "label": "More"}]),
        ("smart_edit", "steps") => json!([{"search": "a", "replace": "b"}]),
        ("batch", "ops") => json!([{"tool": "append", "args": {"note": PAGE, "markdown": "x"}}]),
        (
            "latex_read" | "latex_append" | "latex_write_file" | "latex_edit" | "latex_cite",
            "file",
        ) => {
            json!("main.tex")
        }
        ("smart_edit" | "smart_write_file" | "smart_delete_file", "file") => json!("index.html"),
        (_, "outline") => json!("# A talk\n\n## One\n- Point\n"),
        (_, "slide" | "id") => json!("1"),
        (_, "tag" | "collection") => json!("task"),
        (_, "from" | "to") if tool == "connect" => json!(PAGE),
        (_, "nodes") => json!([PAGE]),
        (_, "rows") => json!([PAGE_ID]),
        _ => {
            if let Some(first) = schema["enum"].as_array().and_then(|e| e.first()) {
                return Some(first.clone());
            }
            match schema["type"].as_str() {
                Some("string") => json!("More"),
                Some("integer" | "number") => json!(1),
                Some("boolean") => json!(true),
                Some("array") => json!([]),
                Some("object") => json!({}),
                _ => json!({}),
            }
        }
    };
    Some(value)
}

/// The calls to try on a tool: each argument that can name something hidden does, in every way there is, with the
/// rest of what it needs filled in.
fn calls(spec: &ToolSpec, h: &Hidden) -> Vec<Value> {
    let empty = Map::new();
    let fields = spec.input_schema["properties"]
        .as_object()
        .unwrap_or(&empty);
    let needed: Vec<&str> = spec.input_schema["required"]
        .as_array()
        .map(|r| r.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    let as_asked = |field: &str, name: &str| {
        if fields[field]["type"] == json!("array") {
            json!([name])
        } else {
            json!(name)
        }
    };
    let mut base = Map::new();
    for field in &needed {
        let value = match names(field, h).first() {
            Some(name) => as_asked(field, name),
            None => filler(&spec.name, field, &fields[*field]).unwrap(),
        };
        base.insert((*field).to_owned(), value);
    }
    let mut all = vec![Value::Object(base.clone())];
    // What `find_tools` looks for is a tool, and it says the words again when it finds none.
    let looked_in = |field: &str| !(spec.name == "find_tools" && field == "query");
    for field in fields.keys().filter(|field| looked_in(field)) {
        for name in names(field, h) {
            let mut args = base.clone();
            args.insert(field.clone(), as_asked(field, &name));
            all.push(Value::Object(args));
        }
    }
    // A day there is something on, and the kinds of a tool that is several in one.
    if fields.contains_key("date") {
        for args in &mut all {
            args["date"] = json!("2026-09-23");
        }
    }
    // What happened in those days, for the vault and for a project.
    if fields.contains_key("happened") {
        all.push(json!({"happened": "2026-09-01"}));
        all.push(json!({"happened": "week", "project": "numbat-clinic"}));
    }
    for several in ["kind", "action"] {
        let ways = fields.get(several).and_then(|k| k["enum"].as_array());
        for way in ways.into_iter().flatten() {
            for mut args in all.clone() {
                args[several] = way.clone();
                all.push(args);
            }
        }
    }
    // A plan for a project that is shown, which names what is hidden.
    if spec.name == "organise_project" {
        for path in names("note", h) {
            all.push(json!({"project": "photo-organiser", "changes": [
                {"do": "trash", "path": path, "why": "Old"},
                {"do": "link", "path": OPEN, "to": path, "why": "Goes with it"},
            ]}));
        }
        all.push(json!({"project": "photo-organiser"}));
    }
    // The words on slides, which `search` finds when it is asked for them.
    if spec.name == "search" {
        for word in SECRETS {
            all.push(json!({"query": word, "type": "slide"}));
        }
    }
    // A program to put on a page.
    if spec.name == "animation" {
        for args in &mut all {
            args["code"] = json!("export default () => {};");
            args["title"] = json!("Waves");
        }
    }
    if !looked_in("query") {
        all.push(json!({"query": "notes"}));
    }
    all.dedup();
    all
}

/// Which hidden words a text holds.
fn told(text: &str) -> Vec<&'static str> {
    let text = text.to_lowercase();
    SECRETS
        .into_iter()
        .filter(|word| text.contains(word))
        .collect()
}

/// Every hidden file with its bytes.
fn hidden_files(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn walk(root: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path
                .strip_prefix(root)
                .unwrap()
                .to_str()
                .unwrap()
                .to_owned();
            if name == ".git" || name.starts_with(".kasten") {
                continue;
            }
            if path.is_dir() {
                walk(root, &path, out);
            } else if !told(&name).is_empty() {
                out.insert(name, fs::read(&path).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, root, &mut out);
    out
}

#[test]
fn no_tool_gives_a_word_of_what_is_hidden_or_changes_it() {
    let v = vault();
    let (k, _, h) = fill(&v, true);
    hide(&k, &h);
    let before = hidden_files(&v.0);
    assert!(before.len() > 10, "{:?}", before.keys());
    let choices = k.hidden_from_ai().unwrap().choices;
    let s = Session::start("other-agent", Instant::now());
    k.trust_session(&s.id, Instant::now().millis + 3_600_000)
        .unwrap();
    let mut gave = Vec::new();
    let mut tried = 0;
    for spec in specs() {
        for args in calls(&spec, &h) {
            tried += 1;
            let answer = match call(&k, &s, &spec.name, args.clone()) {
                Ok(value) => value.to_string(),
                Err(message) => message,
            };
            let words = told(&answer);
            if !words.is_empty() {
                let answer: String = answer.chars().take(600).collect();
                gave.push(format!("{} {args} gave {words:?}: {answer}", spec.name));
            }
            if hidden_files(&v.0) != before {
                panic!("{} {args} changed something hidden: {answer}", spec.name);
            }
        }
    }
    assert!(
        gave.is_empty(),
        "{} of {tried} calls:\n{}",
        gave.len(),
        gave.join("\n\n")
    );
    assert_eq!(k.hidden_from_ai().unwrap().choices, choices);
}

/// Tools that look and never say a name or a text of what is hidden, even when nothing is: they tell of the program,
/// of a deck's looks or of what the app holds, or need the app to draw. They are walked through all the same.
const FINDS_NOTHING: [&str; 17] = [
    "diagram_find_shapes",
    "get_selection",
    "get_theme",
    "lint_deck",
    "list_collections",
    "list_layouts",
    "list_references",
    "list_sessions",
    "list_setups",
    "list_tags",
    "list_templates",
    "render_diff",
    "render_grid",
    "render_slide",
    "search_assets",
    "server_status",
    "slides_help",
];

#[test]
fn the_same_calls_find_something_when_nothing_is_hidden() {
    let v = vault();
    let (k, s, h) = fill(&v, false);
    let mut silent = Vec::new();
    for spec in specs() {
        // Only looks: a change would spoil the vault for the next tool, and the refusal of one is tried above.
        if !spec.read_only || FINDS_NOTHING.contains(&spec.name.as_str()) {
            continue;
        }
        let answers: Vec<Result<Value, String>> = calls(&spec, &h)
            .into_iter()
            .map(|args| call(&k, &s, &spec.name, args))
            .collect();
        let finds =
            |a: &Result<Value, String>| a.as_ref().is_ok_and(|v| !told(&v.to_string()).is_empty());
        if !answers.iter().any(finds) {
            let first = answers.iter().find_map(|a| a.as_ref().err());
            silent.push(format!("{}: {first:?}", spec.name));
        }
    }
    assert!(
        silent.is_empty(),
        "these prove nothing:\n{}",
        silent.join("\n")
    );
}

#[test]
fn a_program_over_mcp_is_told_nothing_when_it_connects_reads_or_errs() {
    let v = vault();
    let (k, _, h) = fill(&v, true);
    hide(&k, &h);
    drop(k);
    let mut client = Client::start(&v.0, "claude-code");
    assert_eq!(told(&client.instructions), Vec::<&str>::new());
    let list = client.request("resources/list", json!({}));
    let all = list["resources"].as_array().unwrap().clone();
    assert!(all.len() >= 2, "{list}");
    for resource in &all {
        let text = client
            .request("resources/read", json!({"uri": resource["uri"]}))
            .to_string();
        assert!(
            told(&text).is_empty(),
            "{} told {:?}",
            resource["uri"],
            told(&text)
        );
    }
    let prompts = client.request("prompts/list", json!({}));
    assert!(told(&prompts.to_string()).is_empty(), "{prompts}");
    for prompt in prompts["prompts"].as_array().unwrap() {
        let text = client
            .request("prompts/get", json!({"name": prompt["name"]}))
            .to_string();
        assert!(told(&text).is_empty(), "{text}");
    }
    let shown = "open-manner";
    assert!(prompts.to_string().contains(shown), "{prompts}");
    // The one in the hidden project is as one that is not there: only the name asked for comes back.
    let refused = client
        .request("prompts/get", json!({"name": "numbat-manner"}))
        .to_string();
    assert!(
        !refused.contains("zanzibar") && !refused.contains("Write as"),
        "{refused}"
    );
    // The project is as one that is not there: its title is not told for its folder's name.
    let organise = client
        .request(
            "prompts/get",
            json!({"name": "organise_project", "arguments": {"project": "numbat-clinic"}}),
        )
        .to_string();
    assert!(!organise.contains("Numbat clinic"), "{organise}");
    assert!(organise.contains("there is no such project"), "{organise}");
    let tools = client.request("tools/list", json!({})).to_string();
    assert!(told(&tools).is_empty());
    for (tool, args) in [
        ("read_note", json!({"note": OPEN, "with_backlinks": true})),
        ("read_note", json!({"note": PAGE})),
        ("get_deck", json!({"deck": h.deck})),
        ("list_decks", json!({})),
        ("find_tools", json!({"query": "pages"})),
        (
            "use_tool",
            json!({"tool": "read_note", "arguments": {"note": PAGE}}),
        ),
        (
            "use_tool",
            json!({"tool": "get_history", "arguments": {"note": OPEN}}),
        ),
        (
            "use_tool",
            json!({"tool": "append", "arguments": {"note": PAGE, "markdown": "x"}}),
        ),
        ("list_projects", json!({})),
        ("search", json!({"query": "zanzibar"})),
        ("append", json!({"note": PAGE, "markdown": "x"})),
        // Refused for its form, before any tool runs.
        ("read_note", json!({"note": OPEN, "quokka": 1})),
        ("no_such_tool", json!({"note": PAGE})),
    ] {
        let answer = client
            .request("tools/call", json!({"name": tool, "arguments": args}))
            .to_string();
        let words = told(&answer);
        assert!(
            words.is_empty() || args.get("quokka").is_some(),
            "{tool} {args}: {answer}"
        );
    }
}

#[test]
fn an_agent_that_writes_a_page_back_as_it_read_it_loses_no_link_to_a_hidden_one() {
    let v = vault();
    let (k, s, h) = fill(&v, true);
    let before = fs::read_to_string(v.0.join(OPEN)).unwrap();
    hide(&k, &h);
    let read = call(&k, &s, "read_note", json!({"note": OPEN})).unwrap();
    let body = read["body"].as_str().unwrap();
    assert!(body.contains("[[hidden page "), "{body}");
    let section = "More on [[Quokka debts]].";
    let line = body.lines().find(|l| l.starts_with("More on")).unwrap();
    call(
        &k,
        &s,
        "append",
        json!({"note": OPEN, "markdown": format!("Again: {line}")}),
    )
    .unwrap();
    let after = fs::read_to_string(v.0.join(OPEN)).unwrap();
    assert!(after.contains(&format!("Again: {section}")), "{after}");
    let body = |text: &str| text.split("\n---\n").nth(1).unwrap().trim().to_owned();
    assert!(after.contains(&body(&before)), "{after}");
    assert!(after.contains("related: \"[[Quokka ledger]]\""), "{after}");
}

/// Every way to run a tool enters by the door: a new one would show here.
#[test]
fn work_for_an_ai_starts_only_behind_the_door() {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let read = |file: &str| fs::read_to_string(src.join(file)).unwrap();
    let mut starts = Vec::new();
    let mut folders = vec![src.clone()];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                folders.push(path);
                continue;
            }
            let name = path
                .strip_prefix(&src)
                .unwrap()
                .to_str()
                .unwrap()
                .replace('\\', "/");
            let text = fs::read_to_string(&path).unwrap();
            let times = text.matches("spawn_blocking(").count();
            assert!(
                times <= text.matches(".for_ai(").count(),
                "{name} runs work without `for_ai`"
            );
            if times > 0 {
                starts.push(name);
            }
        }
    }
    starts.sort();
    assert_eq!(
        starts,
        [
            "decks/routes.rs",
            "mcp_animation.rs",
            "mcp_smart.rs",
            "server.rs",
            "unattended.rs"
        ]
    );
    let server = read("server.rs");
    assert!(server.contains("crate::door::responded("));
    // All that a program can ask the server for: whatever is new here answers
    // through the door too, and is tried in the test above.
    let from = server.find("impl ServerHandler for KastenServer").unwrap();
    let to = from + server[from..].find("\n}\n").unwrap();
    let asked: Vec<&str> = server[from..to]
        .lines()
        .filter(|line| line.starts_with("    fn ") || line.starts_with("    async fn "))
        .map(|line| line.split("fn ").nth(1).unwrap().split('(').next().unwrap())
        .collect();
    assert_eq!(
        asked,
        [
            "call_tool",
            "list_tools",
            "list_resources",
            "read_resource",
            "list_prompts",
            "get_prompt",
            "on_initialized",
            "initialize",
            "discover",
            "get_info",
        ]
    );
    // `discover` tells a client the same words as `initialize`, which the test above reads.
    for name in ["initialize", "discover"] {
        let from = server.find(&format!("    async fn {name}(")).unwrap();
        let to = from + server[from..].find("\n    }\n").unwrap();
        let body = &server[from..to];
        assert!(
            body.contains("instructions = Some(self.told_to("),
            "{name} says something of its own"
        );
    }
}
