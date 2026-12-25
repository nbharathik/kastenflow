//! The person's own settings for each agent (command, model, extra arguments):
//! what is accepted, what is refused, what the command line gets, what is kept
//! (never a key), and the sentences for each way a program can fail.

use std::path::{Path, PathBuf};

use crate::chat::cli::Agent;
use crate::chat::cli::args::{CLAUDE_NOTE, claude_args, opencode_args};
use crate::chat::cli::explain::{start_failure, too_old};
use crate::chat::cli::prefs::{AgentPrefs, AllPrefs, apply};

fn dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir()
        .join("kasten-agent-prefs-tests")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn prefs(command: &str, model: &str, extra: &[&str]) -> AgentPrefs {
    AgentPrefs {
        command: command.to_owned(),
        model: model.to_owned(),
        extra_args: extra.iter().map(|a| (*a).to_owned()).collect(),
    }
}

fn exists(_: &Path) -> bool {
    true
}

#[test]
fn nothing_set_is_the_default_and_a_damaged_file_is_nothing_set() {
    let folder = dir("load");
    assert_eq!(AllPrefs::load(&folder), AllPrefs::default());
    std::fs::write(folder.join(crate::chat::cli::prefs::FILE), "{ not json").unwrap();
    assert_eq!(AllPrefs::load(&folder), AllPrefs::default());
}

#[test]
fn what_is_kept_comes_back_and_lives_in_the_apps_folder_as_plain_settings() {
    let folder = dir("save");
    let mut all = AllPrefs::default();
    all.set(
        Agent::OpenCode,
        prefs("", "anthropic/claude-sonnet-4-5", &["--print-logs"]),
    );
    all.save(&folder).unwrap();
    let back = AllPrefs::load(&folder);
    assert_eq!(
        back.of(Agent::OpenCode).model,
        "anthropic/claude-sonnet-4-5"
    );
    assert_eq!(back.of(Agent::ClaudeCode), &AgentPrefs::default());
    let text = std::fs::read_to_string(folder.join(crate::chat::cli::prefs::FILE)).unwrap();
    assert!(
        text.contains("extraArgs"),
        "camelCase, as the window sends it"
    );
}

#[test]
fn a_model_is_one_plain_word() {
    for ok in [
        "",
        "sonnet",
        "claude-sonnet-4-5",
        "anthropic/claude-sonnet-4-5",
        "opus[1m]",
    ] {
        // The brackets are how Claude Code names its long-context model.
        assert!(prefs("", ok, &[]).checked(&exists).is_ok(), "{ok}");
    }
    let long = "m".repeat(81);
    for bad in ["--model", "-x", "a b", "a;b", "a&b", "x\ny", long.as_str()] {
        assert!(prefs("", bad, &[]).checked(&exists).is_err(), "{bad}");
    }
}

#[test]
fn the_command_must_be_a_whole_path_to_a_file_that_is_there() {
    let abs = std::env::temp_dir().join("claude.exe");
    let ok = prefs(&abs.display().to_string(), "", &[]);
    assert!(ok.clone().checked(&exists).is_ok());
    let missing = ok.checked(&|_: &Path| false).unwrap_err();
    assert!(missing.contains("no file"), "{missing}");
    let relative = prefs("claude", "", &[]).checked(&exists).unwrap_err();
    assert!(relative.contains("whole path"), "{relative}");
}

#[test]
fn extra_arguments_cannot_loosen_what_the_app_set() {
    for bad in [
        "--permission-mode",
        "--permission-mode=bypassPermissions",
        "--dangerously-skip-permissions",
        "--allow-dangerously-skip-permissions",
        "--allowedTools=Write",
        "--disallowedTools",
        "--mcp-config",
        "--setting-sources",
        "--settings",
        "--output-format",
        "--append-system-prompt",
        "--resume",
        "--model",
        "-p",
        "bypassPermissions",
        "--yolo",
    ] {
        let err = prefs("", "", &[bad]).checked(&exists).unwrap_err();
        assert!(err.contains(bad.split('=').next().unwrap()), "{bad}: {err}");
    }
    assert!(
        prefs("", "", &["--verbose", "--max-turns=8"])
            .checked(&exists)
            .is_ok()
    );
}

