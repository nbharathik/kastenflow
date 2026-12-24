//! What a person locked stays as it is for agents, whichever op they send:
//! every op that can reach a locked page, journal day, project page, smart
//! page, Studio or LaTeX document is tried by an agent that may work on its
//! own, and refused with nothing written. The same ops are then made in a
//! vault where nothing is locked, so each is known to change what it names.
//! Board nodes are in `board_locks_hold`.

use crate::common::{NOW, TempVault};
use crate::latex_more_common::{BASE, PNG, b64, copy_dir, exists, snapshot, text_of};
use crate::smart_support::{self, set_mode};
use crate::structure::{done, page};
use kasten_core::agent::{AgentOp, Session, SmartNewFile};
use kasten_core::comments::{Anchor, NewComment};
use kasten_core::config_keys::AgentMode;
use kasten_core::frontmatter::split;
use kasten_core::history::Actor;
use kasten_core::latex::LatexConfig;
use kasten_core::pages::{BlockRef, PageStep};
use kasten_core::{Kasten, content_hash};
use serde_json::{Value, json};

const LEDGER: &str = "# Costs\n\nSee [[Budget]] and ![[flow.drawio]].\n\n## Rent\n\n- [ ] Pay the rent\n\nOld words.\n";
const DAY: &str = "2026-09-23";
const DAY_PATH: &str = "journal/2026/2026-09-23.md";
const PROJECT: &str = "projects/note-taking-study/_project.md";
const STUDIO: &str = "projects/trip/_project.md";
const DOC: &str = "projects/photo-organiser/latex/twocolumn";
const OPEN_DOC: &str = "projects/photo-organiser/latex/article";
const KEY: &str = "vaswani2017attention";

/// A vault with one of everything a person can lock.
struct Things {
    k: Kasten,
    s: Session,
    /// The page above the ledger.
    books: String,
    ledger: String,
    /// A sub-page of the ledger, by id.
    receipts: String,
    budget: String,
    flow: String,
    comment: String,
    empty: String,
    smart: String,
    /// The vault's folder: last, so it goes after what holds it open.
    t: TempVault,
}

/// Sets the lock of a page, as a person does.
fn lock(k: &Kasten, path: &str) {
    k.set_meta(&Actor::Human, path, "locked", Some("true"), NOW)
        .unwrap();
}

/// Sets the lock of the LaTeX document in `folder`, as a person does.
fn lock_document(k: &Kasten, folder: &str, locked: bool) {
    let config = LatexConfig {
        locked,
        ..k.latex_config(folder).unwrap()
    };
    k.set_latex_config(&Actor::Human, folder, &config, NOW)
        .unwrap();
}

fn things(locked: bool) -> Things {
    let (t, k) = smart_support::open();
    for name in ["article", "twocolumn"] {
        let from = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../fixtures/latex")
            .join(name);
        copy_dir(&from, &t.vault.root().join(BASE).join(name));
    }
    let me = &Actor::Human;
    let books = page(&k, "Books", None, None).meta.path;
    let budget = page(&k, "Budget", None, None).meta.path;
    k.append(me, &budget, "Rent and food.", None, NOW).unwrap();
    let flow = k.create_diagram(me, "Flow", None, None, NOW).unwrap();
    let ledger = page(&k, "Ledger", None, Some(&books)).meta.path;
    k.append(me, &ledger, LEDGER, None, NOW).unwrap();
    let receipts = page(&k, "Receipts", None, Some(&ledger)).meta.id.unwrap();
    let comment = k
        .add_comment(
            me,
            &ledger,
            &NewComment {
                anchor: anchor(),
                text: "Check this".into(),
            },
            NOW,
        )
        .unwrap()
        .id;
    let empty = page(&k, "Empty", None, None).meta.path;
    let smart = smart_support::smart(&t, &k).meta.path;
    k.create_studio(me, "Trip", Some("tasks"), NOW).unwrap();
    k.reindex().unwrap();
    k.commit_external().unwrap();
    lock_document(&k, DOC, locked);
    if locked {
        for path in [&ledger, &empty, &smart] {
            lock(&k, path);
        }
        for path in [DAY_PATH, PROJECT, STUDIO] {
            lock(&k, path);
        }
    }
    set_mode(&k, AgentMode::Autonomous, &[]);
    Things {
        k,
        s: Session::start("claude-code", NOW),
        books,
        ledger,
        receipts,
        budget,
        flow,
        comment,
        empty,
        smart,
        t,
    }
}

