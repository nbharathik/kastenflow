//! The ops that an agent sends in `agent_locks_hold`: each reaches something
//! that a person locked, by its own path or through what it takes along.

use super::{DAY, DOC, KEY, PROJECT, STUDIO, Things, anchor};
use crate::latex_more_common::{PNG, b64, exists, text_of};
use crate::smart_support;
use kasten_core::agent::{AgentOp, SmartNewFile};
use kasten_core::content_hash;
use kasten_core::frontmatter::split;
use kasten_core::pages::{BlockRef, PageStep};
use serde_json::{Value, json};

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
pub(super) struct Attempt {
    pub what: &'static str,
    pub ends: bool,
    pub op: AgentOp,
}

/// The ops, written against the things as they are now.
pub(super) fn attempts(v: &Things) -> Vec<Attempt> {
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
            reply_to: None,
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
            into: None,
            after: None,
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
        "the title of a board it names",
        AgentOp::RenameBoard {
            path: v.board.clone(),
            title: "Other".into(),
        },
    );
    last(
        "the project of a board it names",
        AgentOp::MoveBoard {
            path: v.board.clone(),
            project: Some("photo-organiser".into()),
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
