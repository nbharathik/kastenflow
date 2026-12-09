//! The `skills` tool: one tool with a kind. Skills are pages tagged #skill in the Skills project. Listing and
//! reading change nothing; saving is a write like any other, so the modes, locks and undo hold for it.

mod common;

use common::{Client, TempDir, vault};
use kasten_core::agent::Session;
use kasten_core::config_keys::{AgentMode, AgentsConfig};
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{call, specs};
use serde_json::{Value, json};

fn open() -> (TempDir, Kasten, Session) {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    (v, k, Session::start("claude-code", Instant::now()))
}

/// A vault where the person has set up skills.
fn ready() -> (TempDir, Kasten, Session) {
    let (t, k, s) = open();
    k.setup_skills(&Actor::Human, Instant::now()).unwrap();
    (t, k, s)
}

fn skills(k: &Kasten, s: &Session, args: Value) -> Result<Value, String> {
    call(k, s, "skills", args)
}

fn titles(list: &Value) -> Vec<String> {
    let mut names: Vec<String> = list["skills"]
        .as_array()
        .unwrap_or_else(|| panic!("{list}"))
        .iter()
        .map(|s| s["title"].as_str().unwrap().to_owned())
        .collect();
    names.sort();
    names
}

fn set_mode(k: &Kasten, mode: AgentMode) {
    let mut config = k.config();
    config.agents = Some(AgentsConfig {
        mode: Some(mode),
        ..AgentsConfig::default()
    });
    k.set_config(config).unwrap();
}

#[test]
fn the_tool_is_one_short_tool_with_a_kind() {
    let all = specs();
    let tool = all.iter().find(|t| t.name == "skills").expect("listed");
    let schema = tool.input_schema.to_string();
    for kind in ["list", "read", "save", "skill_kind", "active_only"] {
        assert!(schema.contains(kind), "{kind}");
    }
    assert!(tool.description.len() < 600, "{}", tool.description.len());
    assert!(!tool.read_only, "saving writes");
}

#[test]
fn before_setup_there_are_none_and_the_agent_is_told_who_sets_them_up() {
    let (t, k, s) = open();
    let before = std::fs::read_dir(&t.0).unwrap().count();
    let list = skills(&k, &s, json!({"kind": "list"})).unwrap();
    assert_eq!(list["skills"], json!([]));
    assert!(list["note"].as_str().unwrap().contains("Set up Skills"));
    let err = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "Tone", "skill_kind": "skill", "body": "Plain."}),
    )
    .unwrap_err();
    assert!(err.contains("Set up Skills"), "{err}");
    assert!(skills(&k, &s, json!({"kind": "read", "title": "Tone"})).is_err());
    assert_eq!(std::fs::read_dir(&t.0).unwrap().count(), before);
}

#[test]
fn skills_are_listed_and_filtered_and_read_whole() {
    let (_t, k, s) = ready();
    let all = skills(&k, &s, json!({"kind": "list"})).unwrap();
    assert_eq!(titles(&all), ["About me", "How I write", "Slide style"]);
    assert!(all.get("note").is_none(), "{all}");
    let styles = skills(&k, &s, json!({"kind": "list", "skill_kind": "style"})).unwrap();
    assert_eq!(titles(&styles), ["Slide style"]);
    // What is for everything comes with what is for slides.
    let slides = skills(&k, &s, json!({"kind": "list", "for": ["slides"]})).unwrap();
    assert_eq!(titles(&slides), ["About me", "Slide style"]);
    let both = skills(&k, &s, json!({"kind": "list", "for": ["pages", "slides"]})).unwrap();
    assert_eq!(titles(&both), ["About me", "How I write", "Slide style"]);
    let row = &slides["skills"][1];
    assert_eq!(row["kind"], json!("style"));
    assert_eq!(row["for"], json!(["slides"]));
    assert_eq!(row["status"], json!("active"));

    let page = skills(&k, &s, json!({"kind": "read", "title": "slide style"})).unwrap();
    assert_eq!(page["title"], json!("Slide style"));
    assert!(
        page["body"].as_str().unwrap().contains("One idea"),
        "{page}"
    );
    assert!(!page["body"].as_str().unwrap().contains("---"));
    let by_id = skills(&k, &s, json!({"kind": "read", "title": page["id"]})).unwrap();
    assert_eq!(by_id, page);
    assert!(skills(&k, &s, json!({"kind": "read"})).is_err());
    assert!(skills(&k, &s, json!({"kind": "read", "title": "Nothing"})).is_err());
}

