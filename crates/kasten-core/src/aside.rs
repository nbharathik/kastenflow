//! A settings file that does not read is still somebody's settings: a hand
//! edit gone wrong, half a file after a crash, or one a newer version wrote.
//! Before a new one is written in its place, what it holds is kept beside it
//! under another name, so it can be put right or copied from.

use std::ffi::OsStr;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// Keeps `bytes`, what `file` holds, in a file of their own beside it and
/// returns its path: `config.unreadable.yaml` for `config.yaml`, with a number
/// when that is taken. Nothing that is there is replaced, and the same bytes
/// are kept once.
pub fn keep_aside(file: &Path, bytes: &[u8]) -> io::Result<PathBuf> {
    let text = |part: Option<&OsStr>| part.map(|p| p.to_string_lossy().into_owned());
    let stem = text(file.file_stem()).unwrap_or_default();
    let ext = text(file.extension()).map_or_else(String::new, |ext| format!(".{ext}"));
    let mut number = 1;
    loop {
        let name = match number {
            1 => format!("{stem}.unreadable{ext}"),
            n => format!("{stem}.unreadable-{n}{ext}"),
        };
        let copy = file.with_file_name(name);
        // Only a name that is free. `file` itself stays until the new one
        // takes its place, so a copy cut short loses nothing.
        match OpenOptions::new().write(true).create_new(true).open(&copy) {
            Ok(mut out) => {
                out.write_all(bytes)?;
                out.sync_all()?;
                return Ok(copy);
            }
            Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
                if fs::read(&copy).is_ok_and(|kept| kept == bytes) {
                    return Ok(copy);
                }
                number += 1;
            }
            Err(err) => return Err(err),
        }
    }
}
