//! Which conversation of the CLI a thread goes on with. The CLI numbers its own
//! conversations; the thread keeps that number here (in the app's data folder,
//! next to the saved chats), so a thread that is left and opened again, or a
//! restarted app, resumes the same conversation. A thread whose agent changed
//! starts a new conversation with the new agent.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use serde::{Deserialize, Serialize};

use super::Agent;
use crate::own_files;

const FILE: &str = "agent-sessions.json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Entry {
    agent: Agent,
    session: String,
    /// What the thread has to do with that was hidden from AI when the agent
    /// last ran: it was not told of it, so it need not forget it.
    #[serde(default, skip_serializing_if = "BTreeSet::is_empty")]
    hidden: BTreeSet<String>,
}

#[derive(Default)]
pub struct Sessions {
    file: Mutex<Option<PathBuf>>,
    map: Mutex<BTreeMap<String, Entry>>,
}

impl Sessions {
    fn map(&self) -> MutexGuard<'_, BTreeMap<String, Entry>> {
        self.map.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Reads the numbers kept in `dir`, and keeps them there from now on. A
    /// file that cannot be read now is left as it is: this run's numbers then
    /// stay in memory.
    pub fn open(&self, dir: &Path) {
        let file = dir.join(FILE);
        let (read, file) = match own_files::to_change(&file) {
            Ok(read) => (read, Some(file)),
            Err(_) => (BTreeMap::new(), None),
        };
        *self.map() = read;
        *self.file.lock().unwrap_or_else(|e| e.into_inner()) = file;
    }

    /// The CLI's number for the thread, when it was made by `agent`.
    pub fn get(&self, chat: &str, agent: Agent) -> Option<String> {
        self.map()
            .get(chat)
            .filter(|e| e.agent == agent)
            .map(|e| e.session.clone())
    }

    /// Forgets the number for the thread: the CLI no longer has that conversation.
    pub fn forget(&self, chat: &str) {
        let json = {
            let mut map = self.map();
            if map.remove(chat).is_none() {
                return;
            }
            serde_json::to_vec_pretty(&*map)
        };
        self.write(json);
    }

    /// Forgets the number when the agent may remember something of `hidden`:
    /// what the thread has to do with that is hidden from AI now, and was not
    /// when the agent last ran. Whether it did.
    pub fn left_behind(&self, chat: &str, agent: Agent, hidden: &BTreeSet<String>) -> bool {
        let remembers = self
            .map()
            .get(chat)
            .is_some_and(|e| e.agent == agent && !hidden.is_subset(&e.hidden));
        if remembers {
            self.forget(chat);
        }
        remembers
    }

    /// Keeps what was hidden while the agent ran.
    pub fn remember_hidden(&self, chat: &str, hidden: BTreeSet<String>) {
        let json = {
            let mut map = self.map();
            match map.get_mut(chat) {
                Some(entry) if entry.hidden != hidden => entry.hidden = hidden,
                _ => return,
            }
            serde_json::to_vec_pretty(&*map)
        };
        self.write(json);
    }

    /// Keeps the number for the thread.
    pub fn set(&self, chat: &str, agent: Agent, session: &str) {
        let entry = Entry {
            agent,
            session: session.to_owned(),
            hidden: BTreeSet::new(),
        };
        let json = {
            let mut map = self.map();
            if map
                .get(chat)
                .is_some_and(|e| e.agent == agent && e.session == session)
            {
                return;
            }
            map.insert(chat.to_owned(), entry);
            serde_json::to_vec_pretty(&*map)
        };
        self.write(json);
    }

    fn write(&self, json: serde_json::Result<Vec<u8>>) {
        let file = self.file.lock().unwrap_or_else(|e| e.into_inner()).clone();
        if let (Some(file), Ok(json)) = (file, json) {
            if let Some(dir) = file.parent() {
                let _ = std::fs::create_dir_all(dir);
            }
            let temp = file.with_extension("json.tmp");
            if std::fs::write(&temp, json).is_ok() {
                let _ = kasten_core::in_use::rename(&temp, &file);
            }
        }
    }
}