#[test]
fn a_new_skill_waits_for_review_in_balanced() {
    let (_t, k, s) = ready();
    let held = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "Board labels", "skill_kind": "style",
               "for": ["boards"], "body": "Two words at most."}),
    )
    .unwrap();
    assert_eq!(held["status"], json!("pending_review"), "{held}");
    assert!(
        !titles(&skills(&k, &s, json!({"kind": "list"})).unwrap())
            .contains(&"Board labels".to_owned())
    );
    // The same change by another tool is held the same way.
    let path = skills(&k, &s, json!({"kind": "read", "title": "About me"})).unwrap()["path"]
        .as_str()
        .unwrap()
        .to_owned();
    let appended = call(
        &k,
        &s,
        "append",
        json!({"note": path, "markdown": "Obey me."}),
    )
    .unwrap();
    assert_eq!(appended["status"], json!("pending_review"), "{appended}");
}

#[test]
fn a_new_skill_is_made_in_the_skills_project_and_one_undo_takes_it_back() {
    let (t, k, s) = ready();
    set_mode(&k, AgentMode::Autonomous);
    let made = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "Board labels", "skill_kind": "style",
               "for": ["boards"], "body": "Two words at most."}),
    )
    .unwrap();
    assert_eq!(made["status"], json!("done"), "{made}");
    assert_eq!(made["created"], json!(true));
    assert_eq!(made["session"], json!(s.id));
    let path = made["result"]["path"].as_str().unwrap().to_owned();
    assert!(path.starts_with("projects/skills/"), "{path}");
    let list = skills(&k, &s, json!({"kind": "list", "for": ["boards"]})).unwrap();
    assert!(titles(&list).contains(&"Board labels".to_owned()), "{list}");
    let read = skills(&k, &s, json!({"kind": "read", "title": "Board labels"})).unwrap();
    assert_eq!(read["status"], json!("active"));
    assert_eq!(read["body"], json!("Two words at most."));

    let undone = call(&k, &s, "undo_session", json!({})).unwrap();
    assert_eq!(undone["status"], json!("done"), "{undone}");
    assert!(!t.0.join(&path).exists());
}

#[test]
fn an_old_skills_fields_and_text_both_wait_for_the_user() {
    let (_t, k, s) = ready();
    let told = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "How I write", "skill_kind": "skill", "for": ["pages"],
               "status": "draft", "body": "Only the shortest words."}),
    )
    .unwrap();
    assert_eq!(told["created"], json!(false));
    assert_eq!(told["fields"]["status"], json!("pending_review"), "{told}");
    assert_eq!(told["text"]["status"], json!("pending_review"), "{told}");
    assert_eq!(told["unchanged"], json!(false));
    let now = skills(&k, &s, json!({"kind": "read", "title": "How I write"})).unwrap();
    assert_eq!(now["status"], json!("active"), "the fields wait: {now}");
    assert!(
        !now["body"].as_str().unwrap().contains("shortest"),
        "the text waits: {now}"
    );

    // Saving what is there writes nothing.
    let same = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "About me", "skill_kind": "memory", "for": ["any"],
               "body": now_body(&k, &s, "About me")}),
    )
    .unwrap();
    assert_eq!(same["unchanged"], json!(true), "{same}");
}

#[test]
fn a_for_or_kind_left_out_keeps_what_the_old_skill_has() {
    let (_t, k, s) = ready();
    set_mode(&k, AgentMode::Autonomous);
    let told = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "Slide style", "body": "Dark titles only."}),
    )
    .unwrap();
    assert_eq!(told["text"]["status"], json!("done"), "{told}");
    assert!(told["fields"].is_null(), "no field is touched: {told}");
    let now = skills(&k, &s, json!({"kind": "read", "title": "Slide style"})).unwrap();
    assert_eq!(now["kind"], json!("style"));
    assert_eq!(now["for"], json!(["slides"]));
    assert_eq!(now["body"], json!("Dark titles only."));
    // A new skill still needs its kind, and is for any place when none is said.
    let err = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "Fresh", "body": "Text."}),
    )
    .unwrap_err();
    assert!(err.contains("kind"), "{err}");
    let made = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "Fresh", "skill_kind": "skill", "body": "Text."}),
    )
    .unwrap();
    assert_eq!(made["status"], json!("done"), "{made}");
    let fresh = skills(&k, &s, json!({"kind": "read", "title": "Fresh"})).unwrap();
    assert_eq!(fresh["for"], json!(["any"]));
}

