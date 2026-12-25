//! Keeping history quick over the years. Git writes each version of a file,
//! each folder and each entry as a small file of its own, and only packs them
//! together when it is told to. Here that is done while the app rests:
//!
//! 1. The small files that no pack holds yet are put together in a new pack,
//!    in Kasten's cache, without keeping anybody from writing.
//! 2. Every one of them is read back from that pack.
//! 3. The pack is moved into `.git`, its list last, since git looks for that.
//! 4. The small files a pack in `.git` holds go, a few at a time.
//!
//! It can stop anywhere: until a step is done nothing of the one before it is
//! gone, so every version is there at least once, and the next run goes on.

use std::collections::HashSet;
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

use git2::{Odb, Oid};

use super::History;
use crate::error::{Error, Result};

/// So many small files make a pack worth it. Fewer slow nothing down, and a
/// pack for each handful would.
const WORTH_IT: usize = 5_000;
/// The most that go in one pack, so that one run stays short.
const MOST: usize = 50_000;
/// How many small files go at a time, with the write lock held.
const AT_ONCE: usize = 500;

/// How the name of the folder a pack is made in starts.
const WORK: &str = "pack-";

/// What a run did.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Packed {
    /// Objects put into a new pack.
    pub packed: usize,
    /// Small files that went, their contents being in a pack.
    pub cleared: usize,
}

/// A pack that was read back whole, still in the cache.
struct Made {
    work: PathBuf,
    /// Without its ending: `.pack` holds the objects and `.idx` the list.
    pack: PathBuf,
}

impl Drop for Made {
    fn drop(&mut self) {
        // Only the folder this run made in the cache.
        let _ = fs::remove_dir_all(&self.work);
    }
}

/// The small files under `objects`, with the object each holds.
fn small_files(objects: &Path) -> Vec<(Oid, PathBuf)> {
    let mut out = Vec::new();
    for number in 0..=255_u8 {
        let first = format!("{number:02x}");
        let dir = objects.join(&first);
        for entry in fs::read_dir(&dir).into_iter().flatten().flatten() {
            if let Some(rest) = entry.file_name().to_str().filter(|name| name.len() == 38)
                && let Ok(id) = Oid::from_str(&format!("{first}{rest}"))
            {
                out.push((id, dir.join(rest)));
            }
        }
    }
    out
}

/// The objects a pack's list names: after eight bytes that tell its kind and
/// a count for each first byte come the ids, twenty bytes each.
fn listed_in(index: &Path) -> io::Result<Vec<Oid>> {
    const COUNTS: usize = 8;
    const IDS: usize = COUNTS + 256 * 4;
    let bytes = fs::read(index)?;
    let wrong = || io::Error::new(io::ErrorKind::InvalidData, "not a pack's list");
    if !bytes.starts_with(b"\xfftOc\0\0\0\x02") {
        return Err(wrong());
    }
    let count = bytes
        .get(IDS - 4..IDS)
        .and_then(|last| last.try_into().ok())
        .map(u32::from_be_bytes)
        .ok_or_else(wrong)? as usize;
    let ids = bytes.get(IDS..IDS + count * 20).ok_or_else(wrong)?;
    ids.as_chunks::<20>()
        .0
        .iter()
        .map(|id| Oid::from_bytes(id).map_err(|_| wrong()))
        .collect()
}

/// Runs a step with the vault's write lock.
type Locked<'a> = &'a dyn Fn(&mut dyn FnMut() -> Result<()>) -> Result<()>;

/// Every object the packs in `objects` hold.
fn in_packs(objects: &Path) -> HashSet<Oid> {
    fs::read_dir(objects.join("pack"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "idx"))
        .filter(|path| path.with_extension("pack").is_file())
        .filter_map(|path| listed_in(&path).ok())
        .flatten()
        .collect()
}

/// Removes a small file whose contents are in a pack.
fn clear(file: &Path) -> bool {
    if fs::remove_file(file).is_ok() {
        return true;
    }
    // Git marks them read-only, which Windows takes as "not to be removed".
    let Ok(meta) = fs::metadata(file) else {
        return false;
    };
    let mut rights = meta.permissions();
    #[expect(
        clippy::permissions_set_readonly_false,
        reason = "the file goes a moment later"
    )]
    rights.set_readonly(false);
    fs::set_permissions(file, rights).is_ok() && fs::remove_file(file).is_ok()
}

fn stopped() -> Error {
    Error::Git("Packing the history was stopped".to_owned())
}

impl History {
    fn objects(&self) -> PathBuf {
        self.root.join(".git/objects")
    }

    /// About how many small files there are, from an eighth of the folders:
    /// objects spread over them evenly.
    fn small_files_about(&self) -> usize {
        let objects = self.objects();
        (0..=255_u8)
            .step_by(8)
            .map(|number| {
                fs::read_dir(objects.join(format!("{number:02x}"))).map_or(0, Iterator::count)
            })
            .sum::<usize>()
            * 8
    }

    /// Whether a run would find enough to do.
    pub(crate) fn worth_packing(&self) -> bool {
        self.small_files_about() >= WORTH_IT
    }

