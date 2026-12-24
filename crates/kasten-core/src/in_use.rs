//! Files another program holds for a moment. On Windows a rename, a replace
//! or a delete is refused while a virus scanner, a sync tool or a viewer has
//! the file open, and a folder cannot move while anything in it is. Scanners
//! and sync tools do that right after a file is written, so every rename and
//! delete of a vault's files comes through here: one that is refused for this
//! is tried again for a short while, and then told in words that name the
//! file. A file is never deleted to make a rename work.

use std::fs;
use std::io;
use std::path::Path;
use std::time::Duration;

/// The longest to wait for one step: a scanner can keep a file for over a
/// second.
const FOR_ONE: Duration = Duration::from_secs(2);
/// The longest to wait over many files together: those of a folder written a
/// moment ago, or the steps that put a failed op back, which leave something
/// half done when they give up.
const FOR_MANY: Duration = Duration::from_secs(10);
/// The first wait. Each one after is twice as long, up to `MOST`.
const FIRST: Duration = Duration::from_millis(5);
const MOST: Duration = Duration::from_millis(100);

/// Whether `err` means that another program has the file.
fn held(err: &io::Error) -> bool {
    if cfg!(windows) {
        // Sharing violation, lock violation.
        matches!(err.raw_os_error(), Some(32 | 33))
    } else {
        // What a network drive answers for the same.
        matches!(
            err.kind(),
            io::ErrorKind::ResourceBusy | io::ErrorKind::ExecutableFileBusy
        )
    }
}

/// "Access denied" from Windows, which is what a rename or a delete answers
/// for a folder with an open file in it, and for a file another program is
/// deleting. It is also the answer when a person may not change the file.
fn denied(err: &io::Error) -> bool {
    cfg!(windows) && err.raw_os_error() == Some(5)
}

/// Whether the file is marked read-only, which Windows refuses to replace or
/// delete with the same "access denied": waiting does not help.
fn read_only(path: &Path) -> bool {
    fs::metadata(path).is_ok_and(|meta| meta.permissions().readonly())
}

/// `err` in words that say which file is in the way.
fn in_words(err: &io::Error, path: &Path) -> io::Error {
    let name = path
        .file_name()
        .map_or_else(|| path.to_string_lossy(), |name| name.to_string_lossy());
    let what = if path.is_dir() {
        format!("Something in the folder “{name}”")
    } else {
        format!("“{name}”")
    };
    let rights = if denied(err) {
        ". If nothing has it open, your account may not change it"
    } else {
        ""
    };
    io::Error::new(
        err.kind(),
        format!(
            "{what} is open in another program, such as a viewer, a virus scanner or a sync tool. Close it there, or wait a moment, and try again{rights}"
        ),
    )
}

/// How much longer to wait for other programs. One is made for each step, or
/// for the steps of an op together, which must not wait for each of a
/// thousand files.
pub(crate) struct Patience {
    left: Duration,
}

impl Patience {
    pub(crate) fn for_one() -> Patience {
        Patience { left: FOR_ONE }
    }

    pub(crate) fn for_many() -> Patience {
        Patience { left: FOR_MANY }
    }

    /// Runs `step` until it is not refused because `path` is in use, or the
    /// waiting is used up. "Access denied" is only taken for that when the
    /// step `changes` something: for a read it means what it says.
    fn try_for<T>(
        &mut self,
        path: &Path,
        changes: bool,
        mut step: impl FnMut() -> io::Result<T>,
    ) -> io::Result<T> {
        let mut wait = FIRST;
        loop {
            #[cfg(test)]
            let tried = fake::refusal().map_or_else(&mut step, Err);
            #[cfg(not(test))]
            let tried = step();
            match tried {
                Err(err) if held(&err) || (changes && denied(&err) && !read_only(path)) => {
                    if self.left.is_zero() {
                        return Err(in_words(&err, path));
                    }
                    let now = wait.min(self.left);
                    std::thread::sleep(now);
                    self.left -= now;
                    wait = (wait * 2).min(MOST);
                }
                done => return done,
            }
        }
    }

    /// Moves a file or a folder, or puts a file in place of the one at `to`.
    pub(crate) fn rename(&mut self, from: &Path, to: &Path) -> io::Result<()> {
        // The file that is replaced is the one a person knows: what replaces
        // it may have a passing name.
        let named = if to.exists() { to } else { from };
        self.try_for(named, true, || fs::rename(from, to))
    }

    pub(crate) fn remove_file(&mut self, file: &Path) -> io::Result<()> {
        self.try_for(file, true, || fs::remove_file(file))
    }

    /// Removes an empty folder, and only an empty one.
    pub(crate) fn remove_dir(&mut self, dir: &Path) -> io::Result<()> {
        self.try_for(dir, true, || fs::remove_dir(dir))
    }

