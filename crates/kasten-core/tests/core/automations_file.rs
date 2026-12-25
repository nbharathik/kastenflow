//! The files of automations: what is refused, that a change keeps every byte
//! it is not about, that they stay out of the notes, and that no agent can
//! write one.

use std::fs;

use kasten_core::agent::{AgentOp, Session};
use kasten_core::automation::file::{change, check, read, write};
use kasten_core::automation::{Draft, Engine, Every, Into, Limits, Report, Step, Weekday, When};
use kasten_core::history::Actor;
use kasten_core::{Kasten, Outcome};
use serde_json::{Value, json};

use crate::change_sets::{open, snapshot};
use crate::common::NOW;

const PATH: &str = "automations/weekly-review.md";

pub fn journal(when: When) -> Draft {
    Draft {
        title: "Weekly review".into(),
        when,
        steps: vec![Step::Journal {
            text: "Reviewed on {{date}}".into(),
        }],
        prompt: String::new(),
        limits: Limits::default(),
        without_review: false,
    }
}

pub fn every_day(at: &str) -> When {
    When::Time {
        every: Every::Day,
        at: at.into(),
        days: vec![],
        day: None,
    }
}

fn asking() -> Draft {
    Draft {
        steps: vec![
            Step::Fill {
                what: Report::WeeklyReview,
                into: Into::Page,
            },
            Step::Ask {
                engine: Engine::Chat,
                provider: Some("My, provider: #1".into()),
                model: Some("a-model/7.5".into()),
            },
        ],
        prompt: "Look at the week.\n\n---\n\nThen write.".into(),
        ..journal(When::Time {
            every: Every::Week,
            at: "16:00".into(),
            days: vec![Weekday::Friday, Weekday::Monday],
            day: None,
        })
    }
}

fn of_every_kind() -> Vec<Draft> {
    let steps = vec![
        Step::AddTag { tag: "2026".into() },
        Step::RemoveTag { tag: "no".into() },
        Step::Move { project: None },
        Step::Move {
            project: Some("photo-organiser".into()),
        },
        Step::Journal {
            text: "a: \"b\" #c, [d] {e}\n- 'f' \\ – ü".into(),
        },
        Step::Create {
            template: "Meeting: notes".into(),
            title: "{{title}}, again".into(),
            project: None,
        },
    ];
    vec![
        journal(When::Button),
        journal(every_day("00:00")),
        journal(When::Time {
            every: Every::Month,
            at: "23:59".into(),
            days: vec![],
            day: Some(31),
        }),
        Draft {
            steps: steps.clone(),
            without_review: true,
            limits: Limits {
                dollars: 0.25,
                runs_a_day: 50,
                ..Limits::default()
            },
            ..journal(When::Capture)
        },
        Draft {
            title: "yes".into(),
            steps,
            ..journal(When::Tag { tag: "true".into() })
        },
        asking(),
    ]
}

/// A file whose top holds these lines after its type.
fn file(lines: &str, body: &str) -> String {
    format!("---\ntype: automation\n{lines}\n---\n{body}")
}

const STEP: &str = "do: [{kind: journal, text: Hello}]";
const ASK: &str = "do: [{kind: ask, engine: codex}]";

