use std::path::Path;

use super::{program, scratch};
use crate::chat::cli::resolve::Places;
use crate::terminal::programs::{Kind, agent, folders};

fn places(path: &[&Path], home: &Path) -> Places {
    Places {
        path: Some(std::env::join_paths(path).unwrap()),
        home: Some(home.to_owned()),
        windows: cfg!(windows),
        ..Places::default()
    }
}

fn file(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_owned()
    }
}

#[test]
fn an_agent_is_found_where_its_installer_puts_it_though_the_search_path_is_bare() {
    let dir = scratch("find-home");
    let (home, vault, bin) = (dir.join("home"), dir.join("vault"), dir.join("bin"));
    std::fs::create_dir_all(&bin).unwrap();
    let codex = program(&home.join(".local/bin").join(file("codex")));
    let dirs = folders(&places(&[&bin], &home), &vault);
    assert_eq!(dirs[0], bin);
    let found = agent(Kind::Codex, "", &dirs, &vault).unwrap();
    assert_eq!((found.path, found.args), (codex, Vec::<String>::new()));
}

#[test]
fn a_program_in_the_vault_is_never_taken() {
    let dir = scratch("find-vault");
    let (home, vault) = (dir.join("home"), dir.join("vault"));
    let planted = program(&vault.join("bin").join(file("claude")));
    let dirs = folders(
        &places(&[&vault.join("bin"), Path::new("bin")], &home),
        &vault,
    );
    assert!(
        !dirs
            .iter()
            .any(|d| d.starts_with(&vault) || d.is_relative())
    );
    let at_home = agent(Kind::ClaudeCode, "", &dirs, &vault);
    assert!(at_home.is_none_or(|found| !found.path.starts_with(&dir)));
    // Not by the path saved in Settings either, nor by a link from outside.
    assert_eq!(
        agent(Kind::ClaudeCode, planted.to_str().unwrap(), &[], &vault),
        None
    );
    #[cfg(unix)]
    {
        let bin = dir.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        std::os::unix::fs::symlink(&planted, bin.join("claude")).unwrap();
        assert_eq!(agent(Kind::ClaudeCode, "", &[bin], &vault), None);
    }
}

#[test]
fn the_path_saved_in_settings_goes_first() {
    let dir = scratch("find-saved");
    let vault = dir.join("vault");
    program(&dir.join("bin").join(file("claude")));
    let own = program(&dir.join("own").join(file("my-claude")));
    let dirs = [dir.join("bin")];
    let find = |saved: &str| agent(Kind::ClaudeCode, saved, &dirs, &vault).map(|p| p.path);
    assert_eq!(find(own.to_str().unwrap()), Some(own.clone()));
    assert_eq!(find("  "), Some(dir.join("bin").join(file("claude"))));
    assert_eq!(find("bin/claude"), None);
}

#[cfg(unix)]
#[test]
fn nvm_programs_come_from_the_newest_version_first() {
    let dir = scratch("find-nvm");
    let versions = dir.join(".nvm/versions/node");
    for version in ["v9.1.0", "v22.3.0", "v20.11.1"] {
        std::fs::create_dir_all(versions.join(version).join("bin")).unwrap();
    }
    let dirs = folders(&places(&[], &dir), &dir.join("vault"));
    let nvm: Vec<_> = dirs.iter().filter(|d| d.starts_with(&versions)).collect();
    let names = ["v22.3.0", "v20.11.1", "v9.1.0"].map(|v| versions.join(v).join("bin"));
    assert_eq!(nvm, names.iter().collect::<Vec<_>>());
}

#[cfg(unix)]
#[test]
fn the_shell_is_the_persons_own_or_a_usual_one() {
    use crate::terminal::programs::shell;
    let dir = scratch("find-shell");
    let own = program(&dir.join("bin/mysh"));
    let vault = dir.join("vault");
    let find = |named: &Path| shell(Some(named.to_owned()), &[], &vault).unwrap().path;
    assert_eq!(find(&own), own);
    for odd in [
        Path::new("bin/mysh"),
        &dir.join("gone"),
        &program(&vault.join("sh")),
    ] {
        assert!(!find(odd).starts_with(&dir) && find(odd).is_absolute());
    }
}

#[test]
fn every_agent_says_how_to_get_it() {
    for kind in [Kind::ClaudeCode, Kind::Codex] {
        for windows in [true, false] {
            assert!(kind.install(windows).contains("https://"));
            assert_eq!(kind.install(windows).contains("ps1"), windows);
        }
        assert!(kind.docs().starts_with("https://"));
    }
    assert_eq!(
        serde_json::to_string(&Kind::ALL).unwrap(),
        r#"["claude-code","codex","shell"]"#
    );
}
