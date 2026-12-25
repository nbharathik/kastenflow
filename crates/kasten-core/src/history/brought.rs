//! Whether git may be run in a folder by somebody other than KastenFlow. A
//! folder's own `.git/config` and hooks can name programs that git starts, at
//! a mere `git status` too, and a vault may come from someone else with both
//! in it. KastenFlow's library starts none of them; the git program that an
//! agent runs does. New kinds of such settings keep coming, so the known plain
//! ones are named here, and whatever else is there counts as not plain.

use std::path::Path;

use git2::{Config, ConfigLevel, ErrorCode, Repository};

/// Settings that only say how the folder is kept.
const PLAIN: [&str; 30] = [
    "branch.autosetupmerge",
    "branch.autosetuprebase",
    "core.autocrlf",
    "core.bare",
    "core.compression",
    "core.eol",
    "core.filemode",
    "core.fsyncobjectfiles",
    "core.ignorecase",
    "core.logallrefupdates",
    "core.longpaths",
    "core.precomposeunicode",
    "core.protecthfs",
    "core.protectntfs",
    "core.quotepath",
    "core.repositoryformatversion",
    "core.safecrlf",
    "core.symlinks",
    "core.untrackedcache",
    "extensions.objectformat",
    "extensions.worktreeconfig",
    "gc.auto",
    "gc.autodetach",
    "pull.ff",
    "pull.rebase",
    "push.autosetupremote",
    "push.default",
    "user.email",
    "user.name",
    "user.signingkey",
];

/// The same for each branch and each remote, by the last part of the name.
const PLAIN_OF_EACH: [(&str, &[&str]); 2] = [
    ("branch.", &["remote", "merge", "rebase", "description"]),
    ("remote.", &["url", "pushurl", "fetch", "prune", "tagopt"]),
];

fn plain_setting(name: &str, value: &str) -> bool {
    if PLAIN.contains(&name) {
        return true;
    }
    // `ext::…` and its like are addresses that start a program.
    !value.contains("::")
        && PLAIN_OF_EACH.iter().any(|(of, last)| {
            name.strip_prefix(of)
                .and_then(|rest| rest.rsplit_once('.'))
                .is_some_and(|(_, key)| last.contains(&key))
        })
}

fn plain_config(config: &Config) -> Result<bool, git2::Error> {
    let mut entries = config.entries(None)?;
    while let Some(entry) = entries.next() {
        let entry = entry?;
        // The person's own settings, of this computer, are theirs.
        if matches!(
            entry.level(),
            ConfigLevel::ProgramData | ConfigLevel::System | ConfigLevel::XDG | ConfigLevel::Global
        ) {
            continue;
        }
        let name = String::from_utf8_lossy(entry.name_bytes()).to_ascii_lowercase();
        let value = String::from_utf8_lossy(entry.value_bytes()).into_owned();
        if !plain_setting(&name, &value) {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Whether there is no hook but the samples git itself puts there.
fn no_hooks(repo: &Repository) -> bool {
    match std::fs::read_dir(repo.commondir().join("hooks")) {
        Ok(mut hooks) => hooks.all(|hook| {
            hook.is_ok_and(|hook| hook.file_name().to_string_lossy().ends_with(".sample"))
        }),
        Err(err) => err.kind() == std::io::ErrorKind::NotFound,
    }
}

/// Whether the git program, run in `folder`, starts no other that the folder
/// itself names. False when that cannot be told.
pub fn git_starts_nothing(folder: &Path) -> bool {
    match Repository::discover(folder) {
        Ok(repo) => {
            no_hooks(&repo)
                && repo
                    .config()
                    .and_then(|c| plain_config(&c))
                    .unwrap_or(false)
        }
        Err(err) => err.code() == ErrorCode::NotFound,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    struct Folder(std::path::PathBuf);

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn folder(name: &str) -> Folder {
        let at = std::env::temp_dir().join(format!("kasten-brought-{}-{name}", std::process::id()));
        fs::create_dir_all(&at).unwrap();
        Folder(at)
    }

    #[test]
    fn a_plain_history_may_be_looked_at_with_git() {
        let f = folder("plain");
        assert!(git_starts_nothing(&f.0), "no history at all");
        let repo = Repository::init(&f.0).unwrap();
        repo.remote("origin", "https://example.org/notes.git")
            .unwrap();
        let mut config = repo.config().unwrap();
        config.set_str("user.name", "Ada").unwrap();
        config.set_str("branch.main.remote", "origin").unwrap();
        assert!(git_starts_nothing(&f.0));
        fs::create_dir_all(f.0.join("notes")).unwrap();
        assert!(git_starts_nothing(&f.0.join("notes")));
    }

    #[test]
    fn a_setting_that_can_name_a_program_is_not_plain() {
        for (n, line) in [
            "[core]\n\tfsmonitor = ./run\n",
            "[core]\n\thooksPath = hooks\n",
            "[filter \"x\"]\n\tclean = ./run\n",
            "[gpg]\n\tprogram = ./run\n",
            "[include]\n\tpath = more\n",
            "[remote \"o\"]\n\turl = ext::./run\n",
            "[remote \"o\"]\n\tuploadpack = ./run\n",
            "[something]\n\tnew = 1\n",
            "[broken\n",
        ]
        .iter()
        .enumerate()
        {
            let f = folder(&format!("setting-{n}"));
            Repository::init(&f.0).unwrap();
            let config = f.0.join(".git/config");
            let text = fs::read_to_string(&config).unwrap();
            fs::write(&config, format!("{text}{line}")).unwrap();
            assert!(!git_starts_nothing(&f.0), "{line}");
        }
    }

    #[test]
    fn a_hook_is_not_plain_and_a_sample_is() {
        let f = folder("hook");
        Repository::init(&f.0).unwrap();
        let hooks = f.0.join(".git/hooks");
        fs::create_dir_all(&hooks).unwrap();
        fs::write(hooks.join("pre-commit.sample"), "").unwrap();
        assert!(git_starts_nothing(&f.0));
        fs::write(hooks.join("post-index-change"), "").unwrap();
        assert!(!git_starts_nothing(&f.0));
    }
}