#[test]
fn a_bad_file_is_refused_with_a_sentence() {
    let with = |rest: &str| file(&format!("title: T\n{rest}"), "");
    let when = |when: &str| with(&format!("when: {when}\n{STEP}"));
    let steps = |start: &str, steps: &str| with(&format!("when: {{kind: {start}}}\ndo: {steps}"));
    let limits = |limits: &str| with(&format!("when: {{kind: button}}\n{STEP}\nlimits: {limits}"));
    let bad: Vec<(String, &str)> = vec![
        (String::new(), "type: automation"),
        ("Just text".into(), "type: automation"),
        (
            "---\ntype: page\ntitle: T\n---\n".into(),
            "type: automation",
        ),
        (
            "---\ntype: automation\ntitle: [T\n---\n".into(),
            "cannot be read",
        ),
        (
            file(&format!("when: {{kind: button}}\n{STEP}"), ""),
            "title",
        ),
        (
            file(
                &format!("title: T\ntitle: U\nwhen: {{kind: button}}\n{STEP}"),
                "",
            ),
            "cannot be read",
        ),
        (with(STEP), "when it starts"),
        (with("when: {kind: button}"), "what it does"),
        (when("daily"), "no kind"),
        (when("{kind: sunrise}"), "sunrise"),
        (when("{kind: button, at: \"09:00\"}"), "“at”"),
        (when("{kind: capture, tag: x}"), "“tag”"),
        (
            when("{kind: time, every: day, at: \"09:00\", zone: utc}"),
            "“zone”",
        ),
        (
            when("{kind: time, every: hour, at: \"09:00\"}"),
            "cannot be read",
        ),
        (when("{kind: time, every: day}"), "cannot be read"),
        (when("{kind: time, every: day, at: \"24:00\"}"), "24:00"),
        (when("{kind: time, every: day, at: \"9:00\"}"), "9:00"),
        (when("{kind: time, every: day, at: \"+9:00\"}"), "+9:00"),
        (
            when("{kind: time, every: day, at: \"09:00\", days: [monday]}"),
            "every week",
        ),
        (
            when("{kind: time, every: week, at: \"09:00\"}"),
            "at least one day",
        ),
        (
            when("{kind: time, every: week, at: \"09:00\", days: [monday, monday]}"),
            "twice",
        ),
        (when("{kind: time, every: month, at: \"09:00\"}"), "1 to 31"),
        (
            when("{kind: time, every: month, at: \"09:00\", day: 32}"),
            "1 to 31",
        ),
        (
            when("{kind: time, every: month, at: \"09:00\", day: 0}"),
            "1 to 31",
        ),
        (when("{kind: tag, tag: \"#x\"}"), "not a tag"),
        (when("{kind: tag, tag: \"\"}"), "empty"),
        (steps("button", "[]"), "no step"),
        (steps("button", "{kind: journal, text: a}"), "list of steps"),
        (steps("button", "[{kind: shell, command: ls}]"), "shell"),
        (
            steps("button", "[{kind: journal, text: a, then: b}]"),
            "“then”",
        ),
        (steps("button", "[{kind: journal}]"), "Step 1"),
        (steps("button", "[{kind: journal, text: \" \"}]"), "empty"),
        (
            steps("button", "[{kind: add-tag, tag: x}]"),
            "needs the note",
        ),
        (steps("button", "[{kind: move}]"), "needs the note"),
        (
            steps("capture", "[{kind: move, project: ../x}]"),
            "not a project",
        ),
        (
            steps("tag, tag: Idea", "[{kind: add-tag, tag: idea}]"),
            "again",
        ),
        (
            steps("button", "[{kind: create, template: ai/x, title: T}]"),
            "AI action",
        ),
        (
            steps(
                "button",
                "[{kind: ask, engine: codex}, {kind: journal, text: a}]",
            ),
            "last",
        ),
        (
            steps(
                "button",
                "[{kind: ask, engine: codex}, {kind: ask, engine: codex}]",
            ),
            "twice",
        ),
        (
            steps("button", "[{kind: ask, engine: codex}]"),
            "does not say what",
        ),
        (steps("button", "[{kind: ask, engine: gemini}]"), "Step 1"),
        (
            steps("button", "[{kind: ask, engine: codex, provider: x}]"),
            "Only the chat",
        ),
        (
            steps("button", "[{kind: ask, engine: codex, model: --yolo}]"),
            "--yolo",
        ),
        (
            file(
                &format!("title: T\nreview: false\nwhen: {{kind: button}}\n{ASK}"),
                "Do it.",
            ),
            "looked at first",
        ),
        (
            file(
                &format!("title: T\nreview: \"no\"\nwhen: {{kind: button}}\n{STEP}"),
                "",
            ),
            "true or false",
        ),
        (limits("{turns: 0}"), "turns"),
        (limits("{turns: 51}"), "turns"),
        (limits("{minutes: 31}"), "minutes"),
        (limits("{tokens: 1000001}"), "tokens"),
        (limits("{dollars: 5.01}"), "dollars"),
        (limits("{dollars: .nan}"), "imits"),
        (limits("{runs-a-day: 51}"), "runs a day"),
        (limits("{turns: 3, seconds: 9}"), "seconds"),
        (limits("none"), "cannot be read"),
        (
            format!("{}{}", when("{kind: button}"), "x".repeat(70_000)),
            "too long",
        ),
    ];
    for (text, word) in bad {
        let why = read(&text).expect_err(&text);
        assert!(why.contains(word), "{text}\n said: {why}\n without: {word}");
    }
}

