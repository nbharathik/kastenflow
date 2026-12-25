//! The app's own chat among the agents at work: what it does is told, and one
//! a person turned off runs no tool.

use kasten_core::Instant;
use kasten_core::agent::Via;
use kasten_core::config_keys::AgentAccess;
use kasten_core::history::Actor;
use serde_json::json;

use super::turns::{request, results, turn};
use super::{Fake, Seen, Step, vault};
use crate::chat::CLIENT;
use crate::chat::model::Stop;
use crate::chat::threads::Chats;

const ROADMAP: &str = "projects/photo-organiser/pages/photo-organiser-roadmap.md";

fn adds() -> Vec<Step> {
    let call = (
        "append",
        json!({"note": ROADMAP, "markdown": "From the chat."}),
    );
    vec![Step::Reply("", vec![call], Stop::Tools)]
}

#[test]
fn the_chat_is_one_of_the_agents_at_work() {
    let v = vault();
    turn(
        &Chats::default(),
        &v,
        &Fake::new(adds()),
        &Seen::new(),
        request("c", "Add it"),
    );
    let agents = v.kasten.agents_now(0, Instant::now()).unwrap().agents;
    assert_eq!(agents.len(), 1, "{agents:?}");
    let chat = &agents[0];
    assert_eq!((chat.client.as_str(), chat.via), (CLIENT, Via::App));
    assert_eq!(
        (chat.changes, chat.pages.as_slice()),
        (1, &[ROADMAP.to_owned()][..])
    );
    assert!(chat.doing.is_some());
}

#[test]
fn a_chat_that_is_turned_off_runs_no_tool() {
    let v = vault();
    v.kasten
        .set_agent_access(&Actor::Human, CLIENT, AgentAccess::Off, Instant::now())
        .unwrap();
    let before = v.kasten.read(ROADMAP).unwrap().hash;
    let model = Fake::new(adds());
    turn(
        &Chats::default(),
        &v,
        &model,
        &Seen::new(),
        request("c", "Add it"),
    );
    let sent = model.sent();
    let told = &results(sent[1].last().unwrap())[0];
    assert!(
        told.is_error && told.content.contains("turned off"),
        "{}",
        told.content
    );
    assert_eq!(v.kasten.read(ROADMAP).unwrap().hash, before);
}