    fn read(&mut self, file: &Path) -> io::Result<Vec<u8>> {
        self.try_for(file, false, || fs::read(file))
    }
}

/// `Patience::rename` for a step of its own.
pub fn rename(from: &Path, to: &Path) -> io::Result<()> {
    Patience::for_one().rename(from, to)
}

/// `rename` for a folder of many files written a moment ago, which a scanner
/// may still be going through.
pub fn rename_folder(from: &Path, to: &Path) -> io::Result<()> {
    Patience::for_many().rename(from, to)
}

/// `Patience::remove_file` for a step of its own.
pub fn remove_file(file: &Path) -> io::Result<()> {
    Patience::for_one().remove_file(file)
}

/// The bytes of a file that may be locked for a moment, None when there is no
/// file. For the settings a program starts with, where giving up means going
/// on without them.
pub fn read_if_there(file: &Path) -> io::Result<Option<Vec<u8>>> {
    match Patience::for_one().read(file) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(err),
    }
}

/// Another program holding files, for tests: there is none to ask for it on
/// the systems the tests run on.
#[cfg(test)]
pub(crate) mod fake {
    use std::cell::Cell;
    use std::io;

    thread_local! {
        /// Steps that still go well, then steps that are refused.
        static NEXT: Cell<(u32, u32)> = const { Cell::new((0, 0)) };
    }

    /// In this thread, after `well` more steps the `refused` next ones are
    /// refused, as if another program had the file.
    pub(crate) fn hold(well: u32, refused: u32) {
        NEXT.set((well, refused));
    }

    pub(super) fn refusal() -> Option<io::Error> {
        let (well, refused) = NEXT.get();
        if well > 0 {
            NEXT.set((well - 1, refused));
            return None;
        }
        if refused == 0 {
            return None;
        }
        NEXT.set((0, refused - 1));
        // A sharing violation, and "resource busy".
        Some(io::Error::from_raw_os_error(if cfg!(windows) {
            32
        } else {
            16
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rollback::Rollback;

    /// A folder of its own with these files in it, gone when dropped.
    struct Folder(std::path::PathBuf);

    impl Folder {
        fn with(files: &[&str]) -> Folder {
            let id = crate::ulid_at(crate::Instant::now().millis);
            let dir = std::env::temp_dir().join(format!("kasten-in-use-{id}"));
            for file in files {
                let path = dir.join(file);
                fs::create_dir_all(path.parent().unwrap()).unwrap();
                fs::write(path, file).unwrap();
            }
            Folder(dir)
        }

        fn holds(&self, path: &str) -> bool {
            self.0.join(path).exists()
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_file_let_go_after_a_moment_is_moved_replaced_and_deleted() {
        let t = Folder::with(&["a.md", "b.md"]);
        fake::hold(0, 3);
        rename(&t.0.join("a.md"), &t.0.join("c.md")).unwrap();
        fake::hold(0, 3);
        crate::atomic::write_atomic(&t.0.join("b.md"), b"new").unwrap();
        assert_eq!(fs::read(t.0.join("b.md")).unwrap(), b"new");
        fake::hold(0, 3);
        remove_file(&t.0.join("c.md")).unwrap();
        assert_eq!(fs::read_dir(&t.0).unwrap().count(), 1);
    }

    #[test]
    fn one_that_stays_open_is_named_and_what_was_done_is_put_back() {
        let t = Folder::with(&["trip/pages/a.md", "trip/boards/b.canvas", "plan.md"]);
        let mut done = Rollback::default();
        done.rename(&t.0.join("trip"), &t.0.join("bin/trip"))
            .unwrap();
        // Until the waiting is used up, and once more while it is put back.
        fake::hold(0, 30);

        let refused = done
            .rename(&t.0.join("plan.md"), &t.0.join("bin/plan.md"))
            .unwrap_err()
            .to_string();
        assert!(
            refused.starts_with("“plan.md” is open in another program"),
            "{refused}"
        );
        done.put_back();

        assert!(
            t.holds("plan.md") && t.holds("trip/pages/a.md") && t.holds("trip/boards/b.canvas")
        );
        assert!(!t.holds("bin"));
    }

    #[test]
    fn a_refusal_for_another_reason_is_told_at_once_as_it_is() {
        let t = Folder::with(&["full/a.md"]);
        let missing = rename(&t.0.join("none.md"), &t.0.join("b.md")).unwrap_err();
        assert_eq!(missing.kind(), io::ErrorKind::NotFound);
        assert!(Patience::for_one().remove_dir(&t.0.join("full")).is_err());
        assert!(t.holds("full/a.md"));
    }
}
