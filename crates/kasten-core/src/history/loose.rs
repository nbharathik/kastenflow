//! The small files git keeps its objects in, as they lie on disk. One that
//! was cut short must never reach libgit2: it waits for the rest of the data
//! for ever, and the app with it. So whether the compressed data in a file
//! comes to its end is looked at here first, without unpacking it. What does
//! not is moved out of git's sight, and kept.

use std::fs::{self, Metadata};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use git2::Oid;

use crate::error::{Error, Result};
use crate::lock::WriteLock;

/// Where the damaged parts are kept, in `.git`.
pub(super) const KEPT: &str = "damaged-objects";

/// Its time tells when the small files were last looked through.
const LOOKED: &str = ".kasten/cache/history-looked";

/// Larger ones are not read while a vault opens.
const LARGE: u64 = 1024 * 1024;

/// The small files under `objects`, with the object each holds.
pub(super) fn small_files(objects: &Path) -> Vec<(Oid, PathBuf)> {
    listed(objects).map(|(id, file, _)| (id, file)).collect()
}

/// The same with what the folder says of each file, which costs little.
fn listed(objects: &Path) -> impl Iterator<Item = (Oid, PathBuf, Option<Metadata>)> {
    (0..=255_u8).flat_map(move |number| {
        let first = format!("{number:02x}");
        fs::read_dir(objects.join(&first))
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(move |entry| {
                let name = entry.file_name();
                let rest = name.to_str().filter(|name| name.len() == 38)?;
                let id = Oid::from_str(&format!("{first}{rest}")).ok()?;
                Some((id, entry.path(), entry.metadata().ok()))
            })
    })
}

/// The small file `id` is in, if it is in one.
fn small_file(objects: &Path, id: Oid) -> PathBuf {
    let id = id.to_string();
    let (folder, rest) = id.split_at(2);
    objects.join(folder).join(rest)
}

/// Whether the file holds less than was written. False for one that cannot
/// be read now, which says nothing about what it holds.
fn cut_short(file: &Path) -> bool {
    fs::read(file).is_ok_and(|bytes| !comes_to_its_end(&bytes))
}

/// An error when git would wait for ever for the object `id`. Asked before
/// it is read from a history that may be damaged.
pub(super) fn may_read(objects: &Path, id: Oid) -> Result<()> {
    if cut_short(&small_file(objects, id)) {
        return Err(Error::Git(format!("the file of {id} is cut short")));
    }
    Ok(())
}

/// The small files that are cut short, of those written since the last look
/// that found no more to do; `all` of them when that may have missed some.
pub(super) fn all_cut_short(root: &Path, all: bool) -> Vec<Oid> {
    look(root, all, u64::MAX).0
}

/// The same when a vault opens, which must not take long: a file so large
/// that reading it does waits for the look that comes after. Whatever reads
/// the history then finds nothing git would wait for.
pub(super) fn set_aside_at_the_start(root: &Path, lock: &WriteLock) -> Result<()> {
    let started = SystemTime::now();
    let (cut, complete) = look(root, false, LARGE);
    if !cut.is_empty() {
        lock.hold(|| cut.iter().try_for_each(|id| set_aside(root, *id)))?;
    }
    if complete {
        note_looked(root, started);
    }
    Ok(())
}

/// The files that are cut short, and whether none was too large to look at.
fn look(root: &Path, all: bool, most: u64) -> (Vec<Oid>, bool) {
    let last = fs::metadata(root.join(LOOKED)).and_then(|meta| meta.modified());
    // A little earlier, for a clock that was put right and coarse times.
    let since = last
        .ok()
        .and_then(|at| at.checked_sub(Duration::from_secs(10 * 60)))
        .filter(|_| !all);
    let mut complete = true;
    let mut cut = Vec::new();
    for (id, file, meta) in listed(&root.join(".git/objects")) {
        let written = meta.as_ref().and_then(|meta| meta.modified().ok());
        if since.is_some_and(|since| written.is_some_and(|at| at < since)) {
            continue;
        }
        if meta.is_some_and(|meta| meta.len() > most) {
            complete = false;
        } else if cut_short(&file) {
            cut.push(id);
        }
    }
    (cut, complete)
}

