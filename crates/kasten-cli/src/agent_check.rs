//! The check Claude Code asks before each step it takes in a vault: whether
//! the step would change the vault past KastenFlow (kasten-core, `guard::check`).

use std::io::Read;
use std::path::PathBuf;

use kasten_core::guard::{Verdict, check_call_in};

use crate::args::Args;
use crate::commands::Outcome;
use crate::show::say_err;

/// The agent works in a copy of the vault.
const COPY: &str = "KASTEN_SAFE";

/// The command's name.
pub const NAME: &str = "agent-check";

/// The vault the call is about: as for every command, else the one around the current folder.
fn vault(args: &Args) -> Option<PathBuf> {
    args.vault().ok().or_else(|| {
        let here = std::env::current_dir().ok()?;
        here.ancestors()
            .find(|folder| folder.join(".kasten").is_dir())
            .map(PathBuf::from)
    })
}

/// `kasten agent-check`: reads one tool call as JSON. Exit code 2 with the
/// reason on stderr stops the call; 0 and no word lets the agent's own rules go on.
pub fn check(args: &Args) -> Outcome {
    let mut call = Vec::new();
    // A call that cannot be read is not held up: the check is for slips, not a lock.
    let _ = std::io::stdin().read_to_end(&mut call);
    let Some(root) = vault(args) else {
        return Ok(0);
    };
    let copy = std::env::var(COPY).is_ok_and(|value| value == "1");
    match check_call_in(&root, &String::from_utf8_lossy(&call), copy) {
        Verdict::Pass => Ok(0),
        Verdict::Deny(why) => {
            say_err!("{why}");
            Ok(2)
        }
    }
}
