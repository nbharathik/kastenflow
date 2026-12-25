//! What a person locked stays as it is for agents, whichever op they send:
//! every op that can reach a locked page, journal day, project page, smart
//! page, Studio or LaTeX document is tried by an agent that may work on its
//! own, and refused with nothing written. The same ops are then made in a
//! vault where nothing is locked, so each is known to change what it names.
//! The ops are in `attempts`, board nodes in `board_locks_hold`.

mod attempts;

use attempts::{Attempt, attempts};

use crate::common::{NOW, TempVault};
use crate::latex_more_common::{BASE, copy_dir, snapshot, text_of};
use crate::smart_support::{self, set_mode};
use crate::structure::{done, page};
use kasten_core::agent::{AgentOp, Session};
use kasten_core::comments::{Anchor, NewComment};
use kasten_core::config_keys::AgentMode;
use kasten_core::history::Actor;
use kasten_core::latex::LatexConfig;
use kasten_core::{Kasten, content_hash};
use serde_json::json;

const LEDGER: &str = "# Costs\n\nSee [[Budget]], [[map.canvas]] and ![[flow.drawio]].\n\n## Rent\n\n- [ ] Pay the rent\n\nOld words.\n";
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
    board: String,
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
    let board = k.create_board(me, "Map", None, NOW).unwrap();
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
        board,
        comment,
        empty,
        smart,
        t,
    }
}

fn anchor() -> Anchor {
    serde_json::from_value(json!({ "section": "Rent" })).unwrap()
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
            reply_to: None,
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
