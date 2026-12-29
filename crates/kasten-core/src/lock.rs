//! The vault's write lock, `.kasten/write.lock`: the app, the CLI and the MCP
//! server take it for every op, so two processes never write at once. And a
//! lock for each file that all vaults of this computer share.

use std::fs::{self, File, OpenOptions};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError, TryLockError};
use std::thread::ThreadId;

use crate::error::{Error, Result};

pub const LOCK_PATH: &str = ".kasten/write.lock";
/// Where agents' ops take their turn, whatever program they come through: an
/// op is weighed against the limits and then made, and no other agent's may
/// come between. Taken before the write lock, never while holding it.
pub const AGENTS_LOCK_PATH: &str = ".kasten/cache/agents.lock";

/// The file to lock at `path`, made when it is not there.
fn lock_file(path: &Path) -> Result<File> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    Ok(OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(path)?)
}

/// Runs `change`, which reads `file`, one that all vaults of this computer
/// share, and writes it again. Nobody else changes it meanwhile, in this
/// program or another: two that did so at the same moment would each write it
/// without what the other put in. A caller may hold its vault's lock; `change`
/// takes no other.
pub(crate) fn one_at_a_time<T>(file: &Path, change: impl FnOnce() -> Result<T>) -> Result<T> {
    static HERE: Mutex<()> = Mutex::new(());
    let _here = HERE.lock().unwrap_or_else(PoisonError::into_inner);
    let mut lock = fd_lock::RwLock::new(lock_file(&file.with_extension("lock"))?);
    let _held = lock.write()?;
    change()
}

#[derive(Debug)]
pub struct WriteLock {
    path: PathBuf,
    /// The vault's folder.
    root: PathBuf,
    /// Threads of one process queue here before taking the file lock.
    local: Mutex<()>,
    /// The thread that holds the lock now. It may ask for it again (a batch
    /// holds the lock while each of its ops takes it for itself); any other
    /// thread waits its turn.
    owner: Mutex<Option<ThreadId>>,
    /// The lock is for the vault's files, and not for the agents' turns: a
    /// change that was cut short is put back under it.
    mends: bool,
    /// The files of changes cut short that were put back, until somebody asks.
    put_back: Mutex<Vec<String>>,
}

/// Lets go of the thread's claim on the lock, even when the op panics.
struct Claim<'a>(&'a Mutex<Option<ThreadId>>);

impl Drop for Claim<'_> {
    fn drop(&mut self) {
        *self.0.lock().unwrap_or_else(|p| p.into_inner()) = None;
    }
}

impl WriteLock {
    pub fn new(root: &Path) -> WriteLock {
        WriteLock::at(root, LOCK_PATH, true)
    }

    /// The same kind of lock for agents' ops (`AGENTS_LOCK_PATH`).
    pub fn for_agents(root: &Path) -> WriteLock {
        WriteLock::at(root, AGENTS_LOCK_PATH, false)
    }

    fn at(root: &Path, path: &str, mends: bool) -> WriteLock {
        WriteLock {
            path: root.join(path),
            root: root.to_owned(),
            local: Mutex::new(()),
            owner: Mutex::new(None),
            mends,
            put_back: Mutex::new(Vec::new()),
        }
    }

    /// Runs `op` while holding the lock, waiting for any other holder. A
    /// thread that holds it already runs `op` at once. A change whose program
    /// was ended in the middle of it is put back first (underway.rs).
    pub fn hold<T>(&self, op: impl FnOnce() -> Result<T>) -> Result<T> {
        let held = self.take(true, op)?;
        // Waiting always ends in having it.
        held.ok_or_else(|| std::io::Error::from(std::io::ErrorKind::WouldBlock).into())
    }

    /// `hold`, or none at once when somebody else has the lock.
    pub(crate) fn hold_if_free<T>(&self, op: impl FnOnce() -> Result<T>) -> Result<Option<T>> {
        self.take(false, op)
    }

