//! Who is at work in the vault: the agents that are here now or did something
//! lately, what each is doing, how far it may go, what waits for a look and
//! what it changed. Put together from the agents' own files (agent/live.rs),
//! the same reading of history as the digest, the proposals and the settings.
//! It changes no note and makes no commit.

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::Serialize;

use super::Kasten;
use super::agent_access::{access_in, own_mode_in};
use super::boards::project_of;
use super::digest::DigestSession;
use crate::agent::live::{AgentSeen, Doing, Via, load_live};
use crate::agent::{Session, load_trust, same_agent};
use crate::config_keys::{AgentAccess, AgentMode};
use crate::error::Result;
use crate::time::Instant;

/// Two agents that wrote one page within this long are on it together.
const TOGETHER_MS: u64 = 30 * 60 * 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentState {
    Working,
    Connected,
    Idle,
}

/// One agent: a connection, a session, or a name the settings hold back.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentNow {
    pub key: String,
    /// The name the agent gives itself.
    pub client: String,
    pub via: Via,
    pub state: AgentState,
    /// What it did last, also when it has finished.
    pub doing: Option<Doing>,
    pub session: Option<String>,
    pub started: u64,
    pub last_seen: u64,
    /// The project of the page it was at last.
    pub project: Option<String>,
    /// The mode that holds for it there.
    pub mode: AgentMode,
    pub own_mode: Option<AgentMode>,
    pub access: AgentAccess,
    pub trusted_until: Option<u64>,
    /// Proposals of its session that wait for the person.
    pub waiting: usize,
    /// Changes it made in the window, and the pages they touched.
    pub changes: usize,
    pub pages: Vec<String>,
    /// Everything it did has been taken back.
    pub undone: bool,
}

/// A page more than one agent is on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Together {
    pub path: String,
    pub clients: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentsNow {
    /// The ones at work first, then by when they were last seen.
    pub agents: Vec<AgentNow>,
    pub together: Vec<Together>,
}

/// An agent before the settings are asked about it.
fn blank(key: &str, client: &str, via: Via) -> AgentNow {
    AgentNow {
        key: key.to_owned(),
        client: client.to_owned(),
        via,
        state: AgentState::Idle,
        doing: None,
        session: None,
        started: 0,
        last_seen: 0,
        project: None,
        mode: AgentMode::default(),
        own_mode: None,
        access: AgentAccess::On,
        trusted_until: None,
        waiting: 0,
        changes: 0,
        pages: Vec::new(),
        undone: false,
    }
}

fn from_live(seen: &AgentSeen, since: u64, now: u64) -> AgentNow {
    AgentNow {
        state: if seen.is_working(now) {
            AgentState::Working
        } else if seen.is_connected(now) {
            AgentState::Connected
        } else {
            AgentState::Idle
        },
        doing: seen.doing.clone(),
        session: seen.session.clone(),
        started: seen.connected,
        last_seen: seen.beat,
        pages: seen
            .pages
            .iter()
            .rev()
            .filter(|(_, at)| *at >= since)
            .map(|(path, _)| path.clone())
            .collect(),
        ..blank(&seen.key, &seen.client, seen.via)
    }
}

/// Adds what history knows of the session.
fn with_history(agent: &mut AgentNow, session: &DigestSession) {
    agent.session = Some(session.id.clone());
    agent.started = match agent.started {
        0 => session.started,
        started => started.min(session.started),
    };
    agent.last_seen = agent.last_seen.max(session.last);
    agent.changes = session.changes;
    agent.undone = session.undone;
    let known: HashSet<String> = agent.pages.iter().cloned().collect();
    let more = session.notes.iter().filter(|path| !known.contains(*path));
    agent.pages.extend(more.cloned());
}

