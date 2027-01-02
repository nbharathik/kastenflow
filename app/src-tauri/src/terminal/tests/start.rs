use std::path::Path;

use kasten_core::Kasten;
use kasten_core::guard::{GuardFile, GuardFileState};

use super::scratch;
use crate::terminal::commands::{check_is_on, may_start, protect_url, standing, work_folder};
use crate::terminal::programs::Kind;

fn file(state: GuardFileState) -> GuardFile {
    GuardFile {
        path: "AGENTS.md".into(),
        about: String::new(),
        state,
        before: None,
        after: String::new(),
    }
}

#[test]
fn the_files_stand_as_the_worst_of_them() {
    use GuardFileState::{Missing, Outdated, Ready, Unreadable};
    let of =
        |states: &[GuardFileState]| standing(&states.iter().map(|s| file(*s)).collect::<Vec<_>>());
    assert_eq!(of(&[Ready, Ready]), Ready);
    assert_eq!(of(&[Ready, Outdated]), Outdated);
    assert_eq!(of(&[Outdated, Missing]), Missing);
    assert_eq!(of(&[Missing, Unreadable, Ready]), Unreadable);
}

#[test]
fn the_branch_is_protected_at_github_only() {
    assert_eq!(
        protect_url(Some("git@github.com:ada/notes.git")).as_deref(),
        Some("https://github.com/ada/notes/settings/rules/new?target=branch")
    );
    assert_eq!(protect_url(Some("https://example.com/ada/notes.git")), None);
    assert_eq!(protect_url(None), None);
}

#[test]
fn a_program_works_in_a_folder_as_a_person_writes_it() {
    let of = |place: &str| work_folder(place.into());
    assert_eq!(of(r"\\?\C:\My notes"), Path::new(r"C:\My notes"));
    assert_eq!(of(r"\\?\UNC\nas\notes"), Path::new(r"\\nas\notes"));
    assert_eq!(of("/home/ada/notes"), Path::new("/home/ada/notes"));
}

#[test]
fn no_agent_starts_without_history_or_the_persons_yes() {
    let kasten = Kasten::open(scratch("start")).unwrap();
    if !kasten.has_history() {
        assert!(may_start(&kasten, true).unwrap_err().contains("history"));
        kasten.start_history().unwrap();
    }
    assert!(may_start(&kasten, false).unwrap_err().contains("Say yes"));
    kasten
        .write_guard_files(kasten_core::Instant::now())
        .unwrap();
    assert_eq!(may_start(&kasten, true), Ok(()));
}

#[test]
fn only_the_main_window_may_use_the_terminal() {
    let commands = include_str!("../../handlers.rs");
    let named: Vec<&str> = commands
        .lines()
        .filter_map(|l| l.trim().strip_prefix("terminal::")?.split("::").nth(1))
        .map(|name| name.trim_end_matches(','))
        .collect();
    assert_eq!(named.len(), 17);
    for name in named {
        assert!(crate::guard::may_call("main", name));
        for other in ["capture", "presenter", "browser-1"] {
            assert!(!crate::guard::may_call(other, name), "{other} {name}");
        }
    }
}

#[test]
fn each_vault_has_its_history_held_in_a_folder_of_its_own() {
    use crate::terminal::held_history;
    let data = std::path::Path::new("data");
    let one = held_history(data, "/notes/a");
    assert!(one.starts_with("data/held-history"));
    assert_eq!(one, held_history(data, "/notes/a"));
    assert_ne!(one, held_history(data, "/notes/b"));
}

#[test]
fn claude_code_does_not_start_while_its_check_is_switched_off() {
    let off = Some(".claude/settings.local.json");
    assert!(check_is_on(Kind::ClaudeCode, off).is_err());
    assert!(check_is_on(Kind::Codex, off).is_ok());
    assert!(check_is_on(Kind::ClaudeCode, None).is_ok());
}
