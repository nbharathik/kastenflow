//! What a terminal's program is given: a clean environment, the vault and the
//! session it works in, and a search path with the app's own `kasten` command
//! first. An agent gets only what it needs (`chat::cli::env`). A plain shell is
//! the person's own workplace, where their variables (an editor, a language's
//! folders, a proxy) are expected, so it keeps them; the ones that look like
//! secrets are left out all the same, since an agent started in it would read
//! them, and so would anything it runs.

use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};

use kasten_core::guard::COPY_OF_ENV;

use crate::chat::cli::env::{git_kept_out, scrubbed};
use crate::plugins::latex::proc::sensitive;

/// Kept for an agent beside what the chat's agents get: where Codex keeps its
/// settings, and the screen, so that a sign-in can open the browser on Linux.
const ALSO: [&str; 3] = ["CODEX_HOME", "DISPLAY", "WAYLAND_DISPLAY"];

/// The agent a terminal runs, by its client name, and its session.
pub struct Worker<'a> {
    pub client: &'a str,
    pub session: &'a str,
    /// The vault, when it works in a copy of it.
    pub copy_of: Option<&'a Path>,
}

/// The environment for a program in `vault` (the copy, in safe mode), from the
/// variables `vars`. `path` is its search path; no `worker` means a plain shell.
pub fn build(
    vars: Vec<(OsString, OsString)>,
    vault: &Path,
    path: &[PathBuf],
    worker: Option<&Worker<'_>>,
) -> Vec<(OsString, OsString)> {
    let find = |name: &str| {
        vars.iter()
            .find(|(key, _)| key.to_str().is_some_and(|k| k.eq_ignore_ascii_case(name)))
            .and_then(|(_, value)| value.to_str())
            .filter(|value| !value.is_empty())
    };
    let mut set: Vec<(String, String)> = Vec::new();
    let mut put = |name: &str, value: &str| set.push((name.to_owned(), value.to_owned()));
    put("TERM", "xterm-256color");
    put("COLORTERM", "truecolor");
    put("TERM_PROGRAM", "KastenFlow");
    put("KASTEN_VAULT", &vault.to_string_lossy());
    // An app started from the desktop may have no language set, and a program
    // would then take what is typed for plain ASCII.
    if !cfg!(windows)
        && ["LC_ALL", "LC_CTYPE", "LANG"]
            .iter()
            .all(|n| find(n).is_none())
    {
        put(
            "LANG",
            if cfg!(target_os = "macos") {
                "en_US.UTF-8"
            } else {
                "C.UTF-8"
            },
        );
    }
    if let Some(worker) = worker {
        put("KASTEN_AGENT", worker.client);
        put("KASTEN_SESSION", worker.session);
        if let Some((name, value)) = git_kept_out(vault) {
            put(&name, &value);
        }
        if let Some(original) = worker.copy_of {
            put("KASTEN_SAFE", "1");
            put(COPY_OF_ENV, &original.to_string_lossy());
        }
        // Windows would look for a program in the vault before the search path.
        if cfg!(windows) {
            put("NoDefaultCurrentDirectoryInExePath", "1");
        }
        for name in ALSO {
            if let Some(value) = find(name) {
                put(name, value);
            }
        }
    }
    let mut out = if worker.is_some() {
        scrubbed(vars, &set)
    } else {
        with_ordinary(vars, set)
    };
    out.retain(|(name, _)| !is_path(name));
    out.push((OsString::from("PATH"), joined(path)));
    out
}

/// All of `vars` that hold no secret, then `set`.
fn with_ordinary(
    vars: Vec<(OsString, OsString)>,
    set: Vec<(String, String)>,
) -> Vec<(OsString, OsString)> {
    let ours = |name: &str| set.iter().any(|(key, _)| key.eq_ignore_ascii_case(name));
    let mut out: Vec<(OsString, OsString)> = vars
        .into_iter()
        .filter(|(name, _)| name.to_str().is_some_and(|n| !sensitive(n) && !ours(n)))
        .collect();
    out.extend(set.into_iter().map(|(k, v)| (k.into(), v.into())));
    out
}

fn is_path(name: &OsStr) -> bool {
    name.to_str()
        .is_some_and(|n| n.eq_ignore_ascii_case("PATH"))
}

/// The folders as one search path; one whose name cannot stand in it is left out.
fn joined(path: &[PathBuf]) -> OsString {
    let fits = path.iter().filter(|p| std::env::join_paths([p]).is_ok());
    std::env::join_paths(fits).unwrap_or_default()
}