/// Notes that the small files written before `started` are in order.
pub(super) fn note_looked(root: &Path, started: SystemTime) {
    let file = root.join(LOOKED);
    if crate::local_paths::check(&file).is_ok() && fs::write(&file, b"").is_ok() {
        let _ = fs::File::options()
            .write(true)
            .open(&file)
            .and_then(|file| file.set_modified(started));
    }
}

/// Sets the small file of an object aside. Git writes no object it finds a
/// file for, whatever that file holds.
pub(super) fn set_aside(root: &Path, id: Oid) -> Result<()> {
    let file = small_file(&root.join(".git/objects"), id);
    if fs::symlink_metadata(&file).is_err() {
        return Ok(());
    }
    let folder = root.join(".git").join(KEPT);
    fs::create_dir_all(&folder)?;
    for number in 1.. {
        let to = match number {
            1 => folder.join(id.to_string()),
            n => folder.join(format!("{id}-{n}")),
        };
        if fs::symlink_metadata(&to).is_err() {
            crate::in_use::rename(&file, &to)?;
            break;
        }
    }
    Ok(())
}

/// Whether zlib data has its last block and the sum after it. Follows the
/// codes (RFC 1950 and 1951) and unpacks nothing.
fn comes_to_its_end(bytes: &[u8]) -> bool {
    let head = match bytes {
        [a, b, ..] => u16::from_be_bytes([*a, *b]),
        _ => return false,
    };
    let zlib = head & 0x8f20 == 0x0800 && head % 31 == 0;
    let mut bits = Bits { bytes, at: 16 };
    zlib && last_block(&mut bits).is_some() && bytes.len() >= bits.at.div_ceil(8) + 4
}

/// Reads to the end of the last block. None when the data ends before that,
/// or cannot be what zlib wrote.
fn last_block(bits: &mut Bits<'_>) -> Option<()> {
    loop {
        let last = bits.take(1)? == 1;
        match bits.take(2)? {
            0 => stored(bits)?,
            1 => {
                let (long, far) = fixed();
                coded(bits, &long, &far)?;
            }
            2 => {
                let (long, far) = described(bits)?;
                coded(bits, &long, &far)?;
            }
            _ => return None,
        }
        if last {
            return Some(());
        }
    }
}

/// The bits of the data, the lowest of each byte first.
struct Bits<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl Bits<'_> {
    /// The next sixteen bits or more, zeros after the end of the data.
    fn ahead(&self) -> usize {
        let at = self.at / 8;
        let byte = |more: usize| self.bytes.get(at + more).copied().unwrap_or(0);
        u32::from_le_bytes([byte(0), byte(1), byte(2), byte(3)]) as usize >> (self.at % 8)
    }

    fn pass(&mut self, count: usize) -> Option<()> {
        self.at += count;
        (self.at <= self.bytes.len() * 8).then_some(())
    }

    /// At most sixteen bits.
    fn take(&mut self, count: usize) -> Option<usize> {
        let out = self.ahead() & ((1 << count) - 1);
        self.pass(count)?;
        Some(out)
    }
}

/// A set of codes, by how many there are of each length and the symbols in
/// the order of their codes.
struct Codes {
    count: [usize; 16],
    symbols: Vec<usize>,
}

impl Codes {
    fn new(lengths: &[usize]) -> Self {
        let mut count = [0; 16];
        lengths.iter().for_each(|length| count[*length] += 1);
        count[0] = 0;
        let symbols = (1..16)
            .flat_map(|length| {
                let of_it = move |(_, held): &(usize, &usize)| **held == length;
                lengths.iter().enumerate().filter(of_it).map(|(at, _)| at)
            })
            .collect();
        Self { count, symbols }
    }

    fn next(&self, bits: &mut Bits<'_>) -> Option<usize> {
        let ahead = bits.ahead();
        let (mut code, mut first, mut index) = (0, 0, 0);
        for (passed, count) in self.count[1..].iter().enumerate() {
            code |= ahead >> passed & 1;
            if code < first + count {
                bits.pass(passed + 1)?;
                return self.symbols.get(index + code - first).copied();
            }
            index += count;
            first = (first + count) << 1;
            code <<= 1;
        }
        None
    }
}

