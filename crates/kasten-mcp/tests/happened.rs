//! `get_journal` with `happened`: what was written, changed and ticked in
//! the last days, by whom, for all of the vault or one project. It is the
//! same tool, small in what it answers, and it writes nothing.

mod common;

use std::fs;
use std::sync::Mutex;

use common::{Client, TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::{Instant, Kasten, today};
use kasten_mcp::tools::{Writes, call, call_in, specs};
use serde_json::{Value, json};

const PROJECT: &str = "photo-organiser";
const BY_PERSON: &str = "projects/photo-organiser/pages/harbour-notes.md";
const TODO_PAGE: &str = "library/errands.md";

/// A vault after some work: a page a person wrote in a project, a card an
/// agent wrote, and a to-do the agent ticked.
fn worked() -> (TempDir, Kasten, Session, String) {
    let v = vault();
    let page = "---\ntitle: Harbour notes\ntype: page\n---\nThe harbour opens at seven, and the boats come in on Thursdays.\n";
    fs::create_dir_all(v.0.join("projects/photo-organiser/pages")).unwrap();
    fs::write(v.0.join(BY_PERSON), page).unwrap();
    let errands = "---\ntitle: Errands\ntype: page\n---\n- [ ] Buy a lamp\n- [ ] Mend the crane\n";
    fs::write(v.0.join(TODO_PAGE), errands).unwrap();
    let k = Kasten::open(&v.0).unwrap();
    k.commit_external().unwrap();

    let s = Session::start("claude-code", Instant::now());
    let made = call(
        &k,
        &s,
        "capture",
        json!({"markdown": "Tides\n\nThey turn twice a day."}),
    )
    .unwrap();
    let card = made["result"]["path"].as_str().unwrap().to_owned();
    let hash = call(&k, &s, "read_note", json!({"note": TODO_PAGE})).unwrap()["hash"].clone();
    let ticked = call(
        &k,
        &s,
        "set_task",
        json!({"note": TODO_PAGE, "line": 0, "done": true, "hash": hash}),
    )
    .unwrap();
    assert_eq!(ticked["status"], "done", "{ticked}");
    (v, k, s, card)
}

/// The entry of `path` in a list of the answer.
fn entry<'a>(out: &'a Value, list: &str, path: &str) -> &'a Value {
    out[list]
        .as_array()
        .and_then(|all| all.iter().find(|e| e["path"] == path))
        .unwrap_or_else(|| panic!("{path} is not in {list}: {out}"))
}

/// Whether `path` is named anywhere in the answer.
fn names(out: &Value, path: &str) -> bool {
    out.to_string().contains(path)
}

/// Nothing in the answer is null, an empty list or an empty object.
fn says_nothing_empty(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Array(list) => !list.is_empty() && list.iter().all(says_nothing_empty),
        Value::Object(map) => !map.is_empty() && map.values().all(says_nothing_empty),
        _ => true,
    }
}

#[test]
fn a_week_says_what_was_written_and_ticked_and_by_whom() {
    let (_v, k, s, card) = worked();
    let commits = k.log(None, 1_000).unwrap().len();
    let out = call(&k, &s, "get_journal", json!({"happened": "week"})).unwrap();
    assert_eq!(out["to"], today(), "{out}");

    let person = entry(&out, "written", BY_PERSON);
    assert_eq!(person["title"], "Harbour notes");
    assert_eq!(person["by"], "user", "{person}");
    assert_eq!(person["day"], today());
    assert!(person.get("agents").is_none(), "{person}");

    let agent = entry(&out, "written", &card);
    assert_eq!(agent["by"], "agent", "{agent}");
    assert_eq!(agent["agents"], json!(["claude-code"]));

    let done = entry(&out, "done", TODO_PAGE);
    assert_eq!(
        *done,
        json!({"text": "Buy a lamp", "path": TODO_PAGE, "day": today(), "agent": "claude-code"})
    );
    assert!(!out["done"].to_string().contains("Mend the crane"), "{out}");

    let projects = out["projects"].as_array().unwrap();
    assert!(projects.iter().any(|p| p["folder"] == PROJECT), "{out}");
    let agents = out["agents"].as_array().unwrap();
    assert!(agents.iter().any(|a| a["client"] == "claude-code"), "{out}");
    assert!(says_nothing_empty(&out), "{out}");
    assert!(out.get("message").is_none(), "{out}");
    assert_eq!(k.log(None, 1_000).unwrap().len(), commits, "it only reads");

    // From today is the same days' work, and so is the one day.
    for happened in [json!("day"), json!(today())] {
        let out = call(&k, &s, "get_journal", json!({"happened": happened})).unwrap();
        assert_eq!(out["from"], today(), "{out}");
        assert!(names(&out, BY_PERSON) && names(&out, &card), "{out}");
    }
}

