//! What holds an agent that works on the vault with a shell of its own
//! (Claude Code, Codex): the files that tell it the rules and set its own
//! tool's limits (`files`), the check its tool asks before each call
//! (`check`), and the sessions the app watches, so that what it did past the
//! rules is seen and put back (engine/guard).

pub mod check;
pub mod files;
pub mod sessions;

pub use check::{Verdict, check_call, check_call_in, check_call_in_copy};
pub use files::{Foreign, ForeignSettings, GuardFile, GuardFileState, for_copy, is_guard_file};
pub use sessions::{
    COPY_OF_ENV, CopyChange, CopyPick, CopyReport, FileWhat, GuardChange, GuardKind, GuardReport,
    GuardSession, GuardUndone, SESSION_ENV, TouchedFile, adopted, only_watched,
};
