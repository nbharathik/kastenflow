//! What a command line would do to the vault's files and history.

use std::path::{Path, PathBuf};

use super::paths::Place;
use super::powershell;
use super::split::{Grammar, Simple, Word, split};
use super::words::{handed, is_assignment, name_of, plain, runner};
use super::{Held, deleting, editing};

/// Shells in shells in shells: past this depth it is no honest mistake.
const DEEPEST: usize = 8;

pub(super) struct Checker<'a> {
    pub place: &'a Place,
    /// The folder the agent was started in: the vault, or the copy of it.
    pub home: &'a Path,
    /// The agent works in a copy of its own: files are its to change, history is not.
    pub copy: bool,
}

/// One command with where it runs.
pub(super) struct Call<'a> {
    pub args: &'a [Word],
    /// None when a `cd` before it went somewhere that is not known.
    pub cwd: Option<&'a Path>,
    /// It is given more files than are written here (by `xargs`, `find -exec` or a pipe), and whether those are the vault's.
    pub more: Option<bool>,
    pub shell: Grammar,
    pub deep: usize,
}

fn known(home: &Path, shell: Grammar, name: &str) -> Option<String> {
    match name {
        "PWD" => Some(".".to_owned()),
        "KASTEN_VAULT" => Some(home.to_string_lossy().into_owned()),
        "HOME" | "USERPROFILE" => std::env::home_dir().map(|p| p.to_string_lossy().into_owned()),
        "TMPDIR" | "TMP" | "TEMP" => Some(std::env::temp_dir().to_string_lossy().into_owned()),
        // Nowhere at all.
        _ if shell == Grammar::PowerShell && name.eq_ignore_ascii_case("null") => {
            Some("NUL".to_owned())
        }
        _ => None,
    }
}

/// Variables that lead git to a repository.
const LEADS_GIT: [(&str, &str); 2] = [("GIT_DIR", "--git-dir"), ("GIT_WORK_TREE", "--work-tree")];

fn leads_git(word: &Word) -> Option<Word> {
    let (name, value) = word.text.split_once('=')?;
    let (_, option) = LEADS_GIT.iter().find(|(named, _)| *named == name)?;
    Some(Word {
        text: format!("{option}={value}"),
        open: word.open,
    })
}

/// The text a command prints, for the shell it is piped into.
fn printed(command: &Simple) -> Option<String> {
    let (first, rest) = command.words.split_first()?;
    match name_of(&first.text).as_str() {
        "cat" => command.fed.clone(),
        "echo" | "printf" | "write-output" => Some(
            rest.iter()
                .filter(|w| !matches!(w.text.as_str(), "-e" | "-n" | "-ne" | "-en"))
                .map(|w| w.text.replace("\\n", "\n"))
                .collect::<Vec<_>>()
                .join(" "),
        ),
        // PowerShell hands on a text that stands alone.
        _ => rest.is_empty().then(|| first.text.clone()),
    }
}

