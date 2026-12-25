use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::Path;

use super::scratch;
use crate::terminal::env::{Worker, build};

fn vars(list: &[(&str, &str)]) -> Vec<(OsString, OsString)> {
    list.iter().map(|(k, v)| (k.into(), v.into())).collect()
}

fn read(env: Vec<(OsString, OsString)>) -> BTreeMap<String, String> {
    let text = |s: OsString| s.into_string().unwrap();
    env.into_iter().map(|(k, v)| (text(k), text(v))).collect()
}

const FULL: [(&str, &str); 11] = [
    ("PATH", "relative:/somewhere/else"),
    ("HOME", "/people/ada"),
    ("LC_ALL", "de_DE.UTF-8"),
    ("EDITOR", "vim"),
    ("CODEX_HOME", "/people/ada/codex"),
    ("ANTHROPIC_API_KEY", "k-1"),
    ("GITHUB_TOKEN", "k-2"),
    ("KASTEN_VAULT", "/other"),
    ("KASTEN_MCP_TOKEN", "k-3"),
    ("TERM", "dumb"),
    ("AWS_SECRET_ACCESS_KEY", "k-4"),
];

#[test]
fn an_agent_gets_its_session_and_no_secret() {
    let folder = scratch("env-agent");
    let worker = Worker {
        client: "codex",
        session: "s-1",
        copy_of: None,
    };
    let env = read(build(
        vars(&FULL),
        Path::new("/notes"),
        std::slice::from_ref(&folder),
        Some(&worker),
    ));
    assert_eq!(env["KASTEN_VAULT"], "/notes");
    assert_eq!(env["KASTEN_AGENT"], "codex");
    assert_eq!(env["KASTEN_SESSION"], "s-1");
    assert_eq!(env["TERM"], "xterm-256color");
    assert_eq!(env["COLORTERM"], "truecolor");
    assert_eq!(env["TERM_PROGRAM"], "KastenFlow");
    assert_eq!(env["CODEX_HOME"], "/people/ada/codex");
    assert_eq!(env["HOME"], "/people/ada");
    assert_eq!(env["PATH"], folder.to_str().unwrap());
    assert!(!env.contains_key("KASTEN_SAFE") && !env.contains_key("EDITOR"));
    assert!(!env.contains_key("LANG"), "the person's language stands");
    assert!(!env.values().any(|v| v.starts_with("k-")), "{env:?}");
}

#[test]
fn an_agent_on_a_copy_is_told_so() {
    let worker = Worker {
        client: "claude-code",
        session: "s-2",
        copy_of: Some(Path::new("/vault")),
    };
    let env = read(build(vars(&FULL), Path::new("/copy"), &[], Some(&worker)));
    assert_eq!(
        (&*env["KASTEN_SAFE"], &*env["KASTEN_VAULT"]),
        ("1", "/copy")
    );
}

#[test]
fn a_shell_keeps_the_persons_variables_but_no_secret() {
    let env = read(build(vars(&FULL), Path::new("/notes"), &[], None));
    assert_eq!(env["EDITOR"], "vim");
    assert_eq!(env["KASTEN_VAULT"], "/notes");
    assert_eq!(env["TERM"], "xterm-256color");
    assert!(!env.contains_key("KASTEN_AGENT") && !env.contains_key("KASTEN_SESSION"));
    assert!(!env.values().any(|v| v.starts_with("k-")), "{env:?}");
}

#[cfg(unix)]
#[test]
fn a_missing_language_is_a_utf8_one() {
    let env = read(build(
        vars(&[("HOME", "/people/ada")]),
        Path::new("/n"),
        &[],
        None,
    ));
    assert!(env["LANG"].ends_with("UTF-8"));
}

#[cfg(unix)]
#[test]
fn the_search_path_keeps_its_order_and_leaves_out_what_cannot_stand_in_it() {
    let dirs = ["/kasten", "/odd:name", "/usr/bin"].map(std::path::PathBuf::from);
    let env = read(build(vec![], Path::new("/n"), &dirs, None));
    assert_eq!(env["PATH"], "/kasten:/usr/bin");
}