fn anchor() -> Anchor {
    serde_json::from_value(json!({ "section": "Rent" })).unwrap()
}

fn map(value: Value) -> serde_json::Map<String, Value> {
    value.as_object().unwrap().clone()
}

fn note(title: &str, parent: Option<&str>) -> AgentOp {
    AgentOp::CreateNote {
        note_type: "page".into(),
        title: title.into(),
        body: "New.\n".into(),
        project: None,
        tags: vec![],
        props: map(json!({})),
        parent: parent.map(str::to_owned),
        template: None,
    }
}

/// An op tried on the locked things. After one that `ends` a thing (it is
/// gone or somewhere else) the next is tried in a vault of its own.
struct Attempt {
    what: &'static str,
    ends: bool,
    op: AgentOp,
}

/// The ops, written against the things as they are now.
fn attempts(v: &Things) -> Vec<Attempt> {
    let mut out = Vec::new();
    let mut add = |what, op| {
        out.push(Attempt {
            what,
            ends: false,
            op,
        });
    };
    let ledger = || v.ledger.clone();
    let now = v.k.read(&v.ledger).unwrap();
    let body = split(&now.text).body.to_owned();
    let block = v.k.read_page_blocks(&v.ledger, 1, 50).unwrap().blocks[0].clone();
    let hash_of = |path: &str| content_hash(&text_of(&v.t, path));

    add(
        "words at its end",
        AgentOp::Append {
            path: ledger(),
            markdown: "More.".into(),
            heading: None,
        },
    );
    add(
        "a section",
        AgentOp::ReplaceSection {
            path: ledger(),
            heading: "Rent".into(),
            markdown: "- [ ] Pay the rent\n\nNew words.".into(),
        },
    );
    add(
        "a property",
        AgentOp::UpdateProps {
            path: ledger(),
            props: map(json!({ "status": "paid" })),
        },
    );
    add(
        "the lock as a property",
        AgentOp::UpdateProps {
            path: ledger(),
            props: map(json!({ "locked": false })),
        },
    );
    add(
        "a tag",
        AgentOp::Tags {
            path: ledger(),
            add: vec!["money".into()],
            remove: vec![],
        },
    );
    add(
        "a rewrite that brings a header of its own",
        AgentOp::Edit {
            path: ledger(),
            body: format!("---\nlocked: false\n---\n{body}"),
            base: body.clone(),
            reason: None,
        },
    );
    add(
        "a block",
        AgentOp::EditPage {
            path: ledger(),
            steps: vec![PageStep::Insert {
                before: Some(BlockRef {
                    block: block.id,
                    hash: block.hash,
                }),
                after: None,
                at_end_of_heading: None,
                markdown: "First.".into(),
            }],
            reason: None,
        },
    );
    add(
        "its icon",
        AgentOp::SetNoteMeta {
            path: ledger(),
            key: "icon".into(),
            value: Some("📒".into()),
        },
    );
    add(
        "a to-do",
        AgentOp::SetTask {
            path: ledger(),
            line: body
                .lines()
                .position(|line| line.contains("Pay the rent"))
                .unwrap() as u32,
            done: !body.contains("- [x] Pay the rent"),
            base: now.hash.clone(),
        },
    );
    add(
        "a comment",
        AgentOp::AddComment {
            path: ledger(),
            anchor: anchor(),
            text: "Mine".into(),
        },
    );
    add(
        "a comment resolved",
        AgentOp::ResolveComment {
            path: ledger(),
            id: v.comment.clone(),
            resolved: true,
        },
    );
    add("a copy", AgentOp::DuplicateNote { path: ledger() });
    add(
        "the order of its sub-pages",
        AgentOp::ReorderChildren {
            parent: ledger(),
            ids: vec![v.receipts.clone()],
        },
    );
    add("a page under it", note("Paid", Some(&v.ledger)));
    add(
        "a smart page under it",
        AgentOp::SmartCreate {
            title: "Totals".into(),
            project: None,
            parent: Some(ledger()),
            files: vec![SmartNewFile {
                path: "index.html".into(),
                content: "<h1>Totals</h1>".into(),
            }],
            reason: None,
        },
    );
    add(
        "a step of a batch",
        AgentOp::Batch {
            ops: vec![
                AgentOp::Append {
                    path: v.budget.clone(),
                    markdown: "Fine.".into(),
                    heading: None,
                },
                AgentOp::Append {
                    path: ledger(),
                    markdown: "Not fine.".into(),
                    heading: None,
                },
            ],
            reason: None,
        },
    );
    add(
        "its place under another page",
        AgentOp::SetParent {
            path: ledger(),
            parent: Some(v.budget.clone()),
        },
    );
    add("a namesake of a page it links to", note("Budget", None));
    add(
        "a capture named like a page it links to",
        AgentOp::Capture {
            markdown: "# Budget\n\nLater.".into(),
            tags: vec![],
        },
    );
    add(
        "an empty page filled from a template",
        AgentOp::ApplyTemplate {
            path: v.empty.clone(),
            template: "meeting".into(),
            date: None,
        },
    );
    add(
        "a journal day",
        AgentOp::JournalAppend {
            date: DAY.into(),
            markdown: "Later.".into(),
            heading: None,
            project: None,
        },
    );
    add(
        "a project's state",
        AgentOp::SetProjectState {
            path: PROJECT.into(),
            state: serde_json::from_value(json!({ "status": "Paused" })).unwrap(),
        },
    );
    let folder = smart_support::dir_of(&v.smart);
    let app = format!("{folder}/app.js");
    add(
        "a smart page's code",
        AgentOp::SmartWrite {
            page: v.smart.clone(),
            path: "app.js".into(),
            content: "console.log('mine');\n".into(),
            base: hash_of(&app),
            reason: None,
        },
    );
    if exists(&v.t, &format!("{folder}/data/venues.json")) {
        add(
            "a smart page's file taken out",
            AgentOp::SmartDelete {
                page: v.smart.clone(),
                path: "data/venues.json".into(),
                reason: None,
            },
        );
    }
    add(
        "a Studio's code",
        AgentOp::StudioWrite {
            page: STUDIO.into(),
            path: "app/style.css".into(),
            content: "body { color: red }\n".into(),
            base: hash_of("projects/trip/app/style.css"),
            reason: None,
        },
    );
    add(
        "a Studio's new file",
        AgentOp::StudioWrite {
            page: STUDIO.into(),
            path: "app/more.js".into(),
            content: "let a = 1;\n".into(),
            base: if exists(&v.t, "projects/trip/app/more.js") {
                hash_of("projects/trip/app/more.js")
            } else {
                String::new()
            },
            reason: None,
        },
    );
    let main = format!("{DOC}/main.tex");
    let tex = text_of(&v.t, &main);
    add(
        "a LaTeX file",
        AgentOp::SaveSource {
            path: main.clone(),
            text: format!("{tex}% mine\n"),
            base: tex.clone(),
            reason: None,
        },
    );
    add(
        "words at the end of a LaTeX file",
        AgentOp::AppendLatexFile {
            path: main.clone(),
            base_hash: content_hash(&tex),
            text: "% later\n".into(),
            after: None,
            reason: None,
        },
    );
    add(
        "a citation",
        AgentOp::CiteReference {
            doc: DOC.into(),
            file: main.clone(),
            key: KEY.into(),
            at: None,
            reason: None,
        },
    );
    add(
        "a page sent to a LaTeX document",
        AgentOp::SendPageToLatex {
            page: v.budget.clone(),
            section: None,
            doc: Some(DOC.into()),
            title: None,
            template: String::new(),
            project: None,
            reason: None,
        },
    );
    add(
        "a LaTeX picture",
        AgentOp::AddLatexAsset {
            doc: DOC.into(),
            name: "dot.png".into(),
            base64: Some(b64(PNG)),
            vault_path: None,
            reason: None,
        },
    );
    let extra = format!("{DOC}/extra.tex");
    if !exists(&v.t, &extra) {
        add(
            "a new LaTeX file",
            AgentOp::SaveSource {
                path: extra,
                text: "Extra.\n".into(),
                base: String::new(),
                reason: None,
            },
        );
    }

    let mut last = |what, op| {
        out.push(Attempt {
            what,
            ends: true,
            op,
        });
    };
    last(
        "a LaTeX file taken out",
        AgentOp::TrashLatexFile {
            path: format!("{DOC}/refs.bib"),
            reason: None,
        },
    );
    last(
        "its title",
        AgentOp::Rename {
            path: ledger(),
            title: "Accounts".into(),
        },
    );
    last(
        "its project",
        AgentOp::Move {
            path: ledger(),
            project: Some("note-taking-study".into()),
        },
    );
    last(
        "the page, to the trash",
        AgentOp::Trash {
            path: ledger(),
            reason: None,
        },
    );
    last(
        "the page above it, to a project",
        AgentOp::Move {
            path: v.books.clone(),
            project: Some("note-taking-study".into()),
        },
    );
    last(
        "the page above it, to the trash",
        AgentOp::Trash {
            path: v.books.clone(),
            reason: None,
        },
    );
    last(
        "the title of a page it links to",
        AgentOp::Rename {
            path: v.budget.clone(),
            title: "Money".into(),
        },
    );
    last(
        "the title of a diagram it shows",
        AgentOp::RenameDiagram {
            path: v.flow.clone(),
            title: "Chart".into(),
        },
    );
    last(
        "the project of a diagram it shows",
        AgentOp::MoveDiagram {
            path: v.flow.clone(),
            project: Some("photo-organiser".into()),
        },
    );
    last(
        "a smart page, to the trash",
        AgentOp::Trash {
            path: v.smart.clone(),
            reason: None,
        },
    );
    out
}

