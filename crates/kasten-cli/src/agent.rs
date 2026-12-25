//! An agent at the command line. It gets the tools of the MCP server
//! (`kasten_mcp::tools`), so its changes pass the same limits, modes, locks
//! and review, stand in history under its name, and are undone together. The
//! commands of the person are not for it: it may look, but what decides or
//! brings things in is the person's to do.

use std::io::Read;
use std::path::{Component, Path, PathBuf};

use kasten_core::agent::{Session, Via, same_agent, terminal_session};
use kasten_core::guard::{COPY_OF_ENV, SESSION_ENV, adopted, only_watched};
use kasten_core::{Instant, Kasten};
use kasten_mcp::tools::{Called, ToolSpec, Writes, call_full, knows_skills, specs};
use kasten_mcp::{is_session_id, presence, session_of};
use serde_json::{Map, Value, json};

use crate::args::Args;
use crate::commands::{Outcome, open};
use crate::show::say;

/// What coding agents leave in the environment of the commands they run, and who that is.
const KNOWN: [(&str, &str); 7] = [
    ("CLAUDECODE", "claude-code"),
    ("CODEX_SANDBOX", "codex"),
    ("CODEX_SANDBOX_NETWORK_DISABLED", "codex"),
    ("OPENCODE", "opencode"),
    ("GEMINI_CLI", "gemini-cli"),
    ("CURSOR_AGENT", "cursor"),
    ("COPILOT_CLI", "copilot"),
];

fn variable(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty())
}

/// The agent that is calling, if it is known that one is. What a coding agent leaves in the environment says it, else
/// `KASTEN_AGENT`, else `--agent NAME`. An agent is who its environment says: with another's name it could take back that
/// one's changes unasked, and history would name the wrong one.
pub fn calling(args: &Args) -> Result<Option<String>, String> {
    let given = args.value("--agent").filter(|name| !name.trim().is_empty());
    let known = KNOWN
        .iter()
        .find(|(name, _)| variable(name).is_some())
        .map(|(_, agent)| (*agent).to_owned())
        .or_else(|| variable("KASTEN_AGENT"));
    match (known, given) {
        (Some(known), Some(given)) if !same_agent(&known, given) => Err(format!(
            "The agent calling is {known}, so --agent {given} is refused: limits, history and undo go by who made a change. Leave --agent out"
        )),
        (Some(known), _) => Ok(Some(known)),
        (None, given) => Ok(given.map(str::to_owned)),
    }
}

/// What becomes of a person's command when an agent types it.
#[derive(Debug, PartialEq, Eq)]
enum Rule {
    /// It only looks.
    Allowed,
    /// The tool of the same name does it, by the agent's rules.
    Tool,
    /// It is the person's.
    Refused,
}

/// Whether `dir` can become a vault of its own: it is not there yet or holds nothing, and it is in no other vault, where
/// what is put into it would be notes that no review, limit or undo knows of.
fn is_free(dir: &str) -> bool {
    let empty = match std::fs::read_dir(dir) {
        Ok(mut entries) => entries.next().is_none(),
        Err(err) => err.kind() == std::io::ErrorKind::NotFound,
    };
    // `missing/../vault` is not looked through, also where the system itself
    // takes it for `vault` (Windows).
    let mut walked = PathBuf::new();
    for part in Path::new(dir).components() {
        if part == Component::ParentDir && !walked.as_os_str().is_empty() && !walked.exists() {
            return false;
        }
        walked.push(part);
    }
    let Ok(mut there) = std::path::absolute(dir) else {
        return false;
    };
    // The folder it would stand in, wherever links lead.
    while !there.exists() {
        if !matches!(there.components().next_back(), Some(Component::Normal(_))) || !there.pop() {
            return false;
        }
    }
    let Ok(there) = there.canonicalize() else {
        return false;
    };
    empty && !there.ancestors().any(|dir| dir.join(".kasten").exists())
}

fn rule(command: &str, args: &Args) -> Rule {
    match command {
        "tool"
        | "tools"
        | "search"
        | "history"
        | "sessions"
        | "proposals"
        | "backup-status"
        | "reindex"
        | crate::agent_check::NAME => Rule::Allowed,
        // Reaching the backup's address is the person's choice.
        "verify" if !args.has("--remote") => Rule::Allowed,
        // A new vault in an empty folder, outside of any other, changes no notes there are.
        "init" | "dev-generate" if args.positional.get(1).is_some_and(|dir| is_free(dir)) => {
            Rule::Allowed
        }
        "capture" | "undo-session" => Rule::Tool,
        _ => Rule::Refused,
    }
}