#[test]
fn a_draft_comes_back_from_its_file_as_it_was() {
    for draft in of_every_kind() {
        check(&draft).unwrap();
        let text = write(&draft, "01TEST", "2026-10-01T09:00:00Z");
        assert_eq!(read(&text).as_ref(), Ok(&draft), "{text}");
        // Nothing to change: not a byte is.
        assert_eq!(change(&text, &draft).unwrap(), text);
    }
}

#[test]
fn a_change_from_any_draft_to_any_other_is_made() {
    for from in of_every_kind() {
        let text = write(&from, "01TEST", "2026-10-01T09:00:00Z");
        for to in of_every_kind() {
            let changed = change(&text, &to).unwrap();
            assert_eq!(read(&changed).as_ref(), Ok(&to), "{changed}");
            assert!(changed.contains("id: 01TEST"));
        }
    }
}

const BY_HAND: &str = "\u{feff}---\r\n# mine\r\ntype: automation   # keep\r\ntitle: Old\r\nwhen: {kind: button}  # by hand\r\ncolour:\r\n  - red\r\ndo:\r\n  - {kind: ask, engine: codex}\r\nx-other: 'a'\r\n---\r\n\r\n\r\n  First line.  \r\nSecond.\t\r\n\r\n\r\n";

#[test]
fn a_change_keeps_every_other_line_comment_and_line_end() {
    let draft = read(BY_HAND).unwrap();
    assert_eq!(draft.prompt, "First line.  \nSecond.");
    let titled = Draft {
        title: "New".into(),
        ..draft.clone()
    };
    assert_eq!(
        change(BY_HAND, &titled).unwrap(),
        BY_HAND.replace("title: Old", "title: New")
    );
    let timed = Draft {
        when: every_day("09:00"),
        ..draft.clone()
    };
    assert_eq!(
        change(BY_HAND, &timed).unwrap(),
        BY_HAND.replace("{kind: button}", "{kind: time, every: day, at: \"09:00\"}")
    );
    let asked = Draft {
        prompt: "One.\nTwo.".into(),
        ..draft.clone()
    };
    assert_eq!(
        change(BY_HAND, &asked).unwrap(),
        BY_HAND.replace("First line.  \r\nSecond.", "One.\r\nTwo.")
    );
    // Without the agent the text stays in the file: a person wrote it.
    let plain = Draft {
        prompt: String::new(),
        ..journal(When::Button)
    };
    let text = change(BY_HAND, &plain).unwrap();
    assert!(text.contains("  First line.  \r\nSecond.\t\r\n\r\n\r\n"));
    assert!(!text.replace("\r\n", "").contains('\n'), "{text:?}");
}

#[test]
fn a_file_that_cannot_be_changed_safely_is_refused() {
    // The list goes on after a comment that is not part of it.
    let text = file(
        "title: T\nwhen: {kind: button}\ndo:\n- {kind: journal, text: a}\n# between\n- {kind: journal, text: b}",
        "",
    );
    assert!(read(&text).is_ok());
    let err = change(&text, &journal(When::Button)).unwrap_err();
    assert!(err.to_string().contains("text editor"), "{err}");
    let broken = "---\ntype: automation\ntitle: [T\n---\n";
    let err = change(broken, &journal(When::Button)).unwrap_err();
    assert!(err.to_string().contains("Mend it"), "{err}");
}

