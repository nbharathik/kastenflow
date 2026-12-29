//! PowerShell's own commands, by name and by alias, and those of the old
//! Windows prompt.

use super::Held;
use super::commands::{Call, Checker};
use super::split::{Grammar, Word};

/// Parameters that take a value which is no file to be changed.
const VALUED: [&str; 16] = [
    "-filter",
    "-include",
    "-exclude",
    "-erroraction",
    "-ea",
    "-warningaction",
    "-encoding",
    "-value",
    "-width",
    "-inputobject",
    "-itemtype",
    "-type",
    "-delimiter",
    "-stream",
    "-credential",
    "-uri",
];

#[derive(Default)]
struct Named {
    /// Files by position, or as `-Path`.
    files: Vec<Word>,
    /// `-Destination`, `-NewName`, `-OutFile`.
    to: Vec<Word>,
}

/// `a,b` is two files.
fn each(word: &Word) -> impl Iterator<Item = Word> + '_ {
    word.text
        .split(',')
        .filter(|part| !part.trim().is_empty())
        .map(|part| Word {
            text: part.trim().to_owned(),
            open: word.open,
        })
}

fn read(call: &Call) -> Named {
    let mut out = Named::default();
    let mut args = call.args.iter();
    while let Some(word) = args.next() {
        let name = word.text.to_lowercase();
        if call.shell == Grammar::Cmd && name.starts_with('/') && name.len() <= 3 {
            continue;
        }
        match name.as_str() {
            "-path" | "-literalpath" | "-filepath" | "-lp" | "-pspath" => {
                out.files.extend(args.next().iter().flat_map(|w| each(w)));
            }
            "-destination" | "-destinationpath" | "-newname" | "-outfile" => {
                out.to.extend(args.next().iter().flat_map(|w| each(w)));
            }
            name if VALUED.contains(&name) => {
                args.next();
            }
            name if name.starts_with('-') => {}
            _ => out.files.extend(each(word)),
        }
    }
    out
}

/// Checks a command of PowerShell's own; None when `name` is none of them.
pub(super) fn check(
    checker: &Checker,
    name: &str,
    call: &Call,
    piped: Option<bool>,
) -> Option<Held> {
    let named = || read(call);
    let write = |files: &[Word]| {
        files
            .iter()
            .try_for_each(|file| checker.writes(file, call.cwd))
    };
    Some(match name {
        "remove-item" | "ri" | "rm" | "rmdir" | "rd" | "del" | "erase" | "clear-content"
        | "clc" => {
            let files = named().files;
            // Without a name, it takes away what the pipe hands it.
            let more = if files.is_empty() { piped } else { call.more };
            let files: Vec<&Word> = files.iter().collect();
            checker.deletes(&files, &Call { more, ..*call })
        }
        "set-content" | "add-content" | "ac" | "out-file" | "new-item" | "ni" | "tee-object"
        | "tee" | "export-csv" | "epcsv" | "sc" => {
            let files = named().files;
            write(&files[..files.len().min(1)])
        }
        "move-item" | "mi" | "move" | "mv" | "rename-item" | "rni" | "ren" | "rename"
        | "copy-item" | "ci" | "cpi" | "copy" | "cp" => {
            let named = named();
            let split = if named.to.is_empty() && named.files.len() > 1 {
                named.files.len() - 1
            } else {
                named.files.len()
            };
            let (from, to) = named.files.split_at(split);
            let moves = !matches!(name, "copy-item" | "ci" | "cpi" | "copy" | "cp");
            // A new name is beside the old one, so where the old one is says it.
            let renames = name.starts_with("ren") || name == "rni";
            let from: Vec<&Word> = from.iter().collect();
            let taken = if moves {
                checker.deletes(&from, call)
            } else {
                Ok(())
            };
            taken.and_then(|()| {
                if renames {
                    return Ok(());
                }
                write(to)?;
                write(&named.to)
            })
        }
        "expand-archive" => {
            let named = named();
            let to = named.to.into_iter().chain(named.files.into_iter().skip(1));
            checker.unpacks(true, to.into_iter().next(), name, call)
        }
        "robocopy" => write(named().files.get(1..2).unwrap_or_default()),
        "invoke-webrequest" | "iwr" | "invoke-restmethod" | "irm" => write(&named().to),
        _ => return None,
    })
}
