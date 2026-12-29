//! The exact arguments, which are what keeps a program from the person's files.

use kasten_core::automation::Limits;
use kasten_mcp::unattended::unattended_names;

use super::super::{claude, codex};
use crate::chat::cli::mcp::McpServer;
use crate::chat::cli::resolve::shim_refuses;

fn after<'a>(args: &'a [String], option: &str) -> &'a str {
    let at = args.iter().position(|a| a == option);
    &args[at.unwrap_or_else(|| panic!("no {option}: {args:?}")) + 1]
}

fn server() -> McpServer {
    McpServer {
        command: r"C:\Apps\KastenFlow.exe".to_owned(),
        args: ["--mcp", "--vault", r"C:\My notes", "--propose", "ID"]
            .map(str::to_owned)
            .to_vec(),
    }
}

/// Nothing that lets a program do as it likes, however it is spelled.
fn no_bypass(args: &[String]) {
    let all = args.join(" ").to_lowercase();
    for word in [
        "dangerously",
        "bypass",
        "yolo",
        "full-auto",
        "full-access",
        "workspace-write",
        "acceptedits",
        "--add-dir",
        "--bare",
        "permission-prompt-tool",
    ] {
        assert!(!all.contains(word), "{word}: {all}");
    }
}

#[test]
fn claude_code_gets_kastenflows_few_tools_and_none_of_its_own() {
    let args = claude::args("servers.json", Some("sonnet"), &Limits::default());
    no_bypass(&args);
    assert_eq!(args[0], "-p");
    assert_eq!(after(&args, "--tools"), "");
    assert_eq!(after(&args, "--setting-sources"), "");
    assert_eq!(after(&args, "--permission-mode"), "dontAsk");
    assert_eq!(after(&args, "--mcp-config"), "servers.json");
    assert_eq!(after(&args, "--max-turns"), "20");
    assert_eq!(after(&args, "--max-budget-usd"), "0.50");
    assert_eq!(after(&args, "--model"), "sonnet");
    for option in [
        "--strict-mcp-config",
        "--disable-slash-commands",
        "--no-session-persistence",
    ] {
        assert!(args.iter().any(|a| a == option), "{option}");
    }
    let allowed: Vec<String> = after(&args, "--allowedTools")
        .split(',')
        .map(str::to_owned)
        .collect();
    let few: Vec<String> = unattended_names()
        .iter()
        .map(|t| format!("mcp__kasten__{t}"))
        .collect();
    assert_eq!(allowed, few, "each by name, with no star");
    for own in [
        "Bash",
        "Read",
        "Write",
        "Edit",
        "WebFetch",
        "WebSearch",
        "Task",
    ] {
        let refused = after(&args, "--disallowedTools");
        assert!(refused.split(',').any(|t| t == own), "{own}");
    }
    let program = std::path::Path::new("claude.cmd");
    assert_eq!(
        shim_refuses(program, &args),
        None,
        "it can go to a batch file"
    );
}

#[test]
fn codex_has_no_shell_no_web_and_none_of_the_persons_settings() {
    let args = codex::args(
        &server(),
        None,
        "  --ignore-user-config\n  --ignore-rules\n",
    );
    no_bypass(&args);
    assert_eq!(args[0], "exec");
    assert_eq!(args.last().map(String::as_str), Some("-"));
    assert_eq!(after(&args, "--sandbox"), "read-only");
    for option in [
        "--json",
        "--ephemeral",
        "--skip-git-repo-check",
        "--ignore-user-config",
        "--ignore-rules",
    ] {
        assert!(args.iter().any(|a| a == option), "{option}");
    }
    let set: Vec<&str> = args
        .windows(2)
        .filter(|w| w[0] == "-c")
        .map(|w| w[1].as_str())
        .collect();
    for setting in [
        "features.shell_tool=false",
        "web_search='disabled'",
        "approval_policy='never'",
        r"mcp_servers.kasten.command='C:\Apps\KastenFlow.exe'",
        r"mcp_servers.kasten.args=['--mcp','--vault','C:\My notes','--propose','ID']",
        "mcp_servers.kasten.default_tools_approval_mode='approve'",
    ] {
        assert!(set.contains(&setting), "{setting}: {set:?}");
    }
    let few = unattended_names().join("','");
    assert!(set.contains(&format!("mcp_servers.kasten.enabled_tools=['{few}']").as_str()));
    assert_eq!(shim_refuses(std::path::Path::new("codex.cmd"), &args), None);
}

#[test]
fn a_path_cannot_end_its_quotes_and_an_option_is_known_by_its_whole_name() {
    let mut odd = server();
    odd.command = "/apps/it's\"here".to_owned();
    let args = codex::args(&odd, None, "");
    assert!(args.contains(&r#"mcp_servers.kasten.command="/apps/it's\"here""#.to_owned()));
    assert!(!args.iter().any(|a| a == "--ignore-rules"));
    assert!(codex::knows(
        "  --ignore-user-config  Skip",
        codex::NO_CONFIG
    ));
    assert!(!codex::knows(
        "  --ignore-user-config-file <F>",
        codex::NO_CONFIG
    ));
}
