//! Agent sessions and review from the command line: list sessions, undo
//! one, list proposals, accept or reject them, trust a session for an hour
//! or stop trusting it, and turn on history.

use kasten_core::Instant;
use kasten_mcp::is_session_id;
use serde_json::json;

use crate::args::Args;
use crate::commands::{Outcome, json_text, open, when};
use crate::show::{say, say_err};

/// Who is deciding: `--by`, else the login name.
fn who(args: &Args) -> String {
    args.value("--by")
        .map(str::to_owned)
        .or_else(|| std::env::var("USER").ok())
        .or_else(|| std::env::var("USERNAME").ok())
        .unwrap_or_else(|| "you".to_owned())
}

fn arg<'a>(args: &'a Args, what: &str) -> Result<&'a str, String> {
    args.positional
        .get(1)
        .map(String::as_str)
        .ok_or_else(|| format!("Which {what}? Pass its id"))
}

/// `kasten start-history [--trust-git]`: git history for a vault that has
/// none, or the word on a `.git` folder that can start programs.
pub fn start_history(args: &Args) -> Outcome {
    let kasten = open(args)?;
    let already = kasten.has_history();
    if !already {
        match kasten.history_trouble().and_then(|trouble| trouble.asks) {
            Some(asks) if args.has("--trust-git") => kasten.trust_git_folder(&asks.mark, Instant::now()),
            Some(asks) => {
                return Err(format!(
                    "The vault's .git folder can start programs or read files elsewhere: {}. If you set this up yourself, run `{} start-history --trust-git`. Otherwise open the vault in KastenFlow and choose “Open without these settings” in Vault health",
                    asks.found.join(", "),
                    crate::program()
                ));
            }
            None => kasten.start_history(),
        }
        .map_err(|e| e.to_string())?;
    }
    if args.has("--json") {
        say!("{}", json_text(json!({ "history": true })));
        return Ok(0);
    }
    if already {
        say!("History is already on.");
        return Ok(0);
    }
    say!(
        "History is on: every change is now a commit in {}.",
        kasten.root().display()
    );
    Ok(0)
}

/// `kasten sessions [--limit N]`
pub fn sessions(args: &Args) -> Outcome {
    let kasten = open(args)?;
    let sessions = kasten
        .sessions_with_trust(args.number("--limit", 20)?, Instant::now())
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(json!(sessions)));
        return Ok(0);
    }
    if sessions.is_empty() {
        say!("No agent sessions yet.");
    }
    for s in sessions {
        say!(
            "{}  {:<16} {} to {}  {} commit{}{}{}",
            s.id,
            s.client,
            when(s.started),
            &when(s.last)[11..],
            s.commits,
            if s.commits == 1 { "" } else { "s" },
            if s.undone { "  (undone)" } else { "" },
            s.trusted_until
                .map(|until| format!("  (trusted until {})", when(until)))
                .unwrap_or_default()
        );
    }
    Ok(0)
}

/// `kasten undo-session SESSION`
pub fn undo_session(args: &Args) -> Outcome {
    let session = arg(args, "session")?;
    let kasten = open(args)?;
    let known = kasten.sessions(usize::MAX).map_err(|e| e.to_string())?;
    if !known.iter().any(|s| s.id == session) {
        return Err(format!(
            "No agent session {session} in this vault's history"
        ));
    }
    let undone = kasten
        .undo_session(session, Instant::now())
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(json!(undone)));
    } else if undone.reverted.is_empty() && undone.conflict.is_none() {
        return Err(format!(
            "Session {session} has nothing left to undo. `sessions` lists the ones there are"
        ));
    } else {
        say!(
            "Undid {} commit(s) of session {session}.",
            undone.reverted.len()
        );
    }
    match undone.conflict {
        Some(c) => {
            say_err!(
                "Stopped at “{}”: {} ({}). Your later edit was kept; resolve it and run undo-session again.",
                c.summary,
                c.path,
                c.detail
            );
            Ok(1)
        }
        None => Ok(0),
    }
}

/// `kasten proposals`: those waiting for review.
pub fn proposals(args: &Args) -> Outcome {
    let kasten = open(args)?;
    let waiting = kasten.proposals().map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(json!(waiting)));
        return Ok(0);
    }
    if waiting.is_empty() {
        say!("Nothing waiting for review.");
    }
    for p in waiting {
        say!(
            "{}  {} by {}\n    {}",
            p.id,
            p.summary(),
            p.client,
            p.reason
        );
        if args.has("--diff") {
            say!("{}", p.diff);
        }
    }
    Ok(0)
}

/// `kasten accept PROPOSAL [--by NAME]`
pub fn accept(args: &Args) -> Outcome {
    let id = arg(args, "proposal")?;
    let kasten = open(args)?;
    kasten
        .accept_proposal(id, &who(args), Instant::now())
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(json!({ "accepted": id })));
    } else {
        say!("Accepted {id}.");
    }
    Ok(0)
}

/// `kasten reject PROPOSAL [--by NAME]`
pub fn reject(args: &Args) -> Outcome {
    let id = arg(args, "proposal")?;
    let kasten = open(args)?;
    kasten
        .reject_proposal(id, &who(args), Instant::now())
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!("{}", json_text(json!({ "rejected": id })));
    } else {
        say!("Rejected {id}; it stays in .kasten/proposals/archive/.");
    }
    Ok(0)
}

/// `kasten trust SESSION [--minutes 60]`: lifts the soft limits for a while.
pub fn trust(args: &Args) -> Outcome {
    let session = arg(args, "session")?;
    let minutes = args.number("--minutes", 60)?.min(24 * 60) as u64;
    let kasten = open(args)?;
    // One that is only about to begin may be trusted before it has done
    // anything, but not a word that is no session's id.
    if !is_session_id(session) {
        let known = kasten.sessions(usize::MAX).map_err(|e| e.to_string())?;
        if !known.iter().any(|s| s.id == session) {
            return Err(format!(
                "No agent session {session} in this vault's history"
            ));
        }
    }
    let until = Instant::now().millis + minutes * 60_000;
    kasten
        .trust_session(session, until)
        .map_err(|e| e.to_string())?;
    if args.has("--json") {
        say!(
            "{}",
            json_text(json!({ "session": session, "minutes": minutes, "trustedUntil": until }))
        );
        return Ok(0);
    }
    say!(
        "Session {session} is trusted for {minutes} minute{}; refusals still apply.",
        if minutes == 1 { "" } else { "s" }
    );
    Ok(0)
}

/// `kasten stop-trusting SESSION`: the soft limits hold again at once.
pub fn stop_trusting(args: &Args) -> Outcome {
    let session = arg(args, "session")?;
    let kasten = open(args)?;
    if kasten.stop_trusting(session).map_err(|e| e.to_string())? {
        say!("Session {session} is no longer trusted; the soft limits hold again.");
    } else {
        say!("Session {session} was not trusted.");
    }
    Ok(0)
}
