//! The words of a command: its name, its options, and the programs that run another.

use super::commands::Call;
use super::split::Word;

/// A program's name without its folder and `.exe`.
pub(super) fn name_of(word: &str) -> String {
    let name = word
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(word)
        .to_lowercase();
    name.strip_suffix(".exe").unwrap_or(&name).to_owned()
}

pub(super) fn is_assignment(word: &str) -> bool {
    word.split_once('=').is_some_and(|(name, _)| {
        let name = name.strip_suffix('+').unwrap_or(name);
        !name.is_empty()
            && !name.starts_with(|c: char| c.is_ascii_digit())
            && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    })
}

/// The words that are not options, where the options in `valued` take the next word.
pub(super) fn plain<'a>(args: &'a [Word], valued: &[&str]) -> Vec<&'a Word> {
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(word) = args.get(at) {
        if word.text == "--" {
            out.extend(&args[at + 1..]);
            break;
        }
        if valued.contains(&word.text.as_str()) {
            at += 1;
        } else if !word.text.starts_with('-') || word.text == "-" {
            out.push(word);
        }
        at += 1;
    }
    out
}

/// What the option `names` of a command is set to: `-o x`, `--output=x`.
pub(super) fn value_of(args: &[Word], names: &[&str]) -> Option<Word> {
    let mut args = args.iter();
    while let Some(word) = args.next() {
        if names.contains(&word.text.as_str()) {
            return args.next().cloned();
        }
        if let Some((name, value)) = word.text.split_once('=')
            && names.contains(&name)
        {
            return Some(Word {
                text: value.to_owned(),
                open: word.open,
            });
        }
    }
    None
}

/// What the letter `short` of a command is set to, also at the end of a group
/// or glued to its value: `-sSLo x`, `-ox`. The letters in `valued` take the rest of a word themselves.
pub(super) fn short_value(args: &[Word], short: char, valued: &str) -> Option<Word> {
    let mut args = args.iter();
    while let Some(word) = args.next() {
        let Some(letters) = word.text.strip_prefix('-').filter(|w| !w.starts_with('-')) else {
            continue;
        };
        let Some(at) = letters.find(|c| c == short || valued.contains(c)) else {
            continue;
        };
        let rest = &letters[at..];
        let mut after = rest.chars();
        let ours = after.next() == Some(short);
        match (ours, after.as_str()) {
            (true, "") => return args.next().cloned(),
            (true, value) => {
                return Some(Word {
                    text: value.to_owned(),
                    open: word.open,
                });
            }
            (false, "") => {
                args.next();
            }
            (false, _) => {}
        }
    }
    None
}

/// The words of a command as a line again, for the shell that reads them.
pub(super) fn line(words: &[Word]) -> String {
    let quoted = |word: &Word| {
        if word.text.contains(char::is_whitespace) && words.len() > 1 {
            format!("\"{}\"", word.text)
        } else {
            word.text.clone()
        }
    };
    words.iter().map(quoted).collect::<Vec<_>>().join(" ")
}

/// How many words a program that runs another takes for itself; None when it runs none.
pub(super) fn runner(name: &str, args: &[Word]) -> Option<usize> {
    let (valued, own): (&[&str], usize) = match name {
        // Words of the shell before a command.
        "then" | "do" | "else" | "if" | "elif" | "while" | "until" | "!" | "{" | "time"
        | "builtin" | "nohup" | "setsid" => (&[], 0),
        "command"
            if args
                .first()
                .is_some_and(|w| w.text.eq_ignore_ascii_case("-v")) =>
        {
            return None;
        }
        "command" | "exec" => (&["-a"], 0),
        "sudo" | "doas" => (&["-u", "-g", "-h", "-p", "-C", "-T", "-U", "-D", "-R"], 0),
        "env" => (&["-u", "-C", "--unset", "--chdir"], 0),
        "nice" => (&["-n"], 0),
        "ionice" => (&["-c", "-n"], 0),
        "stdbuf" => (&["-i", "-o", "-e"], 0),
        "timeout" => (&["-s", "-k", "--signal", "--kill-after"], 1),
        "busybox" => (&[], 0),
        "xargs" => (
            &[
                "-I",
                "-n",
                "-P",
                "-L",
                "-d",
                "-s",
                "-a",
                "-E",
                "--max-args",
                "--max-procs",
            ],
            0,
        ),
        _ => return None,
    };
    let mut at = 0;
    while let Some(word) = args.get(at) {
        if word.text == "--" {
            at += 1;
            break;
        }
        if valued.contains(&word.text.as_str()) {
            at += 2;
        } else if word.text.starts_with('-') || (name == "env" && is_assignment(&word.text)) {
            at += 1;
        } else {
            break;
        }
    }
    Some((at + own).min(args.len()))
}

/// Whether `word` stands for the files the command is handed (`{}`).
pub(super) fn handed(word: &Word, call: &Call) -> bool {
    call.more.is_some() && word.text.contains("{}")
}

/// `-e`, also at the end of a group: `perl -pi -e`, `perl -pie`.
pub(super) fn is_script(word: &str) -> bool {
    word == "--expression"
        || (word.starts_with('-') && !word.starts_with("--") && word.ends_with('e'))
}