#[test]
fn saving_is_one_commit_that_undo_takes_back() {
    let (t, k, _) = open();
    let root = t.vault.root();
    let before = snapshot(root);
    let draft = journal(every_day("09:00"));
    let made = k
        .save_automation(&Actor::Human, None, None, &draft, NOW)
        .unwrap();
    assert_eq!(made.path, PATH);
    assert_eq!(made.draft.as_ref(), Ok(&draft));
    assert!(made.id.is_some());
    let head = |k: &Kasten| k.log(None, 1).unwrap()[0].clone();
    assert_eq!(head(&k).summary, "automation: Weekly review");
    // A second one of that name gets a file of its own.
    let other = k
        .save_automation(&Actor::Human, None, None, &draft, NOW)
        .unwrap();
    assert_eq!(other.path, "automations/weekly-review-2.md");
    k.undo_commit(&head(&k).id, NOW).unwrap();

    let later = Draft {
        title: "Review".into(),
        ..draft
    };
    let saved = k
        .save_automation(&Actor::Human, Some(PATH), Some(&made.hash), &later, NOW)
        .unwrap();
    assert_ne!(saved.hash, made.hash);
    // Over what it was before: refused, nothing written.
    let text = fs::read(root.join(PATH)).unwrap();
    let err = k
        .save_automation(&Actor::Human, Some(PATH), Some(&made.hash), &later, NOW)
        .unwrap_err();
    assert!(err.to_string().contains("changed since"), "{err}");
    assert_eq!(fs::read(root.join(PATH)).unwrap(), text);
    k.undo_commit(&head(&k).id, NOW).unwrap();
    assert_eq!(k.automation(PATH).unwrap().hash, made.hash);

    k.trash_automation(&Actor::Human, PATH, NOW).unwrap();
    assert!(k.automations().unwrap().is_empty());
    k.undo_commit(&head(&k).id, NOW).unwrap();
    assert_eq!(k.automations().unwrap().len(), 1);
    fs::remove_file(root.join(PATH)).unwrap();
    assert_eq!(snapshot(root), before);
}

#[test]
fn only_automations_are_saved_and_trashed_as_such() {
    let (t, k, session) = open();
    let draft = journal(When::Button);
    let page = "library/welcome-to-kasten.md";
    for path in [
        page,
        "automations/../library/welcome-to-kasten.md",
        "automations/none.md",
    ] {
        k.save_automation(&Actor::Human, Some(path), None, &draft, NOW)
            .unwrap_err();
        k.trash_automation(&Actor::Human, path, NOW).unwrap_err();
    }
    assert!(t.vault.exists(page));
    // Nor by an agent, or with an agent's name on it.
    let approved = Actor::Approved {
        client: "x".into(),
        session: "s".into(),
        by: "me".into(),
    };
    for actor in [session.actor(), approved] {
        let err = k
            .save_automation(&actor, None, None, &draft, NOW)
            .unwrap_err();
        assert!(err.to_string().contains("Only a person"), "{err}");
    }
    assert!(k.automations().unwrap().is_empty());
}

#[test]
fn a_plain_note_in_the_folder_stays_a_note_and_an_automation_is_none() {
    let (t, _, _) = open();
    let root = t.vault.root();
    let put = |path: &str, text: &str| {
        fs::create_dir_all(root.join(path).parent().unwrap()).unwrap();
        fs::write(root.join(path), text).unwrap();
    };
    let body = "Quokkaword [[Zettelkasten method]] #quokka\n\n- [ ] Not a to-do\n";
    let good = write(&journal(When::Button), "01TEST", "2026-10-01") + body;
    put(PATH, &good);
    put(
        "automations/broken.md",
        &format!("---\ntype: automation\ntitle: [T\n---\n{body}"),
    );
    put(
        "automations/ideas.md",
        "---\ntitle: Ideas for automations\n---\nNarwhalword\n",
    );
    put("automations/old/deeper.md", &good);
    put("library/elsewhere.md", &good);
    let k = Kasten::open(root).unwrap();

    let found = k.automations().unwrap();
    let paths: Vec<&str> = found.iter().map(|f| f.path.as_str()).collect();
    assert_eq!(paths, ["automations/broken.md", PATH]);
    assert!(found[0].draft.is_err());
    assert!(found[1].draft.is_ok());

    let listed: Vec<String> = k.list().unwrap().into_iter().map(|n| n.path).collect();
    let notes = [
        "automations/ideas.md",
        "automations/old/deeper.md",
        "library/elsewhere.md",
    ];
    for path in notes {
        assert!(listed.contains(&path.to_owned()), "{path}");
        assert_eq!(k.read(path).unwrap().meta.kind, "page");
        k.automation(path).unwrap_err();
    }
    let ours = [PATH.to_owned(), "automations/broken.md".to_owned()];
    assert!(ours.iter().all(|path| !listed.contains(path)));
    assert!(k.notes_at(&ours).unwrap().is_empty());
    let hits = k.search("Quokkaword", 20).unwrap();
    assert!(hits.iter().all(|hit| !ours.contains(&hit.path)));
    assert_eq!(k.search("Narwhalword", 20).unwrap().len(), 1);
    assert!(k.tasks().unwrap().iter().all(|t| !ours.contains(&t.path)));
    let links = k.backlinks("library/zettelkasten-method.md").unwrap();
    assert!(links.iter().all(|link| !ours.contains(&link.path)));
    let graph = k.graph(&kasten_core::graph::Scope::Vault).unwrap();
    assert!(graph.nodes.iter().all(|node| !ours.contains(&node.id)));
}

