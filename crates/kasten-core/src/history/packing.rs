//! Keeping history quick over the years. Git writes each version of a file,
//! each folder and each entry as a small file of its own, and only packs them
//! together when it is told to. Here that is done while the app rests:
//!
//! 1. The small files that no pack holds yet are put together in a new pack,
//!    in Kasten's cache, without keeping anybody from writing.
//! 2. Every one of them is read back from that pack.
//! 3. The pack is moved into `.git`, its list last, since git looks for that.
//! 4. Every version a pack in `.git` lists is read back from that pack.
//! 5. The small files such a pack holds go, a few at a time.
//!
//! It can stop anywhere: until a step is done nothing of the one before it is
//! gone, so every version is there at least once, and the next run goes on.
//! A pack an earlier run left there may have been damaged since: one that
//! does not read back whole counts for nothing. It is set aside when all it
//! lists is there without it, and what it was to hold is packed again.

use std::collections::HashSet;
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

use git2::{Odb, Oid};

use super::History;
use super::loose::{may_read, small_files};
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
        remove_work(&self.work);
    }
}

/// Removes a folder a run made in the cache, with the packs in it. Some
/// systems remove no file that is marked read-only, as those are.
fn remove_work(work: &Path) {
    for entry in fs::read_dir(work.join("pack"))
        .into_iter()
        .flatten()
        .flatten()
    {
        clear(&entry.path());
    }
    let _ = fs::remove_dir_all(work);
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

/// The packs in `objects`, each by its path without an ending and with the
/// objects it lists.
fn packs(objects: &Path) -> Vec<(PathBuf, Vec<Oid>)> {
    fs::read_dir(objects.join("pack"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "idx"))
        .filter(|path| path.with_extension("pack").is_file())
        .filter_map(|path| Some((path.with_extension(""), listed_in(&path).ok()?)))
        .collect()
}

/// Whether each of `ids` reads back whole from the packs in `folder`, which
/// has nothing else. An error only when it was stopped.
fn read_back(folder: &Path, ids: &[Oid], stop: &dyn Fn() -> bool) -> Result<bool> {
    let packed = Odb::new()?;
    packed.add_disk_alternate(&folder.to_string_lossy())?;
    for id in ids {
        if stop() {
            return Err(stopped());
        }
        let whole = packed
            .read(*id)
            .and_then(|object| Oid::hash_object(object.kind(), object.data()))
            .is_ok_and(|held| held == *id);
        if !whole {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Removes a file that is not needed: a small one whose contents are in a
/// pack, or one of a pack in the cache.
fn clear(file: &Path) -> bool {
    fs::remove_file(file).is_ok() || (unmark(file) && fs::remove_file(file).is_ok())
}

/// Takes the read-only mark off a file that goes a moment later. Git marks
/// its files so, which Windows takes as "not to be removed or replaced".
fn unmark(file: &Path) -> bool {
    let Ok(meta) = fs::metadata(file) else {
        return false;
    };
    let mut rights = meta.permissions();
    #[expect(
        clippy::permissions_set_readonly_false,
        reason = "the file goes a moment later"
    )]
    rights.set_readonly(false);
    fs::set_permissions(file, rights).is_ok()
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
    pub(crate) fn pack(&self, locked: Locked<'_>, stop: &dyn Fn() -> bool) -> Result<Packed> {
        super::folder::has_git_folder(&self.root)?;
        self.clear_unfinished();
        let mut done = Packed::default();
        let small: HashSet<Oid> = small_files(&self.objects())
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        let mut held = HashSet::new();
        for (pack, ids) in packs(&self.objects()) {
            // Only a pack that small files would go for has to prove itself.
            if !ids.iter().any(|id| small.contains(id)) {
                continue;
            }
            if self.is_whole(&pack, &ids, stop)? {
                held.extend(ids);
            } else {
                locked(&mut || self.set_pack_aside(&pack, &ids))?;
            }
        }
        let mut new: Vec<Oid> = small.difference(&held).copied().collect();
        // The same each time, so that a run that goes on makes the same pack.
        new.sort_unstable();
        new.truncate(MOST);
        if !new.is_empty()
            && let Some((made, ids)) = self.make_pack(&new, stop)?
        {
            let mut placed = PathBuf::new();
            locked(&mut || {
                placed = self.place(&made)?;
                Ok(())
            })?;
            done.packed = ids.len();
            // Where it lies now, since the small files go on its word.
            if self.is_whole(&placed, &ids, stop)? {
                held.extend(ids);
            }
        }
        done.cleared = self.clear_small_files(&held, locked, stop)?;
        Ok(done)
    }

    /// Whether every object the pack in `.git` lists reads back from that
    /// pack alone. It is looked at through a second name in the cache: beside
    /// the small files, git would answer from those.
    fn is_whole(&self, pack: &Path, ids: &[Oid], stop: &dyn Fn() -> bool) -> Result<bool> {
        let made = self.work_folder()?;
        for ending in ["pack", "idx"] {
            let file = pack.with_extension(ending);
            let Some(name) = file.file_name() else {
                return Ok(false);
            };
            // Without that look it proves nothing.
            if fs::hard_link(&file, made.work.join("pack").join(name)).is_err() {
                return Ok(false);
            }
        }
        read_back(&made.work, ids, stop)
    }

    /// Moves a damaged pack out of git's sight, where git would ask it before
    /// the small files. Only when all it lists is there without it; otherwise
    /// it goes back, since what is whole in it may be all there is. For the
    /// holder of the write lock.
    fn set_pack_aside(&self, pack: &Path, ids: &[Oid]) -> Result<()> {
        if let Some(lock) = self.held_by_readonly() {
            return Err(History::busy_error(&lock));
        }
        let folder = self.root.join(".git").join(super::loose::KEPT);
        fs::create_dir_all(&folder)?;
        let name = pack.file_name().unwrap_or_default().to_string_lossy();
        let stamp = crate::ulid_at(crate::Instant::now().millis);
        let to = folder.join(format!("{name}-{stamp}"));
        // Some systems move no file that is open.
        let mut repo = self.repo();
        *repo = git2::Repository::from_odb(Odb::new()?)?;
        let moved: Vec<&str> = ["idx", "pack"]
            .into_iter()
            .take_while(|ending| {
                let from = pack.with_extension(ending);
                crate::in_use::rename(&from, &to.with_extension(ending)).is_ok()
            })
            .collect();
        let without = super::open_here(&self.root)?;
        let odb = without.odb()?;
        let objects = self.objects();
        let reads = |id: &Oid| may_read(&objects, *id).is_ok() && odb.read(*id).is_ok();
        if moved.len() < 2 || !ids.iter().all(reads) {
            for ending in moved.iter().rev() {
                crate::in_use::rename(&to.with_extension(ending), &pack.with_extension(ending))?;
            }
        } else {
            self.note_pack_mended();
        }
        drop(odb);
        *repo = super::open_here(&self.root)?;
        Ok(())
    }

    /// A folder of its own in the cache, for one pack, gone again when dropped.
    fn work_folder(&self) -> Result<Made> {
        let name = format!("{WORK}{}", crate::ulid_at(crate::Instant::now().millis));
        let work = self.root.join(".kasten/cache").join(name);
        crate::local_paths::check(&work)?;
        fs::create_dir_all(work.join("pack"))?;
        Ok(Made {
            work,
            pack: PathBuf::new(),
        })
    }

    /// Folders of runs that were stopped, in the cache.
    fn clear_unfinished(&self) {
        let cache = self.root.join(".kasten/cache");
        for entry in fs::read_dir(&cache).into_iter().flatten().flatten() {
            let named = entry.file_name().to_string_lossy().starts_with(WORK);
            if named && entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                remove_work(&entry.path());
            }
        }
    }

    /// Makes a pack of `ids` in the cache and reads every one back from it.
    /// One that is damaged where it lies is left out, and stays there. None
    /// when that leaves nothing.
    fn make_pack(&self, ids: &[Oid], stop: &dyn Fn() -> bool) -> Result<Option<(Made, Vec<Oid>)>> {
        let mut made = self.work_folder()?;
        let folder = made.work.join("pack");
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
            if may_read(&self.objects(), *id).is_ok() && odb.read(*id).is_ok() {
                builder.insert_object(*id, None)?;
                sound.push(*id);
            }
        }
        if sound.is_empty() {
            return Ok(None);
        }
        builder.set_progress_callback(|_, _, _| !stop())?;
        // Windows puts only a file on the disk that is open for writing, so
        // the pack turns read-only, as git's own are, once it is there.
        builder.write(&folder, 0o644)?;
        for entry in fs::read_dir(&folder)? {
            let path = entry?.path();
            let file = File::options().write(true).open(&path)?;
            file.sync_all()?;
            let mut rights = file.metadata()?.permissions();
            rights.set_readonly(true);
            file.set_permissions(rights)?;
            if path.extension().is_some_and(|ext| ext == "idx") {
                made.pack = path.with_extension("");
            }
        }

        if !read_back(&made.work, &sound, stop)? {
            return Err(Error::Git("The new pack is not whole".to_owned()));
        }
        Ok(Some((made, sound)))
    }

    fn was_set_aside(&self, name: &str) -> bool {
        let kept = self.root.join(".git").join(super::loose::KEPT);
        fs::read_dir(kept)
            .into_iter()
            .flatten()
            .flatten()
            .any(|entry| entry.file_name().to_string_lossy().starts_with(name))
    }

    /// Moves a pack into the repository and answers where it is. For the
    /// holder of the write lock.
    fn place(&self, made: &Made) -> Result<PathBuf> {
        if let Some(lock) = self.held_by_readonly() {
            return Err(History::busy_error(&lock));
        }
        let folder = self.objects().join("pack");
        fs::create_dir_all(&folder)?;
        let Some(name) = made.pack.file_name() else {
            return Err(Error::Git("The new pack has no name".to_owned()));
        };
        let mut to = folder.join(name);
        if self.was_set_aside(&name.to_string_lossy()) {
            // The same objects make the same name, and git goes on reading
            // the damaged file under it for as long as anything has it open.
            let stamp = format!("{}{name:?}", crate::ulid_at(crate::Instant::now().millis));
            let other = Oid::hash_object(git2::ObjectType::Blob, stamp.as_bytes())?;
            to = folder.join(format!("pack-{other}"));
        }
        if to.with_extension("idx").exists() {
            return Err(Error::Git("A damaged pack is in the way".to_owned()));
        }
        // One whose list never got there counts for nothing, and is replaced.
        unmark(&to.with_extension("pack"));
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
        Ok(to)
    }

    /// Removes the small files of `held`, which packs were seen to hold, as
    /// `git prune-packed` does.
    fn clear_small_files(
        &self,
        held: &HashSet<Oid>,
        locked: Locked<'_>,
        stop: &dyn Fn() -> bool,
    ) -> Result<usize> {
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