fn stored(bits: &mut Bits<'_>) -> Option<()> {
    bits.at = bits.at.next_multiple_of(8);
    let length = bits.take(16)?;
    if length ^ bits.take(16)? != 0xffff {
        return None;
    }
    bits.at += length * 8;
    (bits.at <= bits.bytes.len() * 8).then_some(())
}

fn fixed() -> (Codes, Codes) {
    let mut lengths = [8; 288];
    lengths[144..256].fill(9);
    lengths[256..280].fill(7);
    (Codes::new(&lengths), Codes::new(&[5; 30]))
}

/// The codes a block brings with it.
fn described(bits: &mut Bits<'_>) -> Option<(Codes, Codes)> {
    const ORDER: [usize; 19] = [
        16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15,
    ];
    let long = bits.take(5)? + 257;
    let far = bits.take(5)? + 1;
    let given = bits.take(4)? + 4;
    let mut lengths = [0; 19];
    for at in &ORDER[..given] {
        lengths[*at] = bits.take(3)?;
    }
    let codes = Codes::new(&lengths);
    let mut lengths = Vec::with_capacity(long + far);
    while lengths.len() < long + far {
        let (length, times) = match codes.next(bits)? {
            16 => (*lengths.last()?, 3 + bits.take(2)?),
            17 => (0, 3 + bits.take(3)?),
            18 => (0, 11 + bits.take(7)?),
            length => (length, 1),
        };
        lengths.extend(std::iter::repeat_n(length, times));
    }
    (lengths.len() == long + far)
        .then(|| (Codes::new(&lengths[..long]), Codes::new(&lengths[long..])))
}

/// Reads a block to the code that ends it.
fn coded(bits: &mut Bits<'_>, long: &Codes, far: &Codes) -> Option<()> {
    loop {
        // How many more bits tell how long a repeat is, and from how far.
        let more = match long.next(bits)? {
            0..256 => continue,
            256 => return Some(()),
            257..265 | 285 => 0,
            symbol @ 265..285 => (symbol - 261) / 4,
            _ => return None,
        };
        bits.take(more)?;
        let more = match far.next(bits)? {
            0..4 => 0,
            symbol @ 4..30 => symbol / 2 - 1,
            _ => return None,
        };
        bits.take(more)?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What git itself writes for `text`, at the level it is told.
    fn written(text: &[u8], level: i32) -> Vec<u8> {
        let dir = std::env::temp_dir().join(format!("kasten-loose-{}", crate::ulid_at(1)));
        let repo = git2::Repository::init(&dir).unwrap();
        let mut config = repo.config().unwrap();
        config.set_i32("core.looseCompression", level).unwrap();
        drop((config, repo));
        let repo = git2::Repository::open(&dir).unwrap();
        let id = repo.blob(text).unwrap();
        let bytes = fs::read(small_file(&dir.join(".git/objects"), id)).unwrap();
        fs::remove_dir_all(&dir).unwrap();
        bytes
    }

    #[test]
    fn tells_a_file_that_was_cut_short_from_a_whole_one_wherever_it_was_cut() {
        let words: String = (0..4000_u64)
            .map(|n| format!("{} word{} ", n * n % 7919, n % 13))
            .collect();
        let noise: Vec<u8> = (0..70_000_u32)
            .map(|n| (n.wrapping_mul(2_654_435_761) >> 13) as u8)
            .collect();
        for text in [b"".as_slice(), b"One\n", words.as_bytes(), &noise] {
            let bytes = written(text, 1);
            assert!(comes_to_its_end(&bytes), "{} bytes", text.len());
            let step = (bytes.len() / 400).max(1);
            for keep in (0..bytes.len()).step_by(step).chain([bytes.len() - 1]) {
                assert!(
                    !comes_to_its_end(&bytes[..keep]),
                    "{keep} of {}",
                    bytes.len()
                );
            }
        }
        assert!(!comes_to_its_end(&[0; 64]));
    }
}
