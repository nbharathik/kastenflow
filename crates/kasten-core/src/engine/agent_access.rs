//! Whether an agent may work here at all, and the mode a person holds it to,
//! by the name it gives itself (`agents: clients:` in `.kasten/config.yaml`).
//! The name is the agent's own word: this stops an agent that says who it is,
//! not one that lies. Only a person changes any of it.

use super::agent_policy::rank;
use super::{Change, Kasten};
use crate::agent::{Session, clean_name, same_agent};
use crate::config::Config;
use crate::config_keys::{AgentAccess, AgentMode, ClientAgents};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::time::Instant;

/// What the settings say of `client`, under every spelling of its name.
fn entries<'a>(config: &'a Config, client: &'a str) -> impl Iterator<Item = &'a ClientAgents> {
    config
        .agents
        .iter()
        .flat_map(|agents| &agents.clients)
        .filter(move |(name, _)| same_agent(name, client))
        .map(|(_, entry)| entry)
}

/// The strictest access the settings give `client`.
pub(super) fn access_in(config: &Config, client: &str) -> AgentAccess {
    entries(config, client)
        .filter_map(|entry| entry.access)
        .max()
        .unwrap_or_default()
}

/// The strictest mode a person holds `client` to, if any.
pub(super) fn own_mode_in(config: &Config, client: &str) -> Option<AgentMode> {
    entries(config, client)
        .filter_map(|entry| entry.mode)
        .min_by_key(|mode| rank(*mode))
}

impl Kasten {
    /// Whether the agent called `client` may work here.
    pub fn agent_access(&self, client: &str) -> AgentAccess {
        access_in(&self.config(), client)
    }

    /// Refuses a read by an agent that is turned off. For whoever serves the
    /// agent: the engine's reads do not know who asks.
    pub fn agent_may_read(&self, client: &str) -> Result<()> {
        match self.agent_access(client) {
            AgentAccess::Off => Err(Error::Invalid(format!(
                "“{client}” is turned off in this vault, so it can neither read nor change anything. Only a person can turn it on again, in KastenFlow under Agents"
            ))),
            AgentAccess::On | AgentAccess::Paused => Ok(()),
        }
    }

    /// Refuses a change by an agent that is paused or turned off.
    pub fn agent_may_write(&self, client: &str) -> Result<()> {
        match self.agent_access(client) {
            AgentAccess::On => Ok(()),
            AgentAccess::Off => self.agent_may_read(client),
            AgentAccess::Paused => Err(Error::Invalid(format!(
                "“{client}” is paused in this vault, so nothing was changed. It may still read. Only a person can let it go on, in KastenFlow under Agents"
            ))),
        }
    }

    /// The mode for an op of `session` in `projects`: theirs, or its own where
    /// that is stricter.
    pub(super) fn mode_for(
        &self,
        session: &Session,
        projects: &[Option<String>],
        now: Instant,
    ) -> AgentMode {
        let theirs = self.mode_among(projects, now);
        own_mode_in(&self.config(), &session.client)
            .into_iter()
            .chain([theirs])
            .min_by_key(|mode| rank(*mode))
            .unwrap_or(theirs)
    }

    /// Lets an agent work, pauses it or turns it off.
    pub fn set_agent_access(
        &self,
        actor: &Actor,
        client: &str,
        access: AgentAccess,
        now: Instant,
    ) -> Result<()> {
        let words = match access {
            AgentAccess::On => "on",
            AgentAccess::Paused => "paused",
            AgentAccess::Off => "off",
        };
        self.set_client(actor, client, words, now, |entry| {
            entry.access = Some(access).filter(|access| *access != AgentAccess::On);
        })
    }

    /// Holds an agent to `review` wherever it works, or (none) to the mode of
    /// what it touches again. No other mode can be its own: it could only seem
    /// to give an agent more room than the project does.
    pub fn set_agent_own_mode(
        &self,
        actor: &Actor,
        client: &str,
        mode: Option<AgentMode>,
        now: Instant,
    ) -> Result<()> {
        if mode.is_some_and(|mode| mode != AgentMode::Review) {
            return Err(Error::Invalid(
                "An agent can only be held to “Review everything” by itself; set the other modes for the vault or a project"
                    .to_owned(),
            ));
        }
        let words = if mode.is_some() {
            "asks before every change"
        } else {
            "follows the vault's mode"
        };
        self.set_client(actor, client, words, now, |entry| entry.mode = mode)
    }

    /// Changes what the settings say of one agent, as one commit. Keys this
    /// version does not know stay in the file, and an agent nothing is said of
    /// any more leaves it.
    fn set_client(
        &self,
        actor: &Actor,
        client: &str,
        words: &str,
        now: Instant,
        change: impl Fn(&mut ClientAgents),
    ) -> Result<()> {
        if actor != &Actor::Human {
            return Err(Error::Invalid(
                "Only a person can change what an agent may do".to_owned(),
            ));
        }
        let client = clean_name(client);
        // Read under the write lock, as for the modes: the file is the truth.
        let config = self.apply(actor, "set_agent_access", false, now.millis, |_| {
            let mut config = self.config_to_change()?;
            let mut agents = config.agents.take().unwrap_or_default();
            if !agents.clients.keys().any(|name| same_agent(name, &client)) {
                agents
                    .clients
                    .insert(client.clone(), ClientAgents::default());
            }
            for (name, entry) in &mut agents.clients {
                if same_agent(name, &client) {
                    change(entry);
                }
            }
            agents
                .clients
                .retain(|_, entry| *entry != ClientAgents::default());
            config.agents = Some(agents);
            Ok(Change {
                message: format!("settings: agent {client} {words}"),
                paths: self.write_config(&config)?,
                value: config,
            })
        })?;
        self.config_now(config);
        Ok(())
    }
}
