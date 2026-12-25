//! What is known of each model a server of the person's own runs: whether it
//! uses tools, sees pictures, and how much it reads. Most of it is what the
//! server said when asked (ask.rs); that a request with tools was refused is
//! learned from the request itself. Both are remembered in the app's config
//! folder, so the next start does not send what is known to fail.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::own_files;

/// The file in the app's config folder.
pub const FILE: &str = "chat-models.json";

/// The programs whose own ways of telling about a model are known.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Server {
    Ollama,
    LmStudio,
    Vllm,
}

/// What is known of one model; `None` is "not known", never "no".
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ModelFacts {
    pub tools: Option<bool>,
    pub vision: Option<bool>,
    /// The tokens the model reads at once as it runs now, or as it will be
    /// asked to run.
    pub window: Option<u32>,
    /// The most tokens the model can read at once.
    pub most: Option<u32>,
    pub server: Option<Server>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Known {
    /// What the server said.
    said: ModelFacts,
    /// A request was refused because the model cannot use tools.
    refused_tools: bool,
}

/// By the server's origin, then the model's name.
type Kept = BTreeMap<String, BTreeMap<String, Known>>;

#[derive(Default)]
struct Held {
    file: Option<PathBuf>,
    kept: Kept,
    /// Until when the server need not be asked again of a model (this run only).
    fresh: BTreeMap<(String, String), Instant>,
}

/// Everything known of the models, in memory and in the app's own file.
#[derive(Default)]
pub struct Facts {
    held: Mutex<Held>,
}

impl Facts {
    fn lock(&self) -> MutexGuard<'_, Held> {
        self.held.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Reads what is kept in the app's config folder `dir`, and keeps the
    /// rest there from now on.
    pub fn open(&self, dir: &Path) {
        let file = dir.join(FILE);
        let mut held = self.lock();
        if held.file.as_ref() == Some(&file) {
            return;
        }
        held.kept = own_files::load(&file);
        held.file = Some(file);
    }

    /// What is known of `model` at `origin`.
    pub fn of(&self, origin: &str, model: &str) -> ModelFacts {
        let held = self.lock();
        let Some(known) = held.kept.get(origin).and_then(|m| m.get(model)) else {
            return ModelFacts::default();
        };
        ModelFacts {
            tools: if known.refused_tools {
                Some(false)
            } else {
                known.said.tools
            },
            ..known.said
        }
    }

    /// A request was refused because the model cannot use tools.
    pub fn learn_no_tools(&self, origin: &str, model: &str) {
        self.change(origin, model, |known| known.refused_tools = true);
    }

    /// Tools are tried again with this model.
    pub fn forget_no_tools(&self, origin: &str, model: &str) {
        self.change(origin, model, |known| known.refused_tools = false);
    }

    /// The server said this of the model. One that newly says the model uses
    /// tools is believed over an earlier refusal: the model was changed.
    pub fn note(&self, origin: &str, model: &str, facts: ModelFacts) {
        self.change(origin, model, |known| {
            if facts.tools == Some(true) && known.said.tools != Some(true) {
                known.refused_tools = false;
            }
            known.said = facts;
        });
    }

    /// Whether the server was asked of `model` a short while ago.
    pub(super) fn fresh(&self, origin: &str, model: &str) -> bool {
        let key = (origin.to_owned(), model.to_owned());
        self.lock()
            .fresh
            .get(&key)
            .is_some_and(|until| Instant::now() < *until)
    }

    /// The server was asked now; `last` is how long that holds.
    pub(super) fn asked(&self, origin: &str, model: &str, last: Duration) {
        let key = (origin.to_owned(), model.to_owned());
        self.lock().fresh.insert(key, Instant::now() + last);
    }

    /// The server is asked again of `model` at the next use: for a test,
    /// which has to see the server as it is now.
    pub fn ask_again(&self, origin: &str, model: &str) {
        let key = (origin.to_owned(), model.to_owned());
        self.lock().fresh.remove(&key);
    }

    fn change(&self, origin: &str, model: &str, change: impl FnOnce(&mut Known)) {
        let mut held = self.lock();
        let before = held.kept.get(origin).and_then(|m| m.get(model)).cloned();
        let mut known = before.clone().unwrap_or_default();
        change(&mut known);
        if known == before.unwrap_or_default() {
            return;
        }
        held.kept
            .entry(origin.to_owned())
            .or_default()
            .insert(model.to_owned(), known);
        if let Some(file) = held.file.clone() {
            // Not kept, it is only learned again after the next start.
            let _ = own_files::replace(&file, &held.kept);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const AT: &str = "http://localhost:11434";

    #[test]
    fn a_refusal_is_remembered_until_the_server_says_otherwise_or_it_is_tried_again() {
        let dir = std::env::temp_dir().join(format!("kasten-facts-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let facts = Facts::default();
        facts.open(&dir);
        assert_eq!(facts.of(AT, "gemma"), ModelFacts::default());
        facts.learn_no_tools(AT, "gemma");

        let again = Facts::default();
        again.open(&dir);
        assert_eq!(again.of(AT, "gemma").tools, Some(false));
        assert_eq!(again.of(AT, "other").tools, None);
        let says = |tools| ModelFacts {
            tools,
            window: Some(8_192),
            ..ModelFacts::default()
        };
        again.note(AT, "gemma", says(None));
        assert_eq!(again.of(AT, "gemma").tools, Some(false));
        assert_eq!(again.of(AT, "gemma").window, Some(8_192));
        again.note(AT, "gemma", says(Some(true)));
        assert_eq!(again.of(AT, "gemma").tools, Some(true));

        // Refused although the server says it can: the refusal stands, also
        // when the server says the same again, until it is tried again.
        again.learn_no_tools(AT, "gemma");
        again.note(AT, "gemma", says(Some(true)));
        assert_eq!(again.of(AT, "gemma").tools, Some(false));
        again.forget_no_tools(AT, "gemma");
        assert_eq!(again.of(AT, "gemma").tools, Some(true));

        std::fs::write(dir.join(FILE), "[1, 2").unwrap();
        let damaged = Facts::default();
        damaged.open(&dir);
        assert_eq!(damaged.of(AT, "gemma"), ModelFacts::default());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
