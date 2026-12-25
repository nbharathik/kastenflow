//! What the vault is told of the agent a server serves: that it is here, what
//! it does, which pages it read, and that it left. The app shows it, and a
//! change to a page someone else changed since is refused by what was read.
//! None of it can fail an agent's call: a file that cannot be written only
//! leaves the app knowing less.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use kasten_core::agent::{Session, Via, live};
use kasten_core::{Instant, Kasten};
use serde_json::Value;

use crate::tool_words::doing;

/// How often a connected client that asks for nothing is said to be here still.
pub(crate) const BEAT: Duration = Duration::from_secs(120);

/// The name the app gives itself when it tries whether the server answers. It is no agent, so its handshake is not noted.
pub const TEST_CLIENT: &str = "kastenflow-test";

/// The tools that answer with one page as it is.
const PAGE_READS: [&str; 3] = ["read_note", "read_page_blocks", "get_journal"];

/// `session` is here: its file is made if there is none.
pub fn here(kasten: &Kasten, session: &Session, via: Via) {
    let _ = live::seen(
        kasten.root(),
        &session.id,
        &session.client,
        via,
        None,
        Instant::now(),
    );
}

/// The app's own chat works on an answer as `session`, between its calls.
pub fn answers(kasten: &Kasten, session: &Session) {
    here(kasten, session, Via::App);
    let _ = live::doing(
        kasten.root(),
        &session.id,
        "Working on an answer in the chat",
        None,
        Instant::now(),
    );
}

/// The call that is meant: `use_tool` stands in for the tool it names.
pub fn meant(name: &str, args: Value) -> (String, Value) {
    if name == "use_tool"
        && let Ok((name, args)) = crate::tools::unwrapped(args.clone())
    {
        return (name, Value::Object(args));
    }
    (name.to_owned(), args)
}

/// `session` begins the call `name`, in words for the person.
pub fn begins(kasten: &Kasten, session: &Session, name: &str, args: &Value) {
    let does = doing(kasten, name, args);
    let _ = live::doing(
        kasten.root(),
        &session.id,
        &does.words,
        does.path.as_deref(),
        Instant::now(),
    );
}

/// What the call `name` gave `session` to read: a page's hash is kept, so that
/// a change to a page that is another by then is refused.
pub fn has_read(kasten: &Kasten, session: &Session, name: &str, answer: &Value) {
    // A page as a chat's waiting changes leave it is not the page in the vault.
    if !PAGE_READS.contains(&name) || answer["staged"] == true {
        return;
    }
    let Some(path) = answer["path"].as_str() else {
        return;
    };
    kasten.agent_read(session, path, answer["hash"].as_str(), Instant::now());
}

/// One client's connection, for as long as it lasts: when the last holder lets
/// go of it, the client is gone.
pub(crate) struct Connected {
    kasten: Arc<Kasten>,
    key: Mutex<Option<String>>,
}

impl Connected {
    pub(crate) fn new(kasten: Arc<Kasten>) -> Connected {
        Connected {
            kasten,
            key: Mutex::new(None),
        }
    }

    fn key(&self) -> MutexGuard<'_, Option<String>> {
        self.key.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The client finished its handshake, and works as `session`.
    pub(crate) fn arrives(&self, session: &Session) {
        here(&self.kasten, session, Via::Mcp);
        *self.key() = Some(session.id.clone());
    }

    /// Before each call: the session may be a new one, when the last was over.
    /// A request that came without a connection is noted for itself.
    pub(crate) fn works_as(&self, session: &Session) {
        let mut key = self.key();
        if key.as_deref() == Some(session.id.as_str()) {
            return;
        }
        here(&self.kasten, session, Via::Mcp);
        if let Some(old) = key.as_mut() {
            let _ = live::gone(self.kasten.root(), old);
            session.id.clone_into(old);
        }
    }

    pub(crate) fn beat(&self) {
        if let Some(key) = self.key().as_deref() {
            let _ = live::beat(self.kasten.root(), key, Instant::now());
        }
    }

    pub(crate) fn leaves(&self) {
        if let Some(key) = self.key().take() {
            let _ = live::gone(self.kasten.root(), &key);
        }
    }
}

impl Drop for Connected {
    fn drop(&mut self) {
        self.leaves();
    }
}
