//! Tables kept as files in `assets/`: CSV, and the same with tabs. The
//! picture calls refuse them; an animation can be given one as its numbers.

use std::fs;
use std::io::ErrorKind;

use super::Kasten;
use super::asset_files::{ASSETS, millis, walk};
use crate::assets::TableFile;
use crate::error::{Error, Result};

const ENDINGS: [&str; 2] = [".csv", ".tsv"];

/// The largest table read: a program is given it whole, as text.
const MAX_BYTES: u64 = 5_000_000;

fn is_table(path: &str) -> bool {
    let path = path.to_ascii_lowercase();
    ENDINGS.iter().any(|ending| path.ends_with(ending))
}

impl Kasten {
    /// The CSV files in `assets/`, the last changed first.
    pub fn asset_tables(&self) -> Vec<TableFile> {
        let mut out: Vec<_> = walk(&self.vault)
            .into_iter()
            .filter(|found| is_table(&found.rel))
            .map(|found| TableFile {
                modified: millis(&found.meta),
                bytes: found.meta.len(),
                path: found.rel,
            })
            .collect();
        out.sort_by(|a, b| {
            b.modified
                .cmp(&a.modified)
                .then_with(|| a.path.cmp(&b.path))
        });
        out
    }

    /// The text of a CSV file in `assets/`, never through a link. One that is
    /// not UTF-8 is read as the Western letters older spreadsheets write.
    pub fn asset_table(&self, path: &str) -> Result<String> {
        let hidden = path.split('/').any(|part| part.starts_with('.'));
        if !path.starts_with(&format!("{ASSETS}/")) || hidden || !is_table(path) {
            return Err(Error::InvalidPath(path.to_owned()));
        }
        let file = self.vault.file_of(path, &[""])?;
        let missing = || Error::NotFound(path.to_owned());
        let meta = match fs::metadata(&file) {
            Ok(meta) if meta.is_file() => meta,
            Ok(_) => return Err(missing()),
            Err(err) if err.kind() == ErrorKind::NotFound => return Err(missing()),
            Err(err) => return Err(err.into()),
        };
        if meta.len() > MAX_BYTES {
            return Err(Error::Invalid(format!("{path} is too large to read")));
        }
        let text = String::from_utf8(fs::read(&file)?)
            .unwrap_or_else(|err| err.as_bytes().iter().copied().map(char::from).collect());
        Ok(text.strip_prefix('\u{feff}').unwrap_or(&text).to_owned())
    }
}