impl Checker<'_> {
    /// Checks a whole command line that starts in `cwd`.
    pub(super) fn line(
        &self,
        text: &str,
        shell: Grammar,
        cwd: Option<&Path>,
        more: Option<bool>,
        deep: usize,
    ) -> Held {
        if deep > DEEPEST {
            return Ok(());
        }
        let parts = split(text, shell, &|name| known(self.home, shell, name));
        for inner in &parts.nested {
            self.line(inner, shell, cwd, None, deep + 1)?;
        }
        // Where each bracket began, to go back to.
        let mut folders: Vec<Option<PathBuf>> = vec![cwd.map(Path::to_owned)];
        let mut upstream: Vec<Word> = Vec::new();
        let mut said: Option<String> = None;
        let mut exported: Vec<Word> = Vec::new();
        for command in &parts.commands {
            while folders.len() > command.depth + 1 {
                folders.pop();
            }
            while folders.len() < command.depth + 1 {
                folders.push(folders.last().cloned().flatten());
            }
            let here = folders.last().cloned().flatten();
            let here = here.as_deref();
            if !command.piped {
                upstream.clear();
            }
            let piped = command
                .piped
                .then(|| self.pipes_the_vaults(&upstream, here));
            let fed = command
                .fed
                .clone()
                .or_else(|| said.take().filter(|_| command.piped));
            let mut words = exported.clone();
            words.extend(command.words.iter().cloned());
            for file in &command.writes {
                self.writes(file, here)?;
            }
            let call = Call {
                args: &words,
                cwd: here,
                more,
                shell,
                deep,
            };
            self.run(&call, piped, fed.as_deref())?;
            said = printed(command);
            if command.words.first().is_some_and(|w| w.text == "export") {
                let leads = |w: &&Word| leads_git(w).is_some();
                exported.extend(command.words.iter().filter(leads).cloned());
            }
            if let Some(gone) = self.goes_to(command, here)
                && let Some(folder) = folders.last_mut()
            {
                *folder = gone;
            }
            upstream.extend(command.words.iter().skip(1).cloned());
        }
        Ok(())
    }

    /// Where a `cd` leads: None when the command is no `cd`.
    fn goes_to(&self, command: &Simple, cwd: Option<&Path>) -> Option<Option<PathBuf>> {
        let first = command.words.first()?;
        let name = first.text.to_lowercase();
        if ![
            "cd",
            "chdir",
            "pushd",
            "sl",
            "set-location",
            "push-location",
        ]
        .contains(&name.as_str())
        {
            return None;
        }
        let to = plain(&command.words[1..], &[]).into_iter().next();
        Some(match to {
            None => std::env::home_dir(),
            Some(word) if word.open || word.text == "-" => None,
            Some(word) => cwd
                .map(|cwd| self.place.join(cwd, &word.text))
                .or_else(|| Some(PathBuf::from(&word.text)).filter(|p| p.is_absolute())),
        })
    }

    /// Whether the files a pipe hands on are the vault's, by the paths named before it.
    fn pipes_the_vaults(&self, words: &[Word], cwd: Option<&Path>) -> bool {
        let mut outside = false;
        for word in words.iter().filter(|w| !w.open && !w.text.starts_with('-')) {
            let path = Path::new(&word.text);
            if path.is_absolute() {
                if self.place.touches(path) {
                    return true;
                }
                outside = true;
            } else if word.text.starts_with("..")
                && let Some(cwd) = cwd
            {
                let path = self.place.join(cwd, &word.text);
                if self.place.holds(&path) {
                    return true;
                }
                outside = true;
            }
        }
        !outside && self.in_vault(cwd)
    }

    pub(super) fn in_vault(&self, cwd: Option<&Path>) -> bool {
        cwd.is_some_and(|cwd| self.place.holds(cwd))
    }

    /// Checks the command in `call.args`, its name first.
    pub(super) fn run(&self, call: &Call, piped: Option<bool>, fed: Option<&str>) -> Held {
        let skip = call
            .args
            .iter()
            .take_while(|w| is_assignment(&w.text))
            .count();
        let set = &call.args[..skip];
        let Some((first, args)) = call.args[skip..].split_first() else {
            return Ok(());
        };
        let name = name_of(&first.text);
        let of = |args| Call { args, ..*call };
        if let Some(own) = runner(&name, args) {
            let more = if name == "xargs" {
                piped.or_else(|| Some(self.in_vault(call.cwd)))
            } else {
                call.more
            };
            // What was set in front holds for the command inside too.
            let given = args[..own].iter().filter(|_| name == "env");
            let mut words: Vec<Word> = set
                .iter()
                .chain(given)
                .filter(|w| leads_git(w).is_some())
                .cloned()
                .collect();
            words.extend_from_slice(&args[own..]);
            let inner = Call { more, ..of(&words) };
            return self.run(&inner, piped, fed);
        }
        if name == "git" && set.iter().any(|w| leads_git(w).is_some()) {
            let mut words: Vec<Word> = set.iter().filter_map(leads_git).collect();
            words.extend_from_slice(args);
            return self.program(&name, &of(&words), fed);
        }
        if call.shell != Grammar::Sh
            && let Some(done) = powershell::check(self, &name, &of(args), piped)
        {
            return done;
        }
        self.program(&name, &of(args), fed)
    }

    /// Whether the file `word` names is the vault's; `whole` when a folder around the vault counts too.
    pub(super) fn reaches(&self, word: &Word, cwd: Option<&Path>, whole: bool) -> bool {
        let mut text = word.text.as_str();
        if word.open {
            // As far as it is known: `/tmp/$name` is in `/tmp`.
            let sure = text.find('$').unwrap_or(text.len());
            let Some(slash) = text[..sure].rfind(['/', '\\']) else {
                // Which file it is nobody knows: one of the folder's, as `"$f"` in a loop.
                return self.in_vault(cwd);
            };
            text = &text[..slash + 1];
        }
        // `folder/*` is all that is in the folder.
        text = text
            .strip_suffix('*')
            .filter(|t| t.is_empty() || t.ends_with(['/', '\\']))
            .unwrap_or(text);
        let path = match cwd {
            Some(cwd) => self.place.join(cwd, text),
            None if Path::new(text).is_absolute() => PathBuf::from(text),
            None => return false,
        };
        if whole && !word.open {
            self.place.touches(&path)
        } else {
            self.place.holds(&path)
        }
    }

    pub(super) fn refuse(&self, why: String) -> Held {
        if self.copy { Ok(()) } else { Err(why) }
    }

    /// Refuses when one of `files`, or of those the command is handed, is the vault's.
    pub(super) fn deletes(&self, files: &[&Word], call: &Call) -> Held {
        if call.more == Some(true) {
            return self.refuse(deleting("this command"));
        }
        match files
            .iter()
            .find(|word| !handed(word, call) && self.reaches(word, call.cwd, true))
        {
            Some(word) => self.refuse(deleting(&word.text)),
            None => Ok(()),
        }
    }

    pub(super) fn more_written(&self, call: &Call) -> Held {
        if call.more == Some(true) {
            return self.refuse(editing("this command"));
        }
        Ok(())
    }

    pub(super) fn writes(&self, file: &Word, cwd: Option<&Path>) -> Held {
        // `-` is the screen, and Windows' `NUL` is nowhere.
        let nowhere = file.text == "-" || file.text.eq_ignore_ascii_case("nul");
        if !nowhere && self.reaches(file, cwd, false) {
            return self.refuse(editing(&file.text));
        }
        Ok(())
    }
}