/// Runs `command` for the agent `name` when its rules differ from the person's; none when they do not.
pub fn instead(name: &str, command: &str, args: &Args) -> Option<Outcome> {
    match rule(command, args) {
        Rule::Allowed => refused_read(name, command, args),
        Rule::Refused => Some(Err(format!(
            "`{command}` is for the person, not for an agent ({name}). Ask the user to run it. What an agent can do is in `{} tools`",
            crate::program()
        ))),
        Rule::Tool => Some(if command == "capture" {
            capture(name, args)
        } else {
            let input = match args.positional.get(1) {
                Some(id) => json!({ "session": id }),
                None => json!({}),
            };
            run(name, "undo_session", input, args)
        }),
    }
}

/// The refusal for looking into a vault that the person closed to the agent `name`; none where it may look.
fn refused_read(name: &str, command: &str, args: &Args) -> Option<Outcome> {
    // A new vault holds nothing to read yet.
    if matches!(command, "init" | "dev-generate") {
        return None;
    }
    // A vault that cannot be opened is told of by the command itself.
    let refused = open(args).ok()?.agent_may_read(name).err()?;
    Some(Err(refused.to_string()))
}

fn capture(name: &str, args: &Args) -> Outcome {
    let (text, tags) = crate::commands::captured(args)?;
    run(
        name,
        "capture",
        json!({ "markdown": text, "tags": tags }),
        args,
    )
}

/// In the app's terminal an agent works in the vault it was started in. One in a copy must not write in the vault itself.
fn stays_in_its_vault(args: &Args) -> Result<(), String> {
    if variable(SESSION_ENV).is_none() {
        return Ok(());
    }
    let real = |path: PathBuf| path.canonicalize().unwrap_or(path);
    let asked = real(args.vault()?);
    let own = variable("KASTEN_VAULT").map(|path| real(path.into()));
    let original = variable(COPY_OF_ENV).map(|path| real(path.into()));
    if own.is_some_and(|own| own != asked) || original.is_some_and(|original| original == asked) {
        return Err(
            "This terminal's agent works in one vault, and that is another one. Leave out --vault"
                .to_owned(),
        );
    }
    Ok(())
}

/// The vault, when agents may write in it: one that keeps no history could not take their changes back.
fn vault(args: &Args) -> Result<Kasten, String> {
    stays_in_its_vault(args)?;
    let kasten = open(args)?;
    if kasten.has_history() {
        return Ok(kasten);
    }
    Err(format!(
        "This vault keeps no history, so an agent's changes could not be undone. Ask the user to turn on history in KastenFlow's settings, or to run `{} start-history`",
        crate::program()
    ))
}

/// The session the agent works in: the one it was given (`KASTEN_SESSION`), else its own of a moment ago.
/// A session the app does not know, or one that is over, is not taken at its word: while the app watches one session of
/// this agent, that one it is, or the change would be missing from what the person can undo there.
fn session(kasten: &Kasten, name: &str) -> Result<Session, String> {
    let given = variable(SESSION_ENV);
    if given.is_some()
        && adopted(kasten.root(), given.as_deref()).is_none()
        && let Some(watched) = only_watched(kasten.root(), name)
    {
        return Ok(watched);
    }
    if let Some(id) = given.filter(|id| is_session_id(id)) {
        return Ok(session_of(kasten, name, Some(&id)));
    }
    let (session, new) =
        terminal_session(kasten.root(), name, Instant::now()).map_err(|e| e.to_string())?;
    if !new {
        // It was told of the user's skills when it began.
        knows_skills(&session.id);
    }
    Ok(session)
}

fn run(name: &str, tool: &str, input: Value, args: &Args) -> Outcome {
    let kasten = vault(args)?;
    let session = session(&kasten, name)?;
    // Told as any other agent is: that it is here, what it does and which pages it read.
    let (meant, about) = presence::meant(tool, input.clone());
    if kasten.agent_may_read(&session.client).is_ok() {
        presence::here(&kasten, &session, Via::Terminal);
        presence::begins(&kasten, &session, &meant, &about);
    }
    let called = call_full(&kasten, &session, Writes::Direct, None, tool, input);
    if let Ok(called) = &called {
        presence::has_read(&kasten, &session, &meant, &called.value);
    }
    // A browser that drew a slide does not end with this program.
    kasten_mcp::decks::render::shutdown();
    let called = called?;
    let mut value = called.value.clone();
    let pictures = pictures(&called)?;
    if !pictures.is_empty() {
        value["pictures"] = json!(pictures);
    }
    say!("{value}");
    Ok(0)
}

/// The pictures a tool drew, as files the agent can open.
fn pictures(called: &Called) -> Result<Vec<String>, String> {
    called
        .images
        .iter()
        .map(|image| {
            let ending = image.mime.rsplit('/').next().unwrap_or("png");
            let name = format!(
                "kastenflow-{}.{ending}",
                kasten_core::ulid_at(Instant::now().millis)
            );
            let file = std::env::temp_dir().join(name);
            std::fs::write(&file, &image.bytes)
                .map_err(|e| format!("The picture could not be written: {e}"))?;
            Ok(file.display().to_string())
        })
        .collect()
}