    fn take<T>(&self, wait: bool, op: impl FnOnce() -> Result<T>) -> Result<Option<T>> {
        let me = std::thread::current().id();
        if *self.owner.lock().unwrap_or_else(|p| p.into_inner()) == Some(me) {
            return op().map(Some);
        }
        // Moved or renamed while a program works on it: a lock made here would
        // leave a folder that looks like the vault, with none of its notes.
        if !self.root.is_dir() {
            return Err(Error::Invalid(format!(
                "The vault's folder is not at {} any more. If it was moved or renamed, open it from where it is now.",
                self.root.display()
            )));
        }
        crate::local_paths::check(&self.path)?;
        let _local = match self.local.try_lock() {
            Ok(local) => local,
            Err(TryLockError::Poisoned(poisoned)) => poisoned.into_inner(),
            Err(TryLockError::WouldBlock) if !wait => return Ok(None),
            Err(TryLockError::WouldBlock) => self
                .local
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner()),
        };
        let mut lock = fd_lock::RwLock::new(lock_file(&self.path)?);
        let _held = if wait {
            lock.write()?
        } else {
            match lock.try_write() {
                Ok(held) => held,
                Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => return Ok(None),
                Err(err) => return Err(err.into()),
            }
        };
        *self.owner.lock().unwrap_or_else(|p| p.into_inner()) = Some(me);
        let _claim = Claim(&self.owner);
        self.mend();
        op().map(Some)
    }

    /// Puts back a change that was cut short, if there is one and nobody has
    /// the lock: with it held, the change noted is being made right now.
    pub fn mend_if_free(&self) -> Result<()> {
        if !self.mends || !crate::underway::is_noted(&self.root) {
            return Ok(());
        }
        // Taking the lock is what puts it back.
        self.hold_if_free(|| Ok(())).map(|_| ())
    }

    /// With the lock held: whatever is noted was cut short.
    fn mend(&self) {
        if !self.mends || !crate::underway::is_noted(&self.root) {
            return;
        }
        let paths = crate::underway::put_back(&self.root);
        self.put_back
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .extend(paths);
    }

    /// The files put back since this was last asked, for the search index and
    /// the views to follow.
    pub fn take_put_back(&self) -> Vec<String> {
        std::mem::take(&mut *self.put_back.lock().unwrap_or_else(|p| p.into_inner()))
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;

    use super::*;

    #[test]
    fn the_holder_may_ask_again_and_everyone_else_waits() {
        // macOS reaches its temporary folder through a link, which the lock refuses: use the real place.
        let temp = std::env::temp_dir();
        #[cfg(unix)]
        let temp = temp.canonicalize().unwrap();
        let dir = temp.join(format!(
            "kasten-lock-{}",
            crate::ulid_at(crate::Instant::now().millis)
        ));
        fs::create_dir_all(&dir).unwrap();
        let lock = Arc::new(WriteLock::new(&dir));
        let other_ran = Arc::new(AtomicBool::new(false));
        let mut waiting = None;
        let inner = lock
            .hold(|| {
                // Again, by the same thread: no wait, no deadlock.
                let inner = lock.hold(|| Ok(7))?;
                let elsewhere = Arc::clone(&lock);
                let (lock, ran) = (Arc::clone(&lock), Arc::clone(&other_ran));
                waiting = Some(std::thread::spawn(move || {
                    lock.hold(|| {
                        ran.store(true, Ordering::SeqCst);
                        Ok(())
                    })
                }));
                let free = std::thread::spawn(move || elsewhere.hold_if_free(|| Ok(())));
                assert_eq!(free.join().unwrap()?, None, "somebody has it");
                std::thread::sleep(Duration::from_millis(200));
                assert!(
                    !other_ran.load(Ordering::SeqCst),
                    "another thread got in while the lock was held"
                );
                Ok(inner)
            })
            .unwrap();
        assert_eq!(inner, 7);
        // The other thread goes on once the holder is done.
        waiting.unwrap().join().unwrap().unwrap();
        assert!(other_ran.load(Ordering::SeqCst));
        assert_eq!(lock.hold(|| Ok(1)).unwrap(), 1);
        assert_eq!(lock.hold_if_free(|| Ok(2)).unwrap(), Some(2));
        fs::remove_dir_all(&dir).unwrap();
    }
}