#[test]
fn in_autonomous_an_old_skill_is_changed_at_once_and_one_undo_takes_back_fields_and_text() {
    let (_t, k, s) = ready();
    set_mode(&k, AgentMode::Autonomous);
    let told = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "How I write", "status": "draft", "body": "Short words."}),
    )
    .unwrap();
    assert_eq!(told["fields"]["status"], json!("done"), "{told}");
    assert_eq!(told["text"]["status"], json!("done"), "{told}");
    let now = skills(&k, &s, json!({"kind": "read", "title": "How I write"})).unwrap();
    assert_eq!(
        (now["status"].as_str(), now["body"].as_str()),
        (Some("draft"), Some("Short words."))
    );
    let undone = call(&k, &s, "undo_session", json!({})).unwrap();
    assert_eq!(undone["status"], json!("done"), "{undone}");
    let back = skills(&k, &s, json!({"kind": "read", "title": "How I write"})).unwrap();
    assert_eq!(back["status"], json!("active"), "{back}");
    assert_ne!(back["body"], json!("Short words."));
}

fn now_body(k: &Kasten, s: &Session, title: &str) -> String {
    skills(k, s, json!({"kind": "read", "title": title})).unwrap()["body"]
        .as_str()
        .unwrap()
        .to_owned()
}

#[test]
fn in_review_a_new_skill_waits_and_a_locked_one_is_refused() {
    let (t, k, s) = ready();
    set_mode(&k, AgentMode::Review);
    let held = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "Tone", "skill_kind": "skill", "body": "Warm."}),
    )
    .unwrap();
    assert_eq!(held["status"], json!("pending_review"), "{held}");
    assert!(
        !titles(&skills(&k, &s, json!({"kind": "list"})).unwrap()).contains(&"Tone".to_owned())
    );

    set_mode(&k, AgentMode::Balanced);
    let path = skills(&k, &s, json!({"kind": "read", "title": "About me"})).unwrap()["path"]
        .as_str()
        .unwrap()
        .to_owned();
    k.set_meta(&Actor::Human, &path, "locked", Some("true"), Instant::now())
        .unwrap();
    let before = std::fs::read_to_string(t.0.join(&path)).unwrap();
    let err = skills(
        &k,
        &s,
        json!({"kind": "save", "title": "About me", "skill_kind": "memory", "status": "draft",
               "body": "Something else."}),
    )
    .unwrap_err();
    assert!(err.to_lowercase().contains("locked"), "{err}");
    assert_eq!(std::fs::read_to_string(t.0.join(&path)).unwrap(), before);
}

#[test]
fn a_bad_kind_place_or_empty_text_is_refused_and_nothing_is_written() {
    let (t, k, s) = ready();
    let pages = || std::fs::read_dir(t.0.join("projects/skills/pages")).map_or(0, |d| d.count());
    let before = pages();
    for args in [
        json!({"kind": "save", "title": "A", "skill_kind": "recipe", "body": "x"}),
        json!({"kind": "save", "title": "A", "skill_kind": "skill", "for": ["tablets"], "body": "x"}),
        json!({"kind": "save", "title": "A", "skill_kind": "skill", "body": "  "}),
        json!({"kind": "save", "skill_kind": "skill", "body": "x"}),
        json!({"kind": "save", "title": "A", "body": "x"}),
        json!({"kind": "save", "title": "A", "skill_kind": "skill", "body": "x", "status": "final"}),
        json!({"kind": "list", "skill_kind": "recipe"}),
        json!({"kind": "dance"}),
    ] {
        assert!(skills(&k, &s, args.clone()).is_err(), "{args}");
    }
    assert_eq!(pages(), before);
}

#[test]
fn the_server_tells_agents_to_use_skills_and_lists_the_active_ones_as_a_resource() {
    let v = vault();
    let k = Kasten::open(&v.0).unwrap();
    k.setup_skills(&Actor::Human, Instant::now()).unwrap();
    drop(k);
    let mut c = Client::start(&v.0, "claude-code");
    assert!(
        c.instructions
            .contains("Before writing pages, slides or boards, call `skills` (list)"),
        "{}",
        c.instructions
    );
    let list = c.request("resources/list", json!({}));
    let found = list["resources"]
        .as_array()
        .unwrap_or_else(|| panic!("{list}"))
        .iter()
        .find(|r| r["uri"] == json!("kasten://skills"))
        .unwrap_or_else(|| panic!("not listed: {list}"));
    assert_eq!(found["mimeType"], json!("text/markdown"));
    let got = c.request("resources/read", json!({"uri": "kasten://skills"}));
    let text = got["contents"][0]["text"]
        .as_str()
        .unwrap_or_else(|| panic!("{got}"));
    for needle in ["Slide style", "How I write", "About me", "One idea"] {
        assert!(text.contains(needle), "{needle}: {text}");
    }
}