/// `kasten tools [WORDS]`: the tools there are, or the ones that do what the words say.
pub fn tools(args: &Args, name: Option<&str>) -> Outcome {
    let query = args.positional[1..].join(" ");
    let kasten = open(args)?;
    let session = Session::named(name.unwrap_or("agent"), Instant::now());
    let input = json!({ "query": query });
    let found = call_full(&kasten, &session, Writes::Direct, None, "find_tools", input)?;
    let mut value = found.value;
    value["next"] = json!(format!(
        "Run one with: {0} tool NAME key=value …, or {0} tool NAME --json '{{…}}' (--json - reads it from the input). `{0} tools NAME` shows its arguments",
        crate::program()
    ));
    say!("{value}");
    Ok(0)
}

/// `kasten tool NAME [key=value …] [--json '{…}' | --json -]`
pub fn tool(args: &Args, name: Option<String>) -> Outcome {
    let Some(tool) = args.positional.get(1) else {
        return Err(format!("Which tool? {} tools lists them", crate::program()));
    };
    let input = arguments(tool, &args.positional[2..], args.value("--json"))?;
    let name = name.unwrap_or_else(|| "agent".to_owned());
    run(&name, tool, Value::Object(input), args)
}

/// The arguments of a tool: the JSON object, with each `key=value` put in it.
fn arguments(
    tool: &str,
    pairs: &[String],
    json: Option<&str>,
) -> Result<Map<String, Value>, String> {
    let text = match json {
        Some("-") => {
            let mut text = String::new();
            std::io::stdin()
                .read_to_string(&mut text)
                .map_err(|e| e.to_string())?;
            text
        }
        Some(text) => text.to_owned(),
        None => "{}".to_owned(),
    };
    let mut input: Map<String, Value> = serde_json::from_str(&text)
        .map_err(|e| format!("What --json gives is not a JSON object: {e}"))?;
    let spec = specs().into_iter().find(|t| t.name == tool);
    for pair in pairs {
        let (key, value) = pair.split_once('=').ok_or_else(|| {
            format!("Give the arguments as key=value, or as --json '{{…}}': “{pair}” is neither")
        })?;
        input.insert(key.to_owned(), read_as(spec.as_ref(), key, value));
    }
    Ok(input)
}

/// `value` as the tool wants it: text stays text, and anything else is read as JSON when it is that.
fn read_as(spec: Option<&ToolSpec>, key: &str, value: &str) -> Value {
    let kind = spec.map(|t| &t.input_schema["properties"][key]["type"]);
    let text = || Value::String(value.to_owned());
    if kind.is_some_and(|kind| kind == "string") {
        return text();
    }
    match serde_json::from_str(value) {
        Ok(read) => read,
        // A list of one, written as the one.
        Err(_) if kind.is_some_and(|kind| kind == "array") => {
            Value::Array(value.split(',').map(|v| json!(v.trim())).collect())
        }
        Err(_) => text(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(words: &[&str]) -> Args {
        Args::parse(words.iter().map(|w| (*w).to_owned())).unwrap()
    }

    #[test]
    fn what_decides_is_the_persons_and_looking_is_free() {
        for (command, wanted) in [
            ("search", Rule::Allowed),
            ("capture", Rule::Tool),
            ("undo-session", Rule::Tool),
            ("accept", Rule::Refused),
            ("trust", Rule::Refused),
            ("restore", Rule::Refused),
            ("a-command-of-tomorrow", Rule::Refused),
        ] {
            assert_eq!(rule(command, &args(&[command])), wanted, "{command}");
        }
        assert_eq!(rule("verify", &args(&["verify"])), Rule::Allowed);
        assert_eq!(
            rule("init", &args(&["init", "no/such/folder"])),
            Rule::Allowed
        );
        assert_eq!(rule("init", &args(&["init", "."])), Rule::Refused);
        assert_eq!(rule("init", &args(&["init", "no/../such"])), Rule::Refused);
        assert_eq!(
            rule("verify", &args(&["verify", "--remote"])),
            Rule::Refused
        );
    }

    #[test]
    fn arguments_are_read_as_the_tool_wants_them() {
        let pairs = ["note=2026", "limit=5", "with_backlinks=true"].map(String::from);
        let read = arguments("read_note", &pairs, Some("{\"from\": 3}")).unwrap();
        assert_eq!(
            Value::Object(read),
            json!({"from": 3, "note": "2026", "limit": 5, "with_backlinks": true})
        );
        let tags = arguments("add_tags", &["tags=a, b".to_owned()], None).unwrap();
        assert_eq!(tags["tags"], json!(["a", "b"]));
        assert!(arguments("search", &["ferry".to_owned()], None).is_err());
        assert!(arguments("search", &[], Some("[1]")).is_err());
    }
}