#[test]
fn renaming_a_page_or_a_tag_does_not_touch_an_automation() {
    let (t, _, _) = open();
    let root = t.vault.root();
    let text = write(&asking(), "01TEST", "2026-10-01")
        .replace("type: automation\n", "type: automation\ntags: [paper]\n")
        + "See [[Zettelkasten method]].\n";
    fs::create_dir_all(root.join("automations")).unwrap();
    fs::write(root.join(PATH), &text).unwrap();
    let k = Kasten::open(root).unwrap();
    k.start_history().unwrap();
    k.rename(
        &Actor::Human,
        "library/zettelkasten-method.md",
        "Slip boxes",
        NOW,
    )
    .unwrap();
    k.rename_tag(&Actor::Human, "paper", "article", NOW)
        .unwrap();
    assert_eq!(fs::read_to_string(root.join(PATH)).unwrap(), text);
}

fn op(value: Value) -> AgentOp {
    serde_json::from_value(value).unwrap()
}

/// Every op of an agent that names a note, on `path`.
fn ops_on(path: &str) -> Vec<AgentOp> {
    let page = "library/welcome-to-kasten.md";
    [
        json!({"kind": "append", "path": path, "markdown": "x"}),
        json!({"kind": "replace_section", "path": path, "heading": "A", "markdown": "x"}),
        json!({"kind": "update_props", "path": path, "props": {"type": "automation"}}),
        json!({"kind": "tags", "path": path, "add": ["x"]}),
        json!({"kind": "rename", "path": path, "title": "Other"}),
        json!({"kind": "move", "path": path, "project": null}),
        json!({"kind": "trash", "path": path}),
        json!({"kind": "edit", "path": path, "body": "x", "base": ""}),
        json!({"kind": "edit_page", "path": path, "steps": []}),
        json!({"kind": "set_parent", "path": path, "parent": page}),
        json!({"kind": "set_parent", "path": page, "parent": path}),
        json!({"kind": "reorder_children", "parent": path, "ids": []}),
        json!({"kind": "duplicate_note", "path": path}),
        json!({"kind": "set_note_meta", "path": path, "key": "title", "value": "x"}),
        json!({"kind": "apply_template", "path": path, "template": "meeting"}),
        json!({"kind": "set_task", "path": path, "line": 1, "done": true, "base": ""}),
        json!({"kind": "merge_notes", "into": page, "from": [path]}),
        json!({"kind": "merge_notes", "into": path, "from": [page]}),
        json!({"kind": "split_page", "path": path}),
        json!({"kind": "create_note", "type": "page", "title": "Sub", "parent": path}),
        json!({"kind": "smart_create", "title": "Sub", "parent": path, "files": []}),
        json!({"kind": "smart_write", "page": path, "path": "index.html", "content": "x"}),
    ]
    .into_iter()
    .map(op)
    .collect()
}

