//! What single programs do to files: the ones that delete, write, move, or run
//! another command.

use std::path::Path;

use super::commands::{Call, Checker};
use super::git::{self, Harm};
use super::split::{Grammar, Word};
use super::words::{handed, is_script, line, plain, short_value, value_of};
use super::{Held, deleting, editing, rewriting};

/// The folder `mv`, `cp`, `ln` and `install` put everything into, when it is named first.
fn into(args: &[Word]) -> Option<Word> {
    short_value(args, 't', "Smog").or_else(|| value_of(args, &["--target-directory"]))
}

/// The script behind PowerShell's `-EncodedCommand`: base64 of UTF-16.
fn decoded(text: &str) -> Option<String> {
    let (mut bytes, mut held, mut bits) = (Vec::new(), 0u32, 0);
    for c in text.bytes().filter(|c| *c != b'=') {
        let six = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        held = (held << 6 | u32::from(six)) & 0xffff;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            bytes.push((held >> bits & 0xff) as u8);
        }
    }
    let wide: Vec<u16> = bytes
        .as_chunks::<2>()
        .0
        .iter()
        .map(|two| u16::from_le_bytes(*two))
        .collect();
    Some(String::from_utf16_lossy(&wide))
}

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
            "iex" | "invoke-expression" if call.shell == Grammar::PowerShell => {
                let given = line(args);
                let text = if args.is_empty() {
                    fed.unwrap_or_default()
                } else {
                    &given
                };
                again(text, Grammar::PowerShell)
            }
            "pwsh" | "powershell" => {
                let encoded = args.iter().position(|w| {
                    let option = w.text.to_lowercase();
                    option == "-ec" || (option.len() > 1 && "-encodedcommand".starts_with(&option))
                });
                if let Some(script) = encoded.and_then(|at| decoded(&args.get(at + 1)?.text)) {
                    return again(&script, Grammar::PowerShell);
                }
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
            "gio" if args.first().is_some_and(|w| w.text == "trash") => {
                self.deletes(&plain(&args[1..], &[]), call)
            }
            "trash" | "trash-put" => self.deletes(&plain(args, &[]), call),
            "patch" => self.patches(call),
            "tar" | "bsdtar" | "gtar" => {
                let first = args.first().map(|w| w.text.as_str()).unwrap_or_default();
                let takes_out = |w: &str| {
                    !w.starts_with("--") && w.chars().take_while(|c| *c != 'f').any(|c| c == 'x')
                };
                let out = takes_out(first)
                    || args.iter().any(|w| {
                        let word = w.text.as_str();
                        matches!(word, "--extract" | "--get")
                            || (word.starts_with('-') && takes_out(word))
                    });
                let shown = args
                    .iter()
                    .any(|w| w.text == "--to-stdout" || w.text == "-O");
                let to = value_of(args, &["-C", "--directory"]);
                self.unpacks(out && !shown, to, name, call)
            }
            "unzip" => {
                let looks = args.iter().any(|w| {
                    w.text.starts_with('-') && w.text.contains(['l', 't', 'p', 'v', 'Z', 'z'])
                });
                let to = short_value(args, 'd', "xP");
                self.unpacks(!looks, to, name, call)
            }
            _ => self.writer(name, call),
        }
    }

    /// A program that puts files into the folder `to`, or where it runs.
    pub(super) fn unpacks(&self, does: bool, to: Option<Word>, name: &str, call: &Call) -> Held {
        match to {
            _ if !does => Ok(()),
            Some(to) => self.writes(&to, call.cwd),
            None if self.in_vault(call.cwd) => self.refuse(editing(name)),
            None => Ok(()),
        }
    }

    fn patches(&self, call: &Call) -> Held {
        let args = call.args;
        let does = !args
            .iter()
            .any(|w| matches!(w.text.as_str(), "--dry-run" | "-C" | "--check"));
        let to = value_of(args, &["-o", "--output"])
            .or_else(|| {
                plain(
                    args,
                    &["-i", "-d", "-p", "-D", "-B", "-F", "-r", "-V", "-z"],
                )
                .first()
                .map(|w| (*w).clone())
            })
            .or_else(|| value_of(args, &["-d", "--directory"]));
        self.unpacks(does, to, "patch", call)
    }

    /// Programs that write files.
    fn writer(&self, name: &str, call: &Call) -> Held {
        let args = call.args;
        // Behind some letters the rest of a word is their value, as in `-MList::Util`.
        let taking = if name.ends_with("sed") {
            "ef"
        } else {
            "MmIreECF"
        };
        let in_place = || {
            args.iter().any(|w| {
                let word = w.text.as_str();
                word.starts_with("--in-place")
                    || (word.starts_with('-')
                        && !word.starts_with("--")
                        && word
                            .chars()
                            .take_while(|c| !taking.contains(*c))
                            .any(|c| c == 'i'))
            })
        };
        let files: Vec<&Word> = match name {
            "tee" => plain(args, &[]),
            "touch" => plain(args, &["-d", "-r", "-t"]),
            "truncate" => plain(args, &["-s", "-r"]),
            "sed" | "gsed" | "perl" | "ruby" if in_place() => {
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
                let into = into(args);
                let sources = match (&into, all.split_last()) {
                    (None, Some((_, sources))) => sources,
                    _ => &all,
                };
                self.deletes(sources, call)?;
                return self.copies(call, into, &all);
            }
            "cp" | "ln" | "install" => {
                let valued = ["-t", "-S", "--target-directory", "-m", "-o", "-g"];
                return self.copies(call, into(args), &plain(args, &valued));
            }
            "rsync" => {
                return self.copies(call, None, &plain(args, &["-e", "-f", "-B", "-T", "-M"]));
            }
            "dd" => {
                let to = value_of(args, &["of"]);
                return to.map_or(Ok(()), |file| self.writes(&file, call.cwd));
            }
            "curl" | "pandoc" | "sort" => {
                let valued = match name {
                    "curl" => "AbcCdDeEFhHKmPQrtTuUwxXyYz",
                    "sort" => "kStT",
                    _ => "frtwdMVHBAcTDL",
                };
                let to = short_value(args, 'o', valued).or_else(|| value_of(args, &["--output"]));
                return to.map_or(Ok(()), |file| self.writes(&file, call.cwd));
            }
            "wget" => {
                let to = short_value(args, 'O', "aeioBtTwQPDARIXUl")
                    .or_else(|| value_of(args, &["--output-document"]));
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

    fn copies(&self, call: &Call, into: Option<Word>, all: &[&Word]) -> Held {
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
        // A name made up on the spot can stand for any command.
        let named = words
            .windows(2)
            .any(|two| two[0] == "-c" && two[1].to_lowercase().starts_with("alias."));
        let harm = if named {
            Some(Harm::History)
        } else {
            git.harm()
        };
        let Some(harm) = harm else {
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
