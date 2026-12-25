//! What an agent did lately and against whom it counts. A limit is met when
//! any of three counts is full:
//!
//! - the session's own, kept in memory while the session lasts;
//! - the agent's by its name (`agent::Counts`, in the vault's cache), which a
//!   new connection, a restart and a second session at the same time all go on
//!   with;
//! - that of all the agents from outside together, at twice each limit. An
//!   agent names itself, so on the second count alone a new name each time
//!   would be a new allowance. Twice, so that two agents a person runs side by
//!   side each have all of theirs.
//!
//! The app's own agents (its chat, smart pages) have the first count alone: a
//! person opens their sessions. What a person allowed (a trusted session,
//! autonomous mode, a proposal they accepted) is not held against the agent's
//! other sessions, unless that allowance does not lift the limit itself.

use super::Kasten;
use super::agent::MAX_PENDING;
use crate::agent::{Counts, Proposal, Session, Tally, is_own_name, same_agent};
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::time::Instant;

/// How many agents' worth of a limit all of them together may use.
const SHARED: usize = 2;

/// Something an agent did that a limit is on.
pub(super) enum Did<'a> {
    /// Changed these files.
    Changed(&'a [String]),
    /// Sent so many notes to the trash.
    Trashed(usize),
    /// Took so many slides out of decks.
    TookOutSlides(usize),
    /// Took so many cards or arrows off a board.
    TookOffCards(usize),
    /// Added pictures of these sizes.
    AddedPictures(&'a [u64]),
}

impl Did<'_> {
    fn note(&self, tally: &mut Tally, now: u64) {
        match self {
            Did::Changed(paths) => tally.record(paths, now),
            Did::Trashed(count) => tally.sent_to_trash(*count, now),
            Did::TookOutSlides(count) => tally.took_out_slides(*count, now),
            Did::TookOffCards(count) => tally.took_off_cards(*count, now),
            Did::AddedPictures(sizes) => {
                for bytes in *sizes {
                    tally.added_picture(*bytes, now);
                }
            }
        }
    }
}

/// Whose count it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Whose {
    Session,
    Agent,
    Everyone,
}

impl Whose {
    /// Who did it, to start a sentence with.
    pub(super) fn who(self) -> &'static str {
        match self {
            Whose::Session => "This session",
            Whose::Agent => "This agent, in all its sessions,",
            Whose::Everyone => "All agents together",
        }
    }

    /// Who did it, to end a sentence with: nothing for the session, which is
    /// what is meant when nothing is said.
    pub(super) fn by(self) -> &'static str {
        match self {
            Whose::Session => "",
            Whose::Agent => " by this agent in all its sessions",
            Whose::Everyone => " by all agents together",
        }
    }

    /// The limit on this count, where a session's is `limit`.
    pub(super) fn limit(self, limit: u64) -> u64 {
        match self {
            Whose::Session | Whose::Agent => limit,
            Whose::Everyone => limit.saturating_mul(SHARED as u64),
        }
    }
}

/// What was kept of an agent when a batch began, and when that was.
pub(super) struct Kept {
    tally: Tally,
    at: u64,
}

/// A count an op would take over its limit.
pub(super) struct Over {
    pub whose: Whose,
    pub earlier: usize,
    pub going: usize,
    pub limit: usize,
}

impl Over {
    pub(super) fn total(&self) -> usize {
        self.earlier + self.going
    }
}

impl Kasten {
    /// Counts what `actor` did: nothing for a person, nor for a change one
    /// looked at and accepted.
    pub(super) fn count(&self, actor: &Actor, did: &Did<'_>, now: u64) {
        let Actor::Agent { client, session } = actor else {
            return;
        };
        did.note(
            self.state().tallies.entry(session.clone()).or_default(),
            now,
        );
        // What a batch did is counted once, as it is committed.
        if is_own_name(client) || self.in_batch() || self.lifted(session, did, now) {
            return;
        }
        // The change is made by now: a count that cannot be written does not
        // fail it, and the session's own count holds all the same.
        let _ = self.change_count(client, now, |tally| did.note(tally, now));
    }

