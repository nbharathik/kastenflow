//! The agent layer: sessions, the ops agents
//! may run, and proposals, the ops that wait for a person's review. The
//! guardrails that decide between running, proposing and refusing live in
//! the engine, next to the ops they guard.

mod change_set;
mod counts;
mod import;
pub mod live;
mod op;
mod proposal;
mod seen;
mod session;
mod terminal;

pub use change_set::{
    ApplyOutcome, ChangeSet, Dropped, FileKind, MAX_STAGED_BYTES, MAX_STAGED_FILES, NewFile,
    StagedAsset, StagedFile, Step,
};
pub use counts::{Counts, is_own_name, same_agent};
pub use import::{DeckImport, ImportedDeck};
pub use live::{AgentSeen, Doing, Via};
pub use op::{AgentOp, SmartNewFile};
pub use proposal::{PROPOSALS, Proposal, ProposalStatus, Target};
pub use seen::{McpSeen, load_mcp_seen, mcp_stale_warning, save_mcp_seen};
pub use session::{NAME_MAX, Session, Tally, clean_name, is_invisible, load_trust, save_trust};
pub use terminal::terminal_session;