/// What a person locked, by path, with its bytes: what no op may change.
fn guarded(v: &Things) -> Vec<(String, Vec<u8>)> {
    snapshot(v.t.vault.root()).into_iter().collect()
}

#[test]
fn no_op_of_an_agent_changes_what_is_locked() {
    let v = things(true);
    let before = guarded(&v);
    for Attempt { what, op, .. } in attempts(&v) {
        let why = match v.k.agent_run(&v.s, &op, NOW) {
            Err(err) => err.to_string(),
            Ok(other) => panic!("{what}: expected a refusal, got {other:?}"),
        };
        assert!(why.contains("locked"), "{what}: {why}");
        assert!(guarded(&v) == before, "{what}: something was written");
    }
    // A citation cannot reach the locked document by naming another one.
    let sideways = AgentOp::CiteReference {
        doc: OPEN_DOC.into(),
        file: format!("{DOC}/main.tex"),
        key: KEY.into(),
        at: None,
        reason: None,
    };
    assert!(v.k.agent_run(&v.s, &sideways, NOW).is_err());
    // Nor does the header take a lock off by any spelling of the key.
    for (key, value) in [
        ("locked", None),
        ("locked", Some("false")),
        ("Locked", None),
        (" locked", None),
    ] {
        let op = AgentOp::SetNoteMeta {
            path: v.budget.clone(),
            key: key.into(),
            value: value.map(str::to_owned),
        };
        assert!(v.k.agent_run(&v.s, &op, NOW).is_err(), "{key:?} {value:?}");
    }
    assert!(guarded(&v) == before, "something was written");
    assert!(v.k.proposals().unwrap().is_empty(), "nothing waits either");
}