#[test]
fn no_agent_can_touch_the_folder_directly_in_a_batch_or_staged() {
    let (t, _, _) = open();
    let root = t.vault.root();
    fs::create_dir_all(root.join("automations")).unwrap();
    fs::write(
        root.join(PATH),
        write(&journal(When::Button), "01TEST", "2026-10-01"),
    )
    .unwrap();
    // A plain note there could be made an automation: it is closed too.
    fs::write(
        root.join("automations/ideas.md"),
        "---\nid: 01IDEAS\n---\nText\n",
    )
    .unwrap();
    let k = Kasten::open(root).unwrap();
    k.start_history().unwrap();
    k.trash(&Actor::Human, "automations/ideas.md", NOW).unwrap();
    let trashed = k.list_trash().unwrap();
    let trashed = trashed
        .iter()
        .find(|t| t.original == "automations/ideas.md")
        .unwrap();
    let restore = op(json!({"kind": "restore_note", "path": trashed.trashed.clone()}));
    fs::write(
        root.join("automations/ideas.md"),
        "---\nid: 01IDEA2\n---\nText\n",
    )
    .unwrap();
    k.rescan(NOW.millis).unwrap();
    let before = snapshot(root);

    let session = Session::start("kasten-chat", NOW);
    k.trust_session(&session.id, NOW.millis + 3_600_000)
        .unwrap();
    let spellings = [
        PATH,
        "automations/ideas.md",
        "automations/new.md",
        "Automations/weekly-review.md",
        "AUTOMATIONS/ideas.md",
        "automationſ/ideas.md",
        "./automations/ideas.md",
        "library/../automations/ideas.md",
        "automations//ideas.md",
    ];
    let mut ops: Vec<AgentOp> = spellings.iter().flat_map(|path| ops_on(path)).collect();
    ops.push(restore);
    let note = op(json!({"kind": "capture", "markdown": "A thought"}));
    for op in ops {
        assert!(k.agent_run(&session, &op, NOW).is_err(), "{op:?}");
        let batch = AgentOp::Batch {
            ops: vec![note.clone(), op.clone()],
            reason: None,
        };
        assert!(k.agent_run(&session, &batch, NOW).is_err(), "{batch:?}");
        let mut set = k.begin_changes(&session, NOW);
        assert!(k.stage(&mut set, &session, &op, NOW).is_err(), "{op:?}");
        assert!(set.files.is_empty());
    }
    assert_eq!(snapshot(root), before);
}

#[test]
fn what_an_agent_makes_never_lands_in_the_folder() {
    let (_t, k, session) = open();
    k.trust_session(&session.id, NOW.millis + 3_600_000)
        .unwrap();
    let text = write(&journal(When::Button), "01TEST", "2026-10-01");
    let made = [
        json!({"kind": "capture", "markdown": text}),
        json!({"kind": "create_note", "type": "page", "title": "automations/x", "body": text}),
        json!({"kind": "create_note", "type": "page", "title": "../automations/x", "body": text}),
        json!({"kind": "create_project", "title": "automations"}),
        json!({"kind": "create_note", "type": "page", "title": "X", "project": "../automations"}),
    ];
    for value in made {
        let done = k.agent_run(&session, &op(value), NOW);
        if let Ok(Outcome::Done { result }) = done {
            assert!(
                !result["path"]
                    .as_str()
                    .unwrap_or("")
                    .starts_with("automations")
            );
        }
    }
    assert!(k.automations().unwrap().is_empty());
    assert!(!k.root().join("automations").exists());
}

#[test]
fn the_examples_are_the_ones_the_window_offers() {
    #[derive(serde::Deserialize)]
    struct Shared {
        id: String,
        line: String,
        draft: Draft,
    }
    let file = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../fixtures/automations/starters.json"
    );
    let shared: Vec<Shared> =
        serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap();
    let ours = kasten_core::automation::starters::starters();
    assert_eq!(ours.len(), shared.len());
    for (ours, shared) in ours.into_iter().zip(shared) {
        assert_eq!((ours.id, ours.about), (shared.id, shared.line));
        assert_eq!(ours.title, shared.draft.title);
        assert_eq!(ours.draft, shared.draft);
    }
}