    /// Changes what is kept of the agent called `client`.
    fn change_count(&self, client: &str, now: u64, change: impl FnOnce(&mut Tally)) -> Result<()> {
        self.lock.hold(|| {
            let mut counts = Counts::load(self.vault.root(), now);
            let mut tally = counts.of(client);
            change(&mut tally);
            counts.set(client, tally);
            counts.save(self.vault.root())
        })
    }

    /// Whether a person lifted the limit on this for the session.
    fn lifted(&self, session: &str, did: &Did<'_>, now: u64) -> bool {
        match did {
            // Nothing lifts the limits on pictures.
            Did::AddedPictures(_) => false,
            _ if self.works_alone(session) => true,
            // Trust does not lift the one on slides.
            Did::TookOutSlides(_) => false,
            _ => self.trusted(session, Instant { millis: now }),
        }
    }

    /// Whether the session's op is being made in autonomous mode.
    fn works_alone(&self, session: &str) -> bool {
        self.state()
            .autonomous
            .as_ref()
            .is_some_and(|(alone, _)| alone == session)
    }

    /// The counts that what this session does goes on.
    pub(super) fn counts_of(
        &self,
        client: &str,
        session: &str,
        now: Instant,
    ) -> Vec<(Whose, Tally)> {
        let own = self.state().tallies.get(session).cloned();
        let mut out = vec![(Whose::Session, own.unwrap_or_default())];
        if !is_own_name(client) {
            let counts = Counts::load(self.vault.root(), now.millis);
            out.push((Whose::Agent, counts.of(client)));
            out.push((Whose::Everyone, counts.all()));
        }
        out
    }

    /// The first of the session's counts that an op takes over `limit`, if
    /// any: `weigh` says how many a count holds and how many more the op is.
    pub(super) fn over(
        &self,
        session: &Session,
        limit: u32,
        now: Instant,
        weigh: impl Fn(Whose, &Tally) -> (usize, usize),
    ) -> Option<Over> {
        self.counts_of(&session.client, &session.id, now)
            .into_iter()
            .find_map(|(whose, tally)| {
                let (earlier, going) = weigh(whose, &tally);
                let limit = whose.limit(limit.into()) as usize;
                (going > 0 && earlier + going > limit).then_some(Over {
                    whose,
                    earlier,
                    going,
                    limit,
                })
            })
    }

    /// What is kept of the agent behind `actor`, for a batch to put back if it
    /// fails; none for a person and for the app's own agents.
    pub(super) fn kept_count(&self, actor: &Actor, now: Instant) -> Option<Kept> {
        match actor {
            Actor::Agent { client, .. } if !is_own_name(client) => Some(Kept {
                tally: Counts::load(self.vault.root(), now.millis).of(client),
                at: now.millis,
            }),
            _ => None,
        }
    }

    /// Puts back what `kept_count` gave.
    pub(super) fn put_back_count(&self, actor: &Actor, kept: Option<&Kept>) {
        if let (Actor::Agent { client, .. }, Some(kept)) = (actor, kept) {
            let _ = self.change_count(client, kept.at, |tally| *tally = kept.tally.clone());
        }
    }

    /// Refuses one more proposal when enough of them wait for review already:
    /// one agent cannot fill the queue, whatever its sessions, and neither can
    /// one that takes a new name each time. The app's own agents are counted
    /// by session.
    pub(super) fn room_to_propose(&self, session: &Session) -> Result<()> {
        let waiting = Proposal::pending(self.vault.root())?;
        let count = |of: &dyn Fn(&Proposal) -> bool| waiting.iter().filter(|p| of(p)).count();
        let counts = if is_own_name(&session.client) {
            vec![(
                "This session has",
                count(&|p| p.session == session.id),
                MAX_PENDING,
            )]
        } else {
            vec![
                (
                    "This agent has",
                    count(&|p| same_agent(&p.client, &session.client)),
                    MAX_PENDING,
                ),
                (
                    "All agents together have",
                    count(&|p| !is_own_name(&p.client)),
                    MAX_PENDING * SHARED,
                ),
            ]
        };
        match counts
            .into_iter()
            .find(|(_, waiting, most)| waiting >= most)
        {
            Some((who, waiting, _)) => Err(Error::Invalid(format!(
                "{who} {waiting} proposals waiting for review; wait for them to be decided"
            ))),
            None => Ok(()),
        }
    }
}
