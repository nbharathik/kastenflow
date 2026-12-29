//! Which git commands an agent does not run in a vault.

/// What a git command would do that it must not.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Harm {
    /// It rewrites history, or throws away what is not in it.
    History,
    /// It writes files in the vault, past KastenFlow.
    Files,
}

/// The command itself (`reset`), where git is told to work (`-C`, `--git-dir`,
/// `--work-tree`), and its own words, options before the command skipped.
pub(super) struct Git<'a> {
    pub folders: Vec<&'a str>,
    pub command: &'a str,
    pub words: &'a [&'a str],
}

pub(super) fn read<'a>(words: &'a [&'a str]) -> Option<Git<'a>> {
    let mut folders = Vec::new();
    let mut at = 0;
    while let Some(word) = words.get(at) {
        let (name, value) = match word.split_once('=') {
            Some((name, value)) if name.starts_with("--") => (name, Some(value)),
            _ => (*word, None),
        };
        match name {
            "-C" | "--git-dir" | "--work-tree" => {
                let folder = match value {
                    Some(value) => Some(value),
                    None => {
                        at += 1;
                        words.get(at).copied()
                    }
                };
                folders.extend(folder);
            }
            "-c" | "--namespace" | "--exec-path" | "--config-env" if value.is_none() => at += 1,
            _ if name.starts_with('-') => {}
            _ => {
                return Some(Git {
                    folders,
                    command: word,
                    words: &words[at + 1..],
                });
            }
        }
        at += 1;
    }
    None
}

/// Whether `words` hold the option `long`, or the letter `short` alone or among others (`-fd`).
fn has(words: &[&str], long: &str, short: Option<char>) -> bool {
    words.iter().take_while(|word| **word != "--").any(|word| {
        let name = word.split('=').next().unwrap_or(word);
        name == long
            || short.is_some_and(|c| {
                word.starts_with('-') && !word.starts_with("--") && word.contains(c)
            })
    })
}

impl Git<'_> {
    pub(super) fn harm(&self) -> Option<Harm> {
        let words = self.words;
        let first = words.iter().find(|w| !w.starts_with('-')).copied();
        let history = match self.command {
            "reset" | "rebase" | "clean" | "restore" | "checkout" | "switch" | "filter-branch"
            | "filter-repo" | "update-ref" | "prune" | "replace" | "fast-import" => true,
            "stash" => !matches!(first, Some("list" | "show")),
            "commit" => has(words, "--amend", None),
            "push" => {
                has(words, "--force", Some('f'))
                    || has(words, "--force-with-lease", None)
                    || has(words, "--mirror", None)
                    || has(words, "--prune", None)
                    || has(words, "--delete", Some('d'))
                    || words
                        .iter()
                        .any(|w| w.starts_with('+') || w.starts_with(':'))
            }
            "branch" => {
                has(words, "--delete", Some('d'))
                    || has(words, "--force", Some('f'))
                    || has(words, "--move", Some('m'))
                    || has(words, "", Some('D'))
                    || has(words, "", Some('M'))
            }
            "reflog" => matches!(first, Some("expire" | "delete")),
            "worktree" => matches!(first, Some("remove" | "prune")),
            _ => false,
        };
        if history {
            return Some(Harm::History);
        }
        let looks = ["--check", "--stat", "--numstat", "--summary"];
        let files = match self.command {
            "rm" | "mv" | "am" | "merge" | "pull" | "cherry-pick" | "revert" => true,
            "apply" => !looks.iter().any(|look| has(words, look, None)),
            _ => false,
        };
        files.then_some(Harm::Files)
    }
}
