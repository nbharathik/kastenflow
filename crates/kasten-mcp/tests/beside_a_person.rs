//! An agent connected over stdio and a person in the app, on the same pages:
//! both texts stay, the agent's lines are the ones marked, and what the person
//! accepted can be taken back.

mod common;

use common::{Client, TempDir, vault};
use kasten_core::frontmatter;
use kasten_core::history::Actor;
use kasten_core::{Instant, Kasten};
use serde_json::json;

const PLAN: &str = "library/plan.md";
const LIST: &str = "library/list.md";

fn page(id: u8, title: &str, body: &str) -> String {
    format!("---\nid: 01K5Y2WE1C0ME0000000000{id:02}\ntitle: {title}\n---\n{body}")
}

fn open() -> (TempDir, Kasten) {
    let v = vault();
    std::fs::write(
        v.0.join(PLAN),
        page(1, "Plan", "First.\n\nSecond.\n\nThird.\n"),
    )
    .unwrap();
    std::fs::write(v.0.join(LIST), page(2, "List", "Bread.\n\nMilk.\n")).unwrap();
    let k = Kasten::open(&v.0).unwrap();
    (v, k)
}

fn body(k: &Kasten, path: &str) -> String {
    let text = k.read(path).unwrap().text;
    frontmatter::split(&text).body.to_owned()
}

fn marked(k: &Kasten, path: &str) -> Vec<String> {
    let body = body(k, path);
    let lines: Vec<&str> = body.lines().collect();
    let marks = k.agent_marks(path).unwrap();
    marks
        .iter()
        .flat_map(|m| lines[m.start..m.end].iter().map(|l| (*l).to_owned()))
        .filter(|l| !l.is_empty())
        .collect()
}

#[test]
fn a_paragraph_an_agent_writes_while_a_person_types_in_another() {
    let (v, k) = open();
    let mut agent = Client::start(&v.0, "claude-code");
    let seen = agent
        .call("read_page_blocks", json!({"note": PLAN}))
        .unwrap();
    // The page as the editor has it open, before the agent writes.
    let opened = k.read(PLAN).unwrap();
    let third = &seen["blocks"][2];
    let third = json!({"block": third["id"], "hash": third["hash"]});
    let told = agent
        .call(
            "edit_page",
            json!({"note": PLAN, "steps": [
                {"op": "replace", "block": third, "markdown": "Third, by the agent.\n\nA fourth."}
            ]}),
        )
        .unwrap();
    assert_eq!(told["status"], "done", "{told}");

    k.save_body(
        &Actor::Human,
        PLAN,
        "First, and typed.\n\nSecond.\n\nThird.\n",
        &opened.hash,
        Instant::now(),
    )
    .unwrap();
    assert_eq!(
        body(&k, PLAN),
        "First, and typed.\n\nSecond.\n\nThird, by the agent.\n\nA fourth.\n"
    );
    assert_eq!(marked(&k, PLAN), ["Third, by the agent.", "A fourth."]);
}

#[test]
fn of_two_pages_changed_one_is_accepted_one_refused_and_the_first_taken_back() {
    let (v, k) = open();
    let before = [PLAN, LIST].map(|p| std::fs::read(v.0.join(p)).unwrap());
    let now = |path: &str| std::fs::read(v.0.join(path)).unwrap();
    let mut agent = Client::start(&v.0, "codex");
    let mut session = String::new();
    for (note, new_body) in [(PLAN, "Only this.\n"), (LIST, "Nothing.\n")] {
        let told = agent
            .call("propose_edit", json!({"note": note, "new_body": new_body}))
            .unwrap();
        assert_eq!(told["status"], "pending_review", "{told}");
        session = told["session"].as_str().unwrap().to_owned();
    }
    assert_eq!([now(PLAN), now(LIST)], before);

    let waiting = k.proposals().unwrap();
    assert_eq!(waiting.len(), 2);
    let of = |path: &str| {
        let text = serde_json::to_value(&waiting).unwrap();
        let all = text.as_array().unwrap();
        let one = all.iter().find(|p| p.to_string().contains(path)).unwrap();
        one["id"].as_str().unwrap().to_owned()
    };
    k.accept_proposal(&of(PLAN), "Ada", Instant::now()).unwrap();
    assert_eq!(body(&k, PLAN), "Only this.\n");
    assert_eq!(now(LIST), before[1]);

    k.reject_proposal(&of(LIST), "Ada", Instant::now()).unwrap();
    assert!(k.proposals().unwrap().is_empty());
    assert_eq!(now(LIST), before[1]);

    let undone = k.undo_session(&session, Instant::now()).unwrap();
    assert_eq!(undone.conflict, None);
    assert_eq!([now(PLAN), now(LIST)], before);
    // Neither asks again.
    assert!(k.proposals().unwrap().is_empty());
}