#[test]
fn no_spelling_gets_a_loosening_option_past_the_list_of_what_may_be_added() {
    for bad in [
        "--allowed-tools",
        "--allowed-tools=Write",
        "--allowed_tools=Write",
        "--ALLOWED-TOOLS=Bash",
        "--disallowed-tools=none",
        "--tools=Bash",
        "--tools",
        "--add-dir=/",
        "--add-dir",
        "--agent=build",
        "--agents",
        "--attach=http://x",
        "--url=http://x",
        "--share",
        "--share=true",
        "-m",
        "-m=gpt",
        "--permission_mode=bypassPermissions",
        "--verbosey",
        "--max-turn=8",
        "verbose",
        "8",
        "--",
        "-",
    ] {
        let err = prefs("", "", &[bad]).checked(&exists).unwrap_err();
        assert!(err.contains(bad), "{bad}: {err}");
    }
    for ok in [
        "--verbose",
        "--debug",
        "--max-turns=8",
        "--max_turns=8",
        "--print-logs",
        "--log-level=DEBUG",
        "--effort=high",
        "--no-color",
    ] {
        assert!(prefs("", "", &[ok]).checked(&exists).is_ok(), "{ok}");
    }
}

#[test]
fn a_batch_file_is_not_given_an_argument_the_command_interpreter_would_read_as_a_command() {
    use crate::chat::cli::resolve::shim_refuses;
    let program = Path::new("C:\\Users\\a\\AppData\\Roaming\\npm\\claude.cmd");
    let plain: Vec<String> = claude_args("C:\\cfg.json", Some("abc-123"));
    assert!(
        shim_refuses(program, &plain).is_none(),
        "the app's own arguments pass"
    );
    for bad in [
        "--x&calc",
        "a|b",
        "a>b",
        "100%",
        "^x",
        "\"quoted\"",
        "line\nbreak",
        "!x",
    ] {
        let mut args = plain.clone();
        args.push(bad.to_owned());
        let said = shim_refuses(program, &args).expect(bad);
        assert!(
            said.contains("claude.cmd") && said.contains("Settings"),
            "{said}"
        );
    }
}

#[test]
fn the_model_picker_finds_a_program_at_the_path_settings_names() {
    use crate::chat::cli::commands::providers;
    let folder = dir("providers");
    let program = folder.join("my-opencode.exe");
    std::fs::write(&program, "").unwrap();
    let found = |all: &AllPrefs| {
        let list = providers(all);
        let name = Agent::OpenCode.provider_name();
        list.iter().find(|p| p.name == name).unwrap().has_key
    };
    let mut all = AllPrefs::default();
    all.set(
        Agent::OpenCode,
        prefs(&program.display().to_string(), "", &[]),
    );
    assert!(found(&all), "the program the person pointed to is there");
    // A path with no file at it is not made up for by looking elsewhere.
    all.set(
        Agent::OpenCode,
        prefs(&folder.join("gone.exe").display().to_string(), "", &[]),
    );
    assert!(!found(&all));
}

#[test]
fn an_option_about_tokens_or_a_model_with_key_in_its_name_is_not_taken_for_a_key() {
    for fine in ["--max-thinking-tokens=4000", "--max_thinking_tokens=4000"] {
        assert!(prefs("", "", &[fine]).checked(&exists).is_ok(), "{fine}");
    }
    for model in [
        "monkey-7b",
        "turkey",
        "anthropic/claude-tokenizer-test",
        "tokenless",
    ] {
        assert!(prefs("", model, &[]).checked(&exists).is_ok(), "{model}");
    }
    // What does look like one: a key's own start, in a model or as the value of an option.
    for secret in [
        "AIzaSyA-abc",
        "ghp_abcdef",
        "github_pat_11ABC",
        "AKIAIOSFODNN7EXAMPLE",
        "xoxb-1-2",
        "--effort=sk-ant-abc",
        "--access-key=abc",
        "--API_KEY",
        "--auth=abc",
    ] {
        assert!(
            prefs("", secret, &[]).checked(&exists).is_err(),
            "{secret} as a model"
        );
        let err = prefs("", "", &[secret]).checked(&exists).unwrap_err();
        assert!(err.contains("sign in"), "{secret}: {err}");
    }
}

