//! The environment an agent CLI starts with. A clean one: only what a program
//! needs to find itself, its own config and the network, never what the app or
//! the person's shell holds as secrets. The agent signs in by its own
//! login (its config files), not by a key in the environment, so no variable
//! that looks like a key, a token or a password is passed on.

use std::ffi::OsString;

use crate::plugins::latex::proc::sensitive;

/// Variables kept, by name (compared in capitals: Windows ignores case).
const KEEP: &[&str] = &[
    "PATH",
    "PATHEXT",
    "SYSTEMROOT",
    "SYSTEMDRIVE",
    "WINDIR",
    "COMSPEC",
    "TEMP",
    "TMP",
    "TMPDIR",
    "HOME",
    "USERPROFILE",
    "HOMEDRIVE",
    "HOMEPATH",
    "APPDATA",
    "LOCALAPPDATA",
    "PROGRAMDATA",
    "PROGRAMFILES",
    "PROGRAMFILES(X86)",
    "PROGRAMW6432",
    "COMMONPROGRAMFILES",
    "PUBLIC",
    "ALLUSERSPROFILE",
    "USERNAME",
    "USER",
    "LOGNAME",
    "USERDOMAIN",
    "COMPUTERNAME",
    "OS",
    "PROCESSOR_ARCHITECTURE",
    "NUMBER_OF_PROCESSORS",
    "LANG",
    "LANGUAGE",
    "TERM",
    "COLORTERM",
    "SHELL",
    "TZ",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "ALL_PROXY",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "NODE_EXTRA_CA_CERTS",
    "REQUESTS_CA_BUNDLE",
    // The agents' own config folders, so a moved config is found.
    "CLAUDE_CONFIG_DIR",
    "OPENCODE_CONFIG_DIR",
    "OPENCODE_CONFIG",
    // Where Claude Code finds Git Bash on Windows (it will not start without it), and the switches and places that send it
    // to Bedrock or Vertex or a local model: a path, a yes and a region name, none of them a key. A key of those clouds
    // (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, ...) is still not passed on.
    "CLAUDE_CODE_GIT_BASH_PATH",
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "AWS_PROFILE",
    "AWS_REGION",
    "AWS_DEFAULT_REGION",
    "CLOUD_ML_REGION",
    "OLLAMA_HOST",
];

/// Prefixes kept (locale and the XDG folders).
const KEEP_PREFIX: &[&str] = &["LC_", "XDG_"];

/// Whether the variable `name` goes to the agent.
pub fn keep(name: &str) -> bool {
    let upper = name.to_ascii_uppercase();
    (KEEP.contains(&upper.as_str()) || KEEP_PREFIX.iter().any(|p| upper.starts_with(p)))
        && !sensitive(name)
}

/// What the app sets for an agent that works in `folder`: no git where the
/// folder's own settings or hooks could make git start a program. The agents
/// run `git status` by themselves, and a vault may come from someone else.
pub fn git_kept_out(folder: &std::path::Path) -> Option<(String, String)> {
    let nowhere = if cfg!(windows) { "NUL" } else { "/dev/null" };
    (!kasten_core::history::git_starts_nothing(folder))
        .then(|| ("GIT_DIR".to_owned(), nowhere.to_owned()))
}

/// The environment of an agent: what `vars` holds of the kept names, then
/// `set` (what the app sets itself, which is never taken away again).
pub fn scrubbed(
    vars: impl IntoIterator<Item = (OsString, OsString)>,
    set: &[(String, String)],
) -> Vec<(OsString, OsString)> {
    let set_names: Vec<String> = set.iter().map(|(k, _)| k.to_ascii_uppercase()).collect();
    let mut out: Vec<(OsString, OsString)> = vars
        .into_iter()
        .filter(|(k, _)| {
            k.to_str()
                .is_some_and(|name| keep(name) && !set_names.contains(&name.to_ascii_uppercase()))
        })
        .collect();
    out.extend(
        set.iter()
            .map(|(k, v)| (OsString::from(k), OsString::from(v))),
    );
    out
}