/// The pages two or more agents that are still here wrote lately or are at.
fn together(live: &[AgentSeen], now: u64) -> Vec<Together> {
    let mut by: BTreeMap<&str, Vec<String>> = BTreeMap::new();
    for seen in live.iter().filter(|seen| seen.is_connected(now)) {
        let at = seen
            .doing
            .iter()
            .filter(|_| seen.is_working(now))
            .filter_map(|doing| doing.path.as_deref());
        let wrote = seen
            .pages
            .iter()
            .filter(|(_, at)| now.saturating_sub(*at) < TOGETHER_MS)
            .map(|(path, _)| path.as_str());
        let pages: HashSet<&str> = at.chain(wrote).collect();
        for path in pages {
            by.entry(path).or_default().push(seen.client.clone());
        }
    }
    by.into_iter()
        .filter(|(_, clients)| clients.len() > 1)
        .map(|(path, clients)| Together {
            path: path.to_owned(),
            clients,
        })
        .collect()
}

impl Kasten {
    /// The agents that are here now, did something since `since`, have changes
    /// waiting, or are held back by the settings in any way (so that it can be
    /// taken back).
    pub fn agents_now(&self, since: u64, now: Instant) -> Result<AgentsNow> {
        let root = self.vault.root();
        let live = load_live(root, now.millis);
        let (sessions, _) = self.digest_sessions(since)?;
        let mut agents: Vec<AgentNow> = live
            .iter()
            .filter(|seen| seen.is_connected(now.millis) || seen.beat >= since)
            .map(|seen| from_live(seen, since, now.millis))
            .collect();
        for session in sessions.iter().filter(|session| session.changes > 0) {
            let at = place(&mut agents, &session.id, &session.client);
            with_history(&mut agents[at], session);
        }
        for proposal in self.proposals().unwrap_or_default() {
            let at = place(&mut agents, &proposal.session, &proposal.client);
            let agent = &mut agents[at];
            agent.waiting += 1;
            if agent.last_seen == 0 {
                // Its file is gone and it did nothing in the window.
                let made = crate::policy::parse_time(&proposal.created).unwrap_or(0);
                (agent.started, agent.last_seen) = (made, made);
            }
        }
        let config = self.config();
        for (name, _) in config.agents.iter().flat_map(|agents| &agents.clients) {
            let held = access_in(&config, name) != AgentAccess::On
                || own_mode_in(&config, name) == Some(AgentMode::Review);
            if held && !agents.iter().any(|agent| same_agent(&agent.client, name)) {
                agents.push(blank(&format!("client:{name}"), name, Via::History));
            }
        }
        let trust: HashMap<String, u64> = load_trust(root);
        for agent in &mut agents {
            agent.access = access_in(&config, &agent.client);
            agent.own_mode =
                own_mode_in(&config, &agent.client).filter(|mode| *mode == AgentMode::Review);
            let last = agent.doing.as_ref().and_then(|doing| doing.path.as_ref());
            agent.project = last.or(agent.pages.first()).and_then(|p| project_of(p));
            let session = Session {
                id: agent.session.clone().unwrap_or_default(),
                client: agent.client.clone(),
                started: agent.started,
            };
            let mut held = vec![agent.project.clone()];
            held.extend(self.floor_of(&session));
            agent.mode = self.mode_for(&session, &held, now);
            agent.trusted_until = trust
                .get(&session.id)
                .copied()
                .filter(|until| *until > now.millis);
        }
        agents.sort_by(|a, b| {
            (a.state != AgentState::Working)
                .cmp(&(b.state != AgentState::Working))
                .then(b.last_seen.cmp(&a.last_seen))
                .then(a.key.cmp(&b.key))
        });
        Ok(AgentsNow {
            together: together(&live, now.millis),
            agents,
        })
    }
}

/// Where the entry of `session` is, a new one if it has none.
fn place(agents: &mut Vec<AgentNow>, session: &str, client: &str) -> usize {
    let known = agents
        .iter()
        .position(|agent| agent.session.as_deref() == Some(session));
    known.unwrap_or_else(|| {
        agents.push(AgentNow {
            session: Some(session.to_owned()),
            ..blank(session, client, Via::History)
        });
        agents.len() - 1
    })
}