#[test]
fn no_key_is_kept_here_and_the_person_is_told_where_it_goes() {
    for secret in ["sk-ant-abc123", "--api-key=abc", "--token", "password=x"] {
        let err = prefs("", "", &[secret]).checked(&exists).unwrap_err();
        assert!(err.contains("sign in"), "{secret}: {err}");
    }
    assert!(prefs("", "sk-ant-abc123", &[]).checked(&exists).is_err());
}

#[test]
fn arguments_are_few_short_and_plain() {
    let many: Vec<&str> = vec!["--verbose"; 9];
    assert!(prefs("", "", &many).checked(&exists).is_err());
    assert!(prefs("", "", &["a b"]).checked(&exists).is_err());
    assert!(prefs("", "", &["--x&calc"]).checked(&exists).is_err());
    assert!(
        prefs("", "", &[&format!("--{}", "a".repeat(130))])
            .checked(&exists)
            .is_err()
    );
}

#[test]
fn the_command_line_gets_the_model_and_the_extras_after_what_the_app_set() {
    let set = prefs("", "sonnet", &["--max-turns=8"]);
    let base = claude_args("C:\\cfg.json", None);
    let got = apply(Agent::ClaudeCode, &set, base.clone());
    assert_eq!(
        &got[..base.len()],
        &base[..],
        "the app's own arguments come first and unchanged"
    );
    assert_eq!(&got[base.len()..], ["--model", "sonnet", "--max-turns=8"]);
    // Ask-first stays: the permission mode is the app's, set before and not repeated.
    assert_eq!(got.iter().filter(|a| *a == "--permission-mode").count(), 1);

    let open = apply(
        Agent::OpenCode,
        &prefs("", "anthropic/x", &[]),
        opencode_args(None),
    );
    assert_eq!(open, ["run", "--format", "json", "--model", "anthropic/x"]);
    // Nothing set: the line is what it always was.
    assert_eq!(
        apply(Agent::OpenCode, &AgentPrefs::default(), opencode_args(None)),
        opencode_args(None)
    );
}

#[test]
fn what_agents_are_told_does_not_grow_with_the_settings() {
    let set = prefs("", "sonnet", &["--verbose"]);
    let got = apply(Agent::ClaudeCode, &set, claude_args("c.json", None));
    let at = got
        .iter()
        .position(|a| a == "--append-system-prompt")
        .unwrap();
    assert_eq!(
        got[at + 1],
        CLAUDE_NOTE,
        "the instructions are the same line"
    );
    assert!(CLAUDE_NOTE.len() < 12_000);
}

#[test]
fn too_old_names_both_versions_and_what_to_run() {
    let said = too_old(Agent::ClaudeCode, "1.0.3 (Claude Code)").unwrap();
    assert!(
        said.contains("1.0.3") && said.contains("claude update"),
        "{said}"
    );
    assert!(too_old(Agent::ClaudeCode, "2.1.211 (Claude Code)").is_none());
    assert!(
        too_old(Agent::OpenCode, "0.1.2")
            .unwrap()
            .contains("opencode upgrade")
    );
    assert!(too_old(Agent::OpenCode, "1.4.0").is_none());
    // A version that cannot be read is not called old.
    assert!(too_old(Agent::ClaudeCode, "dev build").is_none());
}

#[test]
fn a_program_blocked_by_the_folder_says_which_folder_and_what_to_do() {
    let folder = Some(Path::new("C:\\Users\\a\\Notes"));
    let said = start_failure(Agent::ClaudeCode, "Access is denied. (os error 5)", folder);
    assert!(
        said.contains("C:\\Users\\a\\Notes") && said.contains("blocked"),
        "{said}"
    );
    assert!(said.contains("Check"), "it says what to do next: {said}");
    let gone = start_failure(
        Agent::OpenCode,
        "The system cannot find the path specified. (os error 3)",
        folder,
    );
    assert!(
        gone.contains("could not be found") && gone.contains("C:\\Users\\a\\Notes"),
        "{gone}"
    );
    let other = start_failure(Agent::OpenCode, "boom", folder);
    assert!(
        other.contains("could not be started")
            && other.contains("in a terminal")
            && !other.contains("boom"),
        "{other}"
    );
    // A test runs in no folder of the person's, so none is named.
    for err in ["os error 5", "os error 2", "boom"] {
        let said = start_failure(Agent::OpenCode, err, None);
        assert!(
            said.starts_with("OpenCode ") && !said.contains("folder"),
            "{said}"
        );
    }
}
