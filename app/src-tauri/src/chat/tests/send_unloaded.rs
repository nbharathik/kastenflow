//! A message sent to a saved chat that cannot be brought back (a newer
//! KastenFlow wrote it, or its file is torn) is refused with a sentence, and
//! its file is left as it was: never an empty new chat saved over it.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use super::history::saved;
use super::store::{open, store_of};
use super::turns::request;
use super::{Fake, Scratch, Seen, Vault, vault};
use crate::chat::cli::prefs::AgentPrefs;
use crate::chat::cli::resolve::Found;
use crate::chat::cli::{Agent, Hub, drive::Limits};
use crate::chat::event::Events;
use crate::chat::store::{VERSION, vault_hash};
use crate::chat::threads::{self, CliSetup};

fn folder(data: &Scratch, v: &Vault) -> PathBuf {
    data.0
        .join("chats")
        .join(vault_hash(&v.kasten.root().display().to_string()))
}

fn setup(data: &Scratch) -> CliSetup {
    CliSetup {
        agent: Agent::ClaudeCode,
        program: Found {
            path: PathBuf::from("claude"),
            shim: false,
        },
        prefs: AgentPrefs::default(),
        exe: PathBuf::from("kasten"),
        cache: data.0.join("agent-cache"),
        hub: Arc::new(Hub::default()),
        limits: Limits::default(),
    }
}

/// A saved chat written by a newer KastenFlow, and its bytes.
fn future(data: &Scratch, v: &Vault) -> (PathBuf, Vec<u8>) {
    let mut record = saved("future", 30);
    record.version = VERSION + 1;
    store_of(data, v).save(&record).unwrap();
    let file = folder(data, v).join("future.json");
    let bytes = fs::read(&file).unwrap();
    (file, bytes)
}

#[test]
fn a_message_to_a_chat_a_newer_version_saved_is_refused_and_its_file_is_untouched() {
    let v = vault();
    let data = Scratch::new();
    let (file, before) = future(&data, &v);
    let chats = open(&data, &v);
    let seen = Seen::new();
    let events: Arc<dyn Events> = seen;
    let sent = threads::send(
        &chats,
        Arc::clone(&v.kasten),
        events,
        Fake::new(vec![]),
        request("future", "Are you still there?"),
    );
    let said = sent.err().expect("the send is refused");
    assert_eq!(said, "This chat was saved by a newer KastenFlow");
    assert_eq!(fs::read(&file).unwrap(), before, "the file is as it was");
    assert!(chats.messages("future").is_none(), "no empty chat was made");
}

#[test]
fn a_message_to_a_chat_a_newer_version_saved_is_refused_for_an_agent_too() {
    let v = vault();
    let data = Scratch::new();
    let (file, before) = future(&data, &v);
    let chats = open(&data, &v);
    let seen = Seen::new();
    let events: Arc<dyn Events> = seen;
    let sent = threads::send_cli(
        &chats,
        Arc::clone(&v.kasten),
        events,
        request("future", "Are you still there?"),
        setup(&data),
    );
    let said = sent.err().expect("the send is refused");
    assert_eq!(said, "This chat was saved by a newer KastenFlow");
    assert_eq!(fs::read(&file).unwrap(), before, "the file is as it was");
    assert!(chats.messages("future").is_none(), "no empty chat was made");
}

#[test]
fn a_message_to_a_torn_chat_is_refused_and_the_set_aside_copy_is_kept() {
    let v = vault();
    let data = Scratch::new();
    store_of(&data, &v).save(&saved("torn", 20)).unwrap();
    let file = folder(&data, &v).join("torn.json");
    fs::write(&file, b"{ not json").unwrap();
    let chats = open(&data, &v);
    let seen = Seen::new();
    let events: Arc<dyn Events> = seen;
    let sent = threads::send(
        &chats,
        Arc::clone(&v.kasten),
        events,
        Fake::new(vec![]),
        request("torn", "Hello?"),
    );
    let said = sent.err().expect("the send is refused");
    assert_eq!(said, "This chat's file could not be read");
    assert_eq!(
        fs::read(folder(&data, &v).join("torn.json.bad")).unwrap(),
        b"{ not json"
    );
    assert!(chats.messages("torn").is_none(), "no empty chat was made");
}

#[test]
fn a_message_to_a_new_chat_still_starts_it() {
    let v = vault();
    let data = Scratch::new();
    let chats = open(&data, &v);
    let seen = Seen::new();
    let events: Arc<dyn Events> = seen;
    let sent = threads::send(
        &chats,
        Arc::clone(&v.kasten),
        events,
        Fake::new(vec![]),
        request("brand-new", "Hello"),
    );
    assert!(sent.is_ok(), "a chat with no file is simply new");
    assert!(chats.messages("brand-new").is_some());
}
