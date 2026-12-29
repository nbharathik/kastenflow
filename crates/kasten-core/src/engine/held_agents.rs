//! Settings that another computer sends, or that come with a restored backup,
//! and that let agents do more than they may here, wait for a person's yes on
//! this computer. Until then the agent settings from before stay in force, and
//! the file keeps what came, so nothing of it is lost and no other computer is
//! changed. What stays in force is kept outside the vault, where nothing that
//! comes with one can reach it.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde::{Deserialize, Serialize};

use super::Kasten;
use crate::atomic::write_atomic;
use crate::config::{CONFIG_PATH, Config, Guardrails};
use crate::config_keys::AgentsConfig;
use crate::error::{Error, Result};
use crate::history::{History, kept_here, vault_key};
use crate::lock::one_at_a_time;

const HELD: &str = "agent-settings-before.json";

/// The agent settings that stay in force while others wait.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct Before {
    agents: Option<AgentsConfig>,
    guardrails: Guardrails,
}

fn place() -> Option<PathBuf> {
    Some(kept_here()?.join(HELD))
}

fn all(file: &Path) -> Result<BTreeMap<String, Before>> {
    match crate::in_use::read_if_there(file)? {
        None => Ok(BTreeMap::new()),
        Some(bytes) => serde_json::from_slice(&bytes)
            .map_err(|err| Error::Invalid(format!("{} cannot be read: {err}", file.display()))),
    }
}

fn change(root: &Path, before: Option<Before>) -> Result<()> {
    let Some(file) = place() else {
        return match before {
            None => Ok(()),
            Some(_) => Err(Error::Invalid(
                "Settings from another computer let agents do more, and this computer has no place to keep the ones from before".into(),
            )),
        };
    };
    let key = vault_key(root);
    // What is there for this vault is changed by nobody but this vault.
    if all(&file)?.get(&key) == before.as_ref() {
        return Ok(());
    }
    // An entry of another vault that got lost here would let its agents do more
    // without anybody's yes.
    one_at_a_time(&file, || {
        let mut held = all(&file)?;
        match before {
            Some(before) => held.insert(key, before),
            None => held.remove(&key),
        };
        let text = serde_json::to_vec_pretty(&held).unwrap_or_default();
        Ok(write_atomic(&file, &text)?)
    })
}

/// When what is held was last written, so that a program that runs on hears of an answer given in another.
pub(super) fn stamp() -> Option<SystemTime> {
    fs::metadata(place()?).ok()?.modified().ok()
}

/// What of `file`, the settings as the vault has them, is in force here: all
/// of it, or while some of it waits, with the agent settings from before.
/// Whatever is stricter in the file holds at once.
pub(super) fn in_force(root: &Path, file: Config) -> Config {
    let held = match place().map(|place| all(&place)) {
        None => return file,
        Some(Ok(mut held)) => match held.remove(&vault_key(root)) {
            None => return file,
            Some(before) => before,
        },
        // Nobody can tell what waits: the usual settings, or stricter ones.
        Some(Err(_)) => usual(),
    };
    let mut here = file.clone();
    here.agents = held.agents;
    here.guardrails = held.guardrails;
    if here.freer_in(&file).is_empty() {
        return file;
    }
    if let Some(came) = &file.agents {
        let agents = here.agents.get_or_insert_default();
        for (path, hidden) in &came.hidden {
            if hidden.as_bool() == Some(true) {
                agents.hidden.insert(path.clone(), hidden.clone());
            }
        }
        for (name, client) in &came.clients {
            let mine = agents.clients.entry(name.clone()).or_default();
            if client.access.unwrap_or_default() > mine.access.unwrap_or_default() {
                mine.access = client.access;
            }
            if mine.mode.is_none() {
                mine.mode = client.mode;
            }
        }
    }
    here
}

fn usual() -> Before {
    let usual = Config::default();
    Before {
        agents: usual.agents,
        guardrails: usual.guardrails,
    }
}

fn same_for_agents(a: &Config, b: &Config) -> bool {
    // Without the key, or with nothing in it: both are the usual settings.
    let set = |c: &Config| c.agents.clone().unwrap_or_default();
    set(a) == set(b) && a.guardrails == b.guardrails
}

/// What to write for `config`, a change of the settings in force. While some
/// wait, a change of something else leaves them in the file; a change of the
/// agent settings themselves is a person's word, and nothing waits after it
/// (`true`).
pub(super) fn for_file(root: &Path, mut config: Config) -> (Config, bool) {
    let Ok(file) = Config::load(root) else {
        return (config, false);
    };
    let here = in_force(root, file.clone());
    if same_for_agents(&here, &file) {
        return (config, false);
    }
    if !same_for_agents(&here, &config) {
        return (config, true);
    }
    config.agents = file.agents;
    config.guardrails = file.guardrails;
    (config, false)
}

/// Nothing waits any more for the vault at `root`.
pub(super) fn answered(root: &Path) -> Result<()> {
    change(root, None)
}

fn settings(history: &History, tree: &str) -> Result<Config> {
    history
        .blob_in_tree(tree, CONFIG_PATH)?
        .map_or_else(|| Ok(Config::default()), |bytes| Config::parse(&bytes))
}

impl Kasten {
    /// Before the files of `tree` are written: keeps the agent settings of
    /// now when those that come let agents do more. Settings that do not read
    /// are never taken over, so they are nothing to wait for.
    pub(super) fn hold_agents(&self, history: &History, tree: &str) -> Result<()> {
        let now = self.config();
        match settings(history, tree) {
            Ok(coming) if !now.freer_in(&coming).is_empty() => change(
                self.root(),
                Some(Before {
                    agents: now.agents,
                    guardrails: now.guardrails,
                }),
            ),
            _ => Ok(()),
        }
    }

    /// After they are written: whether what came from `ours` to `tree` waits.
    pub(super) fn agents_held(&self, history: &History, ours: &str, tree: &str) -> bool {
        // What came is in force from now on, and not at the next look at the file.
        self.config_from_file();
        let (Ok(was), Ok(came)) = (settings(history, ours), settings(history, tree)) else {
            return false;
        };
        if same_for_agents(&in_force(self.root(), came.clone()), &came) {
            // Best effort: what is kept says nothing against these.
            let _ = answered(self.root());
            return false;
        }
        !same_for_agents(&was, &came)
    }

    /// Lets the agent settings of a vault that was just restored on this
    /// computer wait, where they let agents do more than the usual ones do.
    pub fn hold_restored_agents(&self) -> Result<()> {
        let Ok(came) = Config::load(self.root()) else {
            return Ok(());
        };
        if Config::default().freer_in(&came).is_empty() {
            return Ok(());
        }
        change(self.root(), Some(usual()))?;
        self.config_from_file();
        Ok(())
    }

    /// What agents could do more once the settings that wait are allowed, one
    /// sentence each. Empty when none wait.
    pub fn agents_waiting(&self) -> Vec<String> {
        Config::load(self.root()).map_or_else(|_| Vec::new(), |file| self.config().freer_in(&file))
    }

    /// A person allows the settings that wait, on this computer.
    pub fn allow_agents_waiting(&self) -> Result<()> {
        answered(self.root())?;
        self.config_from_file();
        Ok(())
    }
}
