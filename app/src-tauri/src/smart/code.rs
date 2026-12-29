//! One reading of a smart page's code folder: every file that may be served, its bytes and what they
//! add up to. A person's "Allow to run" is kept for a reading's `stamp`, and the frame of a page that
//! needed one is served from that same reading (`Runtime`), so what runs is what was checked: a file
//! changed between the check and the answer, or any time later, never reaches the frame.

use kasten_core::Kasten;
use kasten_core::smart::{MAX_FILE_BYTES, MAX_TOTAL_BYTES, SETTINGS_FILE, check_path};
use sha2::{Digest, Sha256};

use super::page;

/// The hash of bytes that a person's allow is kept for (SHA-256 in hex).
fn sha(bytes: &[u8]) -> String {
    hex(Sha256::digest(bytes).as_slice())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// A file as it was read.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HeldFile {
    /// Its path inside the folder.
    pub rel: String,
    sha: String,
    /// The hash the core's ops name the file by.
    pub hash: String,
    /// None when the folder holds more than one may (filled by hand), or when too much is held at
    /// once: such a file is read again and served only if it still is the file that was read.
    bytes: Option<Vec<u8>>,
}

/// The folder as it was read once.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reading {
    files: Vec<HeldFile>,
    /// All of it: what an allow is kept for.
    pub stamp: String,
    /// The same without the page's settings: it changes when the code does.
    pub code: String,
    /// What a leave for pictures from the web is kept for (`page::fingerprint`).
    pub leave: String,
}

fn add_up<'a>(files: impl Iterator<Item = &'a HeldFile>) -> String {
    let mut all = Sha256::new();
    for file in files {
        // The length first, so that two sets of files never make the same text.
        all.update((file.rel.len() as u64).to_le_bytes());
        all.update(file.rel.as_bytes());
        all.update(file.sha.as_bytes());
    }
    hex(all.finalize().as_slice())
}

/// What the files of a template add up to, for telling one that was seen here from another.
pub fn stamp_of(files: &[(String, Vec<u8>)]) -> String {
    let mut held: Vec<HeldFile> = files
        .iter()
        .map(|(rel, bytes)| HeldFile {
            rel: rel.clone(),
            sha: sha(bytes),
            hash: String::new(),
            bytes: None,
        })
        .collect();
    held.sort_by(|a, b| a.rel.cmp(&b.rel));
    add_up(held.iter())
}

impl Reading {
    /// Reads the folder of the page at `page`. A file that is there and cannot be read is an error:
    /// code that was not seen is never taken for code that was. One that is never served (an ending a
    /// folder may not hold, a file over the size) is not part of the code.
    pub fn of(kasten: &Kasten, page: &str) -> Result<Reading, String> {
        // A file replaced while the folder was listed is there the next time.
        Self::once(kasten, page).or_else(|_| Self::once(kasten, page))
    }

    fn once(kasten: &Kasten, page: &str) -> Result<Reading, String> {
        let listing = kasten.smart_read(page).map_err(|e| e.to_string())?;
        let mut files = Vec::new();
        let mut leave = Vec::new();
        let mut held = 0u64;
        for file in &listing.files {
            if check_path(&file.path).is_err() || file.size > MAX_FILE_BYTES {
                leave.push(page::leave_line(&file.path, file.size, None));
                continue;
            }
            let read = kasten
                .smart_file(page, &file.path)
                .map_err(|e| e.to_string())?;
            leave.push(page::leave_line(&file.path, file.size, Some(&read.hash)));
            held += read.bytes.len() as u64;
            files.push(HeldFile {
                rel: file.path.clone(),
                sha: sha(&read.bytes),
                hash: read.hash,
                bytes: (held <= MAX_TOTAL_BYTES).then_some(read.bytes),
            });
        }
        Ok(Reading {
            stamp: add_up(files.iter()),
            code: add_up(files.iter().filter(|f| f.rel != SETTINGS_FILE)),
            leave: page::leave_stamp(leave),
            files,
        })
    }

    pub fn is_empty(&self) -> bool {
        self.files.is_empty()
    }

    pub fn files(&self) -> &[HeldFile] {
        &self.files
    }

    /// Whether it holds this very file, by name and bytes.
    pub fn has(&self, file: &HeldFile) -> bool {
        self.files
            .iter()
            .any(|f| f.rel == file.rel && f.sha == file.sha)
    }

    /// The bytes it keeps in memory.
    pub fn kept_bytes(&self) -> usize {
        self.files
            .iter()
            .filter_map(|f| f.bytes.as_ref())
            .map(Vec::len)
            .sum()
    }

    /// The same reading with only the hashes kept.
    pub fn without_bytes(&self) -> Reading {
        let mut light = self.clone();
        for file in &mut light.files {
            file.bytes = None;
        }
        light
    }

    /// The bytes of the file at `rel` as they were read; none when there was no such file, or when it
    /// is not kept and `again` (a read of it now) no longer gives the same.
    pub fn serve(&self, rel: &str, again: impl FnOnce(&str) -> Option<Vec<u8>>) -> Option<Vec<u8>> {
        // Where the disk takes `App.js` for `app.js`, a page that relies on it goes on working.
        let any_case = cfg!(any(windows, target_os = "macos"));
        let file = self.files.iter().find(|f| f.rel == rel).or_else(|| {
            self.files
                .iter()
                .find(|f| any_case && f.rel.eq_ignore_ascii_case(rel))
        })?;
        match &file.bytes {
            Some(bytes) => Some(bytes.clone()),
            None => again(&file.rel).filter(|bytes| sha(bytes) == file.sha),
        }
    }
}