#[test]
fn a_project_by_its_folder_or_its_title_is_that_project_alone() {
    let (_v, k, s, card) = worked();
    for project in [PROJECT, "Photo organiser"] {
        for happened in ["week", "review"] {
            let out = call(
                &k,
                &s,
                "get_journal",
                json!({"happened": happened, "project": project}),
            )
            .unwrap();
            assert_eq!(out["project"], PROJECT, "{out}");
            entry(&out, "written", BY_PERSON);
            assert!(!names(&out, &card) && !names(&out, TODO_PAGE), "{out}");
        }
    }
    let none = call(
        &k,
        &s,
        "get_journal",
        json!({"happened": "week", "project": "nope"}),
    )
    .unwrap_err();
    assert!(none.contains("No project called"), "{none}");
}

#[test]
fn days_in_which_nothing_happened_are_one_line() {
    let (_v, k, s, _) = worked();
    let out = call(
        &k,
        &s,
        "get_journal",
        json!({"happened": "2001-01-01", "date": "2001-01-07"}),
    )
    .unwrap();
    assert_eq!(out["from"], "2001-01-01", "{out}");
    assert_eq!(out["to"], "2001-01-07", "{out}");
    assert_eq!(out["message"], "Nothing happened in these days.", "{out}");
    assert!(says_nothing_empty(&out), "{out}");
}

#[test]
fn a_wrong_word_or_day_is_refused_with_the_words_that_work() {
    let (_v, k, s, _) = worked();
    for bad in ["month", "7d", "2026-02-30"] {
        let why = call(&k, &s, "get_journal", json!({"happened": bad})).unwrap_err();
        for word in ["`day`", "`week`", "`review`", "2026-10-23"] {
            assert!(why.contains(word), "{bad}: {why}");
        }
    }
    let late = call(
        &k,
        &s,
        "get_journal",
        json!({"happened": "2026-10-09", "date": "2026-10-02"}),
    )
    .unwrap_err();
    assert!(late.contains("is after the last"), "{late}");
    let day = call(
        &k,
        &s,
        "get_journal",
        json!({"happened": "week", "date": "soon"}),
    )
    .unwrap_err();
    assert!(day.contains("Not a day"), "{day}");
    // Without it, or with nothing in it, the answer is the day's page as before.
    for args in [
        json!({"date": "2001-01-01"}),
        json!({"date": "2001-01-01", "happened": " "}),
    ] {
        let page = call(&k, &s, "get_journal", args).unwrap();
        assert_eq!(page, json!({"date": "2001-01-01", "exists": false}));
    }
}

#[test]
fn a_chat_that_previews_its_changes_gets_the_same_and_is_told_what_is_missing() {
    let (_v, k, s, _) = worked();
    let set = Mutex::new(k.begin_changes(&s, Instant::now()));
    let ask = || {
        call_in(
            &k,
            &s,
            Writes::Staged(&set),
            "get_journal",
            json!({"happened": "week"}),
        )
        .unwrap()
    };
    let direct = call(&k, &s, "get_journal", json!({"happened": "week"})).unwrap();
    assert_eq!(ask(), direct);
    call_in(
        &k,
        &s,
        Writes::Staged(&set),
        "append",
        json!({"note": BY_PERSON, "markdown": "Not yet saved."}),
    )
    .unwrap();
    let out = ask();
    assert!(
        out["note"].as_str().unwrap().contains("staged changes"),
        "{out}"
    );
    entry(&out, "written", BY_PERSON);
}

#[test]
fn it_is_an_argument_of_the_journal_and_no_new_tool() {
    let all = specs();
    let with: Vec<&str> = all
        .iter()
        .filter(|t| t.input_schema["properties"].get("happened").is_some())
        .map(|t| t.name.as_ref())
        .collect();
    assert_eq!(with, ["get_journal"]);
    let tool = all.iter().find(|t| t.name == "get_journal").unwrap();
    assert!(tool.read_only);
    assert!(!all.iter().any(|t| t.name.contains("happened")));

    // An agent that is sent only the few tools has it, and it answers over the wire.
    let (v, k, ..) = worked();
    drop(k);
    let mut c = Client::start_few(&v.0, "claude-code");
    assert!(c.tools().iter().any(|t| t == "get_journal"));
    let out = c.call("get_journal", json!({"happened": "week"})).unwrap();
    entry(&out, "written", BY_PERSON);
}
