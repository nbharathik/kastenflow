//! The KastenFlow command line, a shell over kasten-core. The `kastenflow`
//! and `kasten` commands are both this one program: each names itself in
//! the help and in errors as the person typed it.

mod agent;
mod agent_check;
mod agents;
mod args;
mod backup;
mod backup_now;
mod commands;
mod import;
mod remotes;
mod search;
mod show;

use std::process::ExitCode;
use std::sync::OnceLock;

use args::Args;
use show::{say, say_err};

/// Commands that make a vault, so none has to be there already.
const WITHOUT_VAULT: [&str; 3] = ["init", "clone-backup", "dev-generate"];

/// Each command and what it does; `{cmd}` stands for the command as typed.
const COMMANDS: &[(&str, &str)] = &[
    (
        "init",
        "create a vault, or finish one: {cmd} init [DIR] [--name NAME]",
    ),
    (
        "capture",
        "keep a thought, its day, #tags, >project and [] to-do read from the words: {cmd} capture TEXT [--tags a,b] [--plain: as typed]",
    ),
    ("search", "full-text search: {cmd} search QUERY [--limit N]"),
    (
        "verify",
        "check vault integrity, and the backup remote with --remote; exits 1 on problems",
    ),
    ("history", "show commits: {cmd} history [NOTE] [--limit N]"),
    (
        "restore",
        "{cmd} restore NOTE COMMIT, or --vault-wide COMMIT",
    ),
    (
        "import",
        "move notes in: {cmd} import FOLDER [--kind K] [--project TITLE] [--dry-run]",
    ),
    (
        "undo",
        "revert one commit, such as an import: {cmd} undo COMMIT",
    ),
    ("reindex", "rebuild the search index from the files"),
    (
        "start-history",
        "keep git history for a vault that has none",
    ),
    (
        "sessions",
        "list agent sessions: {cmd} sessions [--limit N]",
    ),
    (
        "undo-session",
        "revert an agent session as new commits: {cmd} undo-session ID",
    ),
    ("proposals", "agent changes waiting for review [--diff]"),
    ("accept", "apply a proposal: {cmd} accept ID [--by NAME]"),
    ("reject", "decline a proposal: {cmd} reject ID [--by NAME]"),
    (
        "trust",
        "lift a session's soft limits: {cmd} trust ID [--minutes 60]",
    ),
    (
        "stop-trusting",
        "hold a trusted session to the limits again: {cmd} stop-trusting ID",
    ),
    (
        "tools",
        "for agents: the tools there are, or the ones for a task: {cmd} tools [WORDS]",
    ),
    (
        "tool",
        "for agents: run a tool by the agent's rules: {cmd} tool NAME [key=value ...] [--json '{...}']",
    ),
    (
        "backup-file",
        "write a backup file of the whole vault: {cmd} backup-file FOLDER",
    ),
    (
        "clone-backup",
        "restore a backup file or git remote: {cmd} clone-backup SOURCE DIR",
    ),
    (
        "get-latest",
        "take in another computer's backed-up changes [--from FILE]",
    ),
    (
        "backup-now",
        "back up now and say what happened; exits 1 if not backed up [--carry-on] [--yes: agree to send notes to this vault's backup address]",
    ),
    (
        "backup-status",
        "what is waiting, last backup, last check, files left out; exits 1 on a problem",
    ),
];

static PROGRAM: OnceLock<&'static str> = OnceLock::new();

/// The command as the person typed it: `kastenflow`, or its old name
/// `kasten`.
pub(crate) fn program() -> &'static str {
    PROGRAM.get().copied().unwrap_or("kastenflow")
}

fn usage(program: &str) -> String {
    let mut text = format!(
        "{program} {}\n\nUsage: {program} <command> [options]\n\nCommands:\n",
        kasten_core::VERSION
    );
    for (name, about) in COMMANDS {
        let about = about.replace("{cmd}", program);
        text.push_str(&format!("  {name:<13} {about}\n"));
    }
    text.push_str("\nOptions:\n  --vault DIR    the vault (else KASTEN_VAULT, else the current folder)\n  --json         print JSON\n  --agent NAME   an agent is calling (or KASTEN_AGENT): its rules hold\n  -h, --help     print this help\n  -V, --version  print the version\n\nExit codes: 0 done, 1 not done or a problem found, 2 an unknown command or option, or no vault.\nWith --json a failure prints {\"error\": \"why\"}.\n");
    text
}

/// Runs the command line as `program` (`kastenflow` or `kasten`) with this
/// process's arguments.
pub fn run(program: &'static str) -> ExitCode {
    run_with(program, std::env::args().skip(1).collect())
}