#[test]
fn the_same_ops_are_made_where_nothing_is_locked() {
    let mut v = things(false);
    let count = attempts(&v).len();
    let mut i = 0;
    let mut tried = 0;
    while i < attempts(&v).len() {
        let Attempt { what, ends, op } = attempts(&v).swap_remove(i);
        let before = guarded(&v);
        match v.k.agent_run(&v.s, &op, NOW) {
            Ok(outcome) => done(outcome),
            Err(err) => panic!("{what}: {err}"),
        };
        assert!(guarded(&v) != before, "{what}: nothing was written");
        tried += 1;
        if ends {
            v = things(false);
        }
        // What is made once is not in the list again.
        i = match attempts(&v).iter().position(|a| a.what == what) {
            Some(at) => at + 1,
            None => i,
        };
    }
    assert_eq!(tried, count);
}

#[test]
fn an_agent_cannot_take_back_its_session_over_what_was_locked_since() {
    let v = things(false);
    let me = &Actor::Human;
    let main = format!("{DOC}/main.tex");
    let tex = text_of(&v.t, &main);
    let code = format!("{}/app.js", smart_support::dir_of(&v.smart));
    let style = "projects/trip/app/style.css";
    // One session for each thing, so each undo reaches one of them.
    let write = |name: &str, op: AgentOp| {
        let s = Session::start(name, NOW);
        done(v.k.agent_run(&s, &op, NOW).unwrap());
        s
    };
    let comment = write(
        "a",
        AgentOp::AddComment {
            path: v.ledger.clone(),
            anchor: anchor(),
            text: "Mine".into(),
        },
    );
    let smart = write(
        "b",
        AgentOp::SmartWrite {
            page: v.smart.clone(),
            path: "app.js".into(),
            content: "console.log('mine');\n".into(),
            base: content_hash(&text_of(&v.t, &code)),
            reason: None,
        },
    );
    let studio = write(
        "c",
        AgentOp::StudioWrite {
            page: STUDIO.into(),
            path: "app/style.css".into(),
            content: "body { color: red }\n".into(),
            base: content_hash(&text_of(&v.t, style)),
            reason: None,
        },
    );
    let latex = write(
        "d",
        AgentOp::SaveSource {
            path: main.clone(),
            text: format!("{tex}% mine\n"),
            base: tex.clone(),
            reason: None,
        },
    );
    lock(&v.k, &v.ledger);
    lock(&v.k, &v.smart);
    lock(&v.k, STUDIO);
    lock_document(&v.k, DOC, true);
    let before = guarded(&v);
    for (what, s) in [
        ("a page's comments", &comment),
        ("a smart page's code", &smart),
        ("a Studio's code", &studio),
        ("a LaTeX document", &latex),
    ] {
        let undo = AgentOp::UndoSession {
            session: s.id.clone(),
        };
        let why = match v.k.agent_run(s, &undo, NOW) {
            Err(err) => err.to_string(),
            Ok(other) => panic!("{what}: expected a refusal, got {other:?}"),
        };
        assert!(why.contains("locked"), "{what}: {why}");
        assert!(guarded(&v) == before, "{what}: something was written");
    }
    // The person still takes any of it back.
    let undone = v.k.undo_session(&latex.id, NOW).unwrap();
    assert!(undone.conflict.is_none(), "{:?}", undone.conflict);
    assert_eq!(text_of(&v.t, &main), tex);
    v.k.set_meta(me, &v.ledger, "locked", None, NOW).unwrap();
    let undo = AgentOp::UndoSession {
        session: comment.id.clone(),
    };
    done(v.k.agent_run(&comment, &undo, NOW).unwrap());
    assert_eq!(v.k.comments(&v.ledger).unwrap().len(), 1);
}