    /// Packs what lies loose. `locked` runs a step with the vault's write
    /// lock; `stop` is asked often, and ends the run where it is.
    pub(crate) fn pack(
        &self,
        locked: Locked<'_>,
        stop: &dyn Fn() -> bool,
    ) -> Result<Packed> {
        super::folder::has_git_folder(&self.root)?;
        self.clear_unfinished();
        let mut done = Packed::default();
        let held = in_packs(&self.objects());
        let mut new: Vec<Oid> = small_files(&self.objects())
            .into_iter()
            .map(|(id, _)| id)
            .filter(|id| !held.contains(id))
            .collect();
        new.truncate(MOST);
        if !new.is_empty() {
            let (made, count) = self.make_pack(&new, stop)?;
            locked(&mut || self.place(&made))?;
            done.packed = count;
        }
        done.cleared = self.clear_small_files(locked, stop)?;
        Ok(done)
    }

    /// Folders of runs that were stopped, in the cache.
    fn clear_unfinished(&self) {
        let cache = self.root.join(".kasten/cache");
        for entry in fs::read_dir(&cache).into_iter().flatten().flatten() {
            let named = entry.file_name().to_string_lossy().starts_with(WORK);
            if named && entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                let _ = fs::remove_dir_all(entry.path());
            }
        }
    }

    /// Makes a pack of `ids` in the cache and reads every one back from it.
    /// One that is damaged where it lies is left out, and stays there.
    fn make_pack(&self, ids: &[Oid], stop: &dyn Fn() -> bool) -> Result<(Made, usize)> {
        let name = format!("{WORK}{}", crate::ulid_at(crate::Instant::now().millis));
        let work = self.root.join(".kasten/cache").join(name);
        crate::local_paths::check(&work)?;
        let folder = work.join("pack");
        fs::create_dir_all(&folder)?;
        let mut made = Made {
            work,
            pack: PathBuf::new(),
        };
        // A handle of its own: the shared one stays free for commits.
        let repo = self.own_repo()?;
        let odb = repo.odb()?;
        let mut builder = repo.packbuilder()?;
        // One thread, so that the rest of the computer notices nothing.
        builder.set_threads(1);
        let mut sound = Vec::with_capacity(ids.len());
        for id in ids {
            if stop() {
                return Err(stopped());
            }
            if odb.read(*id).is_ok() {
                builder.insert_object(*id, None)?;
                sound.push(*id);
            }
        }
        if sound.is_empty() {
            return Err(Error::Git("There is nothing to pack".to_owned()));
        }
        builder.set_progress_callback(|_, _, _| !stop())?;
        builder.write(&folder, 0o444)?;
        for entry in fs::read_dir(&folder)? {
            let path = entry?.path();
            File::open(&path)?.sync_all()?;
            if path.extension().is_some_and(|ext| ext == "idx") {
                made.pack = path.with_extension("");
            }
        }

        let from_pack = Odb::new()?;
        from_pack.add_disk_alternate(&made.work.to_string_lossy())?;
        for id in &sound {
            if stop() {
                return Err(stopped());
            }
            let object = from_pack.read(*id)?;
            if Oid::hash_object(object.kind(), object.data())? != *id {
                return Err(Error::Git(format!("{id} was not packed whole")));
            }
        }
        Ok((made, sound.len()))
    }

    /// Moves a pack into the repository. For the holder of the write lock.
    fn place(&self, made: &Made) -> Result<()> {
        if let Some(lock) = self.held_by_readonly() {
            return Err(History::busy_error(&lock));
        }
        let folder = self.objects().join("pack");
        fs::create_dir_all(&folder)?;
        let Some(name) = made.pack.file_name() else {
            return Err(Error::Git("The new pack has no name".to_owned()));
        };
        let to = folder.join(name);
        for ending in ["pack", "idx"] {
            crate::in_use::rename(
                &made.pack.with_extension(ending),
                &to.with_extension(ending),
            )?;
        }
        // The move itself has to be on the disk before anything goes. Where a
        // folder cannot be opened (Windows) the file system sees to that.
        if let Ok(folder) = File::open(&folder) {
            let _ = folder.sync_all();
        }
        self.repo().odb()?.refresh()?;
        Ok(())
    }

    /// Removes the small files whose contents a pack holds, as `git
    /// prune-packed` does.
    fn clear_small_files(
        &self,
        locked: Locked<'_>,
        stop: &dyn Fn() -> bool,
    ) -> Result<usize> {
        let held = in_packs(&self.objects());
        let doubled: Vec<PathBuf> = small_files(&self.objects())
            .into_iter()
            .filter(|(id, _)| held.contains(id))
            .map(|(_, file)| file)
            .collect();
        let mut cleared = 0;
        for files in doubled.chunks(AT_ONCE) {
            if stop() {
                break;
            }
            locked(&mut || {
                if let Some(lock) = self.held_by_readonly() {
                    return Err(History::busy_error(&lock));
                }
                cleared += files.iter().filter(|file| clear(file)).count();
                Ok(())
            })?;
        }
        Ok(cleared)
    }
}