/// The same with `raw` as the arguments: the app runs this when it is started as the command.
pub fn run_with(program: &'static str, raw: Vec<String>) -> ExitCode {
    let program = *PROGRAM.get_or_init(|| program);
    // The day a note is made on is the person's, not UTC's.
    kasten_core::use_zone(|at| {
        jiff::Timestamp::from_second(at)
            .map_or(0, |at| jiff::tz::TimeZone::system().to_offset(at).seconds())
    });
    if matches!(raw.first().map(String::as_str), Some("-V" | "--version")) {
        say!("{program} {}", kasten_core::VERSION);
        return ExitCode::SUCCESS;
    }
    // For `tool`, --json holds what the tool is given.
    let json = raw.iter().any(|arg| arg == "--json") && raw.first().is_some_and(|c| c != "tool");
    let args = match Args::parse(raw) {
        Ok(args) => args,
        Err(why) => return failed(&why, json, 2),
    };
    let command = args.positional.first().map(String::as_str);
    if command.is_none() || matches!(command, Some("help")) || args.has("--help") || args.has("-h")
    {
        print!("{}", usage(program));
        return ExitCode::SUCCESS;
    }
    let command = command.unwrap_or_default();
    // Not the agent's check, which holds nothing up when it is asked in an odd way.
    if COMMANDS.iter().any(|(name, _)| *name == command) || command == "dev-generate" {
        let usable = args.check(command).and_then(|()| {
            if WITHOUT_VAULT.contains(&command) {
                return Ok(());
            }
            match args.vault()? {
                vault if vault.is_dir() => Ok(()),
                vault => Err(format!("No vault folder at {}", vault.display())),
            }
        });
        if let Err(why) = usable {
            return failed(&why, json, 2);
        }
    }
    let agent = match agent::calling(&args) {
        Ok(agent) => agent,
        Err(why) => return finished(Err(why), json),
    };
    if let Some(outcome) = agent
        .as_deref()
        .and_then(|name| agent::instead(name, command, &args))
    {
        return finished(outcome, json);
    }
    let outcome = match command {
        // Not in the help: an agent's own tool asks it.
        agent_check::NAME => agent_check::check(&args),
        "init" => commands::init(&args),
        "capture" => commands::capture(&args),
        "search" => search::search(&args),
        "verify" => commands::verify(&args),
        "history" => commands::history(&args),
        "restore" => commands::restore(&args),
        "import" => import::import(&args),
        "undo" => import::undo(&args),
        "reindex" => commands::reindex(&args),
        "start-history" => agents::start_history(&args),
        "sessions" => agents::sessions(&args),
        "undo-session" => agents::undo_session(&args),
        "proposals" => agents::proposals(&args),
        "accept" => agents::accept(&args),
        "reject" => agents::reject(&args),
        "trust" => agents::trust(&args),
        "stop-trusting" => agents::stop_trusting(&args),
        "tools" => agent::tools(&args, agent.as_deref()),
        "tool" => agent::tool(&args, agent),
        "backup-file" => backup::backup_file(&args),
        "clone-backup" => backup::clone(&args),
        "get-latest" => backup::get_latest(&args),
        "backup-now" => backup_now::backup_now(&args),
        "backup-status" => backup_now::backup_status(&args),
        "dev-generate" => commands::generate(&args),
        other => {
            say_err!("{program}: unknown command '{other}'\n\n{}", usage(program));
            return ExitCode::from(2);
        }
    };
    finished(outcome, json)
}

/// How the program ends: with the command's own code, or 1 and the reason.
fn finished(outcome: commands::Outcome, json: bool) -> ExitCode {
    match outcome {
        Ok(code) => ExitCode::from(code as u8),
        Err(why) => failed(&why, json, 1),
    }
}

/// Says why nothing was done, and as JSON too where that is what is read.
fn failed(why: &str, json: bool, code: u8) -> ExitCode {
    say_err!("{}: {why}", program());
    if json {
        say!(
            "{}",
            commands::json_text(serde_json::json!({ "error": why }))
        );
    }
    ExitCode::from(code)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_guide_lists_every_command() {
        let part = include_str!("../../../docs/command-line.md");
        let told: Vec<&str> = part
            .lines()
            .filter_map(|line| line.strip_prefix("| `")?.split(['`', ' ']).next())
            .collect();
        let known: Vec<&str> = COMMANDS.iter().map(|(name, _)| *name).collect();
        assert_eq!(told, known);
    }

    #[test]
    fn help_names_the_command_as_typed() {
        for program in ["kastenflow", "kasten"] {
            let text = usage(program);
            assert!(
                text.starts_with(&format!("{program} {}\n", kasten_core::VERSION)),
                "{text}"
            );
            assert!(
                text.contains(&format!("Usage: {program} <command> [options]")),
                "{text}"
            );
            assert!(
                text.contains(&format!("{program} init [DIR] [--name NAME]")),
                "{text}"
            );
            assert!(!text.contains("{cmd}"), "{text}");
        }
        assert!(!usage("kastenflow").contains(" kasten "));
    }
}
