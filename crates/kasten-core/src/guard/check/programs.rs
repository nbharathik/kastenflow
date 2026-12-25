//! What single programs do to files: the ones that delete, write, move, or run
//! another command.

use std::path::Path;

use super::commands::{Call, Checker};
use super::git::{self, Harm};
use super::split::{Grammar, Word};
use super::words::{handed, is_script, line, plain, value_of};
use super::{Held, deleting, editing, rewriting};

impl Checker<'_> {
    /// Checks the program `name`; `fed` is the text it is given in place.
    pub(super) fn program(&self, name: &str, call: &Call, fed: Option<&str>) -> Held {
        let args = call.args;
        let again = |text: &str, shell| self.line(text, shell, call.cwd, call.more, call.deep + 1);
        match name {
            "bash" | "sh" | "zsh" | "dash" | "ksh" | "fish" => {
                let given = args.iter().position(|w| {
                    w.text.starts_with('-') && !w.text.starts_with("--") && w.text.ends_with('c')
                });
                match given
                    .and_then(|at| args.get(at + 1))
                    .map(|w| w.text.as_str())
                    .or(fed)
                {
                    Some(script) => again(script, Grammar::Sh),
                    None => Ok(()),
                }
            }
            "eval" => again(&line(args), Grammar::Sh),
            "pwsh" | "powershell" => {
                let given = args.iter().position(|w| {
                    let option = w.text.to_lowercase();
                    option.len() > 1 && "-command".starts_with(&option)
                });
                match given {
                    Some(at) => again(&line(&args[at + 1..]), Grammar::PowerShell),
                    None => Ok(()),
                }
            }
            "cmd" => {
                let given = args.iter().position(|w| {
                    matches!(w.text.to_lowercase().as_str(), "/c" | "/k" | "//c" | "//k")
                });
                match given {
                    Some(at) => again(&line(&args[at + 1..]), Grammar::Cmd),
                    None => Ok(()),
                }
            }
            "git" => self.git(call),
            "find" => self.find(call),
            "apply_patch" | "applypatch" => {
                let given = args.first().map(|w| w.text.as_str()).or(fed);
                self.patch(given.unwrap_or_default(), call.cwd)
            }
            "rm" | "rmdir" | "unlink" | "srm" => self.deletes(&plain(args, &[]), call),
            "shred" => self.deletes(&plain(args, &["-n", "-s"]), call),
            _ => self.writer(name, call),
        }
    }

    /// Programs that write files.
    fn writer(&self, name: &str, call: &Call) -> Held {
        let args = call.args;
        let in_place = |letter: char| {
            args.iter().any(|w| {
                let word = w.text.as_str();
                word.starts_with("--in-place")
                    || (word.starts_with('-') && !word.starts_with("--") && word.contains(letter))
            })
        };
        let files: Vec<&Word> = match name {
            "tee" => plain(args, &[]),
            "touch" => plain(args, &["-d", "-r", "-t"]),
            "truncate" => plain(args, &["-s", "-r"]),
            "sed" | "gsed" | "perl" if in_place('i') => {
                let given = args
                    .iter()
                    .any(|w| matches!(w.text.as_str(), "-f" | "--file") || is_script(&w.text));
                let valued: Vec<&str> = args
                    .iter()
                    .map(|w| w.text.as_str())
                    .filter(|w| is_script(w) || *w == "-f")
                    .collect();
                let mut files = plain(args, &valued);
                // Without -e, the first word is what to do, not a file.
                if !given && !files.is_empty() {
                    files.remove(0);
                }
                files
            }
            "mv" => {
                let all = plain(args, &["-t", "-S", "--target-directory"]);
                if let Some((_, sources)) = all.split_last() {
                    self.deletes(sources, call)?;
                }
                return self.copies(call, all);
            }
            "cp" | "ln" | "install" | "rsync" => {
                let valued = ["-t", "-S", "--target-directory", "-m", "-o", "-g", "-e"];
                return self.copies(call, plain(args, &valued));
            }
            "dd" => {
                let to = value_of(args, &["of"]);
                return to.map_or(Ok(()), |file| self.writes(&file, call.cwd));
            }
            "curl" | "pandoc" | "sort" => {
                let to = value_of(args, &["-o", "--output"]);
                return to.map_or(Ok(()), |file| self.writes(&file, call.cwd));
            }
            "wget" => {
                let to = value_of(args, &["-O", "--output-document"]);
                return to.map_or(Ok(()), |file| self.writes(&file, call.cwd));
            }
            _ => return Ok(()),
        };
        self.more_written(call)?;
        files
            .iter()
            .filter(|word| !handed(word, call))
            .try_for_each(|file| self.writes(file, call.cwd))
    }

    fn copies(&self, call: &Call, all: Vec<&Word>) -> Held {
        let into = value_of(call.args, &["-t", "--target-directory"]);
        match into
            .as_ref()
            .or(all.last().copied().filter(|_| all.len() > 1))
        {
            // `host:folder` is on another computer.
            Some(to) if to.text.find(':').is_some_and(|at| at > 1) => Ok(()),
            Some(to) => self.writes(to, call.cwd),
            None => Ok(()),
        }
    }

    fn find(&self, call: &Call) -> Held {
        let args = call.args;
        let from: Vec<&Word> = args
            .iter()
            .take_while(|w| !w.text.starts_with(['-', '(', '!']))
            .collect();
        let ours = if from.is_empty() {
            self.in_vault(call.cwd)
        } else {
            from.iter().any(|w| self.reaches(w, call.cwd, true))
        };
        if ours && args.iter().any(|w| w.text == "-delete") {
            return self.refuse(deleting("find -delete"));
        }
        for (at, word) in args.iter().enumerate() {
            if !matches!(word.text.as_str(), "-exec" | "-execdir" | "-ok" | "-okdir") {
                continue;
            }
            let words = &args[at + 1..];
            let end = words
                .iter()
                .position(|w| matches!(w.text.as_str(), ";" | "+"));
            let inner = Call {
                args: &words[..end.unwrap_or(words.len())],
                more: Some(ours),
                ..*call
            };
            self.run(&inner, None, None)?;
        }
        Ok(())
    }

    fn git(&self, call: &Call) -> Held {
        let words: Vec<&str> = call.args.iter().map(|w| w.text.as_str()).collect();
        let Some(git) = git::read(&words) else {
            return Ok(());
        };
        let Some(harm) = git.harm() else {
            return Ok(());
        };
        // Another repository is not the vault's: only one that is surely elsewhere passes.
        let ours = match (git.folders.as_slice(), call.cwd) {
            ([], Some(cwd)) => self.place.holds(cwd),
            ([], None) => true,
            (folders, cwd) => folders.iter().any(|folder| {
                folder.contains('$')
                    || match cwd {
                        Some(cwd) => self.place.holds(&self.place.join(cwd, folder)),
                        None => {
                            !Path::new(folder).is_absolute() || self.place.holds(Path::new(folder))
                        }
                    }
            }),
        };
        let shown = format!("git {}", git.command);
        match harm {
            _ if !ours => Ok(()),
            Harm::History => Err(rewriting(&shown)),
            Harm::Files => self.refuse(editing(&shown)),
        }
    }

    /// A patch in the form `*** Update File: path`.
    pub(super) fn patch(&self, patch: &str, cwd: Option<&Path>) -> Held {
        for line in patch.lines() {
            let named = ["Add File: ", "Update File: ", "Delete File: ", "Move to: "]
                .iter()
                .find_map(|what| line.trim_start().strip_prefix("*** ")?.strip_prefix(what));
            if let Some(path) = named {
                let word = Word {
                    text: path.trim().to_owned(),
                    open: false,
                };
                self.writes(&word, cwd)?;
            }
        }
        Ok(())
    }
}
