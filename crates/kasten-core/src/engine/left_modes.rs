//! The mode a person set for agents in a project stays in the settings when the
//! project goes, for when it comes back. A new project that is given the same
//! folder name is another project: a mode that lets agents do more than they
//! may in the rest of the vault is taken out as it is made, in the same change.
//! One that holds them back stays, which is never too much room.

use super::Kasten;
use super::agent_policy::rank;
use crate::config::Config;
use crate::config_keys::AgentMode;
use crate::error::Result;
use crate::policy::effective_mode;
use crate::time::Instant;

/// The ops that bring a project back, or over from another computer, rather
/// than make one.
const COMING_BACK: [&str; 5] = [
    "undo",
    "restore_note",
    "restore_vault",
    "restore_project",
    "get_latest",
];

impl Kasten {
    /// Whether the project folder `name` has its page, however it is spelled.
    fn has_project(&self, name: &str) -> bool {
        [name.to_owned(), name.to_lowercase()].iter().any(|name| {
            let page = format!("projects/{name}/_project.md");
            self.vault.root().join(page).is_file()
        })
    }

    /// The names in the settings that have a mode with more room than the
    /// vault's, and no project, before `op` runs.
    pub(super) fn modes_left_behind(&self, op: &str) -> Vec<String> {
        if COMING_BACK.contains(&op) {
            return Vec::new();
        }
        let config = self.config();
        let mut names = with_more_room(&config);
        names.retain(|name| !self.has_project(name));
        names
    }

    /// Takes out the modes of those among `names` that have a project now;
    /// whether there were any, and the settings were written.
    pub(super) fn drop_left_modes(&self, names: &[String]) -> Result<bool> {
        let made: Vec<&String> = names.iter().filter(|name| self.has_project(name)).collect();
        if made.is_empty() {
            return Ok(false);
        }
        let mut config = self.config_to_change()?;
        let Some(agents) = config.agents.as_mut() else {
            return Ok(false);
        };
        for name in made {
            if let Some(entry) = agents.projects.get_mut(name) {
                entry.mode = None;
                if entry.extra.is_empty() {
                    agents.projects.remove(name);
                }
            }
        }
        self.write_config(&config)?;
        self.config_now(config);
        Ok(true)
    }
}

/// The names of the projects whose own mode lets agents do more than the
/// vault's does now, or work alone.
fn with_more_room(config: &Config) -> Vec<String> {
    let Some(agents) = &config.agents else {
        return Vec::new();
    };
    let vault = rank(effective_mode(config, None, Instant::now()));
    agents
        .projects
        .iter()
        .filter(|(_, own)| {
            own.mode
                .is_some_and(|mode| mode == AgentMode::Autonomous || rank(mode) > vault)
        })
        .map(|(name, _)| name.clone())
        .collect()
}
