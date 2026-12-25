//! A vault on a drive without hard links (exFAT, FAT) is refused when it is
//! opened or made. New files are placed with a hard link (`create_atomic`),
//! because that is the one step that cannot replace a file another program
//! made a moment before; on such a drive every new note, board and deck would
//! fail with an I/O error while edits to old ones worked. One clear sentence
//! at the start is kinder than that.

use std::fs;
use std::io;
use std::path::Path;

use crate::error::{Error, Result};
use crate::id::ulid_at;
use crate::time::Instant;

/// What the person is told. It is shown unchanged by the app and by the MCP
/// server.
pub(crate) const NO_HARD_LINKS: &str = "This vault is on a drive that cannot make new files safely (exFAT or FAT, such as many USB sticks and SD cards). Move the vault to an NTFS, APFS or ext4 drive and open it again.";

#[cfg(test)]
thread_local! {
    /// Lets a test say the drive has no hard links.
    pub(crate) static NO_LINKS: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// Whether `dir` (a folder of the app's own) can make a hard link.
pub(crate) fn hard_links_work(dir: &Path) -> io::Result<bool> {
    probe_with(dir, |from, to| fs::hard_link(from, to))
}

/// The probe, with the linking step given so a test can make it fail. Only
/// the two files made here are ever removed, and a name is removed only when
/// this probe made the file.
fn probe_with(dir: &Path, link: impl Fn(&Path, &Path) -> io::Result<()>) -> io::Result<bool> {
    let name = || dir.join(format!(".kasten-{}.tmp", ulid_at(Instant::now().millis)));
    let (first, second) = (name(), name());
    // Closed again at once: some systems refuse to link an open file.
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&first)?;
    let linked = link(&first, &second);
    let _ = fs::remove_file(&first);
    match linked {
        Ok(()) => {
            let _ = fs::remove_file(&second);
            Ok(true)
        }
        Err(err) if not_supported(&err) => Ok(false),
        Err(err) => Err(err),
    }
}

/// Whether a failed `link` says the drive has no hard links, as against a
/// failure that has to be looked at (no room, no permission, a missing folder).
fn not_supported(err: &io::Error) -> bool {
    if err.kind() == io::ErrorKind::Unsupported {
        return true;
    }
    err.raw_os_error()
        .is_some_and(|code| UNSUPPORTED.contains(&code))
}

/// ERROR_INVALID_FUNCTION and ERROR_NOT_SUPPORTED.
#[cfg(windows)]
const UNSUPPORTED: [i32; 2] = [1, 50];
/// EPERM and EOPNOTSUPP (the same number as ENOTSUP).
#[cfg(any(target_os = "linux", target_os = "android"))]
const UNSUPPORTED: [i32; 2] = [1, 95];
/// EPERM, ENOTSUP and EOPNOTSUPP.
#[cfg(target_vendor = "apple")]
const UNSUPPORTED: [i32; 3] = [1, 45, 102];
/// EPERM and EOPNOTSUPP on the other Unixes (the BSDs).
#[cfg(not(any(
    windows,
    target_os = "linux",
    target_os = "android",
    target_vendor = "apple"
)))]
const UNSUPPORTED: [i32; 2] = [1, 45];

/// Whether `dir` can make a hard link; a test can say it cannot.
fn works_here(dir: &Path) -> io::Result<bool> {
    #[cfg(test)]
    if NO_LINKS.get() {
        return Ok(false);
    }
    hard_links_work(dir)
}

/// `err` in plain words when this account may not write in the vault at `root`.
fn not_writable(root: &Path, err: io::Error) -> Error {
    match err.kind() {
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => {
            Error::Invalid(format!(
                "KastenFlow may not write in {}. Give your account the right to change this folder, or move it to a place of your own, and open it again.",
                root.display()
            ))
        }
        _ => err.into(),
    }
}

/// Refuses the vault at `root` when its drive has no hard links. Writes
/// nothing but the probe's own two temporary files in `.kasten/`; a `.kasten/`
/// folder made only for the probe is taken away again (`remove_dir` takes only
/// an empty one) when the answer is no.
pub(crate) fn require_hard_links(root: &Path) -> Result<()> {
    let dir = root.join(".kasten");
    let made = !dir.exists();
    if made {
        fs::create_dir_all(&dir).map_err(|err| not_writable(root, err))?;
    }
    if works_here(&dir).map_err(|err| not_writable(root, err))? {
        return Ok(());
    }
    if made {
        let _ = fs::remove_dir(&dir);
    }
    Err(Error::Invalid(NO_HARD_LINKS.to_owned()))
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::path::PathBuf;

    use super::*;
    use crate::engine::Kasten;

    struct Temp(PathBuf);

    impl Temp {
        fn new() -> Temp {
            let id = crate::id::ulid_at(crate::time::Instant::now().millis);
            let dir = std::env::temp_dir().join(format!("kasten-links-{id}"));
            fs::create_dir_all(&dir).unwrap();
            Temp(dir)
        }
    }

    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    struct NoLinks;

    impl NoLinks {
        fn on() -> NoLinks {
            NO_LINKS.set(true);
            NoLinks
        }
    }

    impl Drop for NoLinks {
        fn drop(&mut self) {
            NO_LINKS.set(false);
        }
    }

    fn copy_dir(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap().flatten() {
            let target = to.join(entry.file_name());
            if entry.file_type().unwrap().is_dir() {
                copy_dir(&entry.path(), &target);
            } else {
                fs::copy(entry.path(), target).unwrap();
            }
        }
    }

    /// Every file's bytes and every folder, by path.
    fn snapshot(root: &Path) -> BTreeMap<String, Option<Vec<u8>>> {
        fn walk(dir: &Path, root: &Path, out: &mut BTreeMap<String, Option<Vec<u8>>>) {
            for entry in fs::read_dir(dir).unwrap().flatten() {
                let path = entry.path();
                let name = path
                    .strip_prefix(root)
                    .unwrap()
                    .to_string_lossy()
                    .into_owned();
                if entry.file_type().unwrap().is_dir() {
                    out.insert(name, None);
                    walk(&path, root, out);
                } else {
                    out.insert(name, Some(fs::read(&path).unwrap()));
                }
            }
        }
        let mut out = BTreeMap::new();
        walk(root, root, &mut out);
        out
    }

    fn names(dir: &Path) -> Vec<String> {
        fs::read_dir(dir)
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .collect()
    }

    #[test]
    fn a_normal_folder_has_hard_links_and_the_probe_leaves_nothing() {
        let temp = Temp::new();
        assert!(hard_links_work(&temp.0).unwrap());
        assert!(names(&temp.0).is_empty());
    }

    #[test]
    fn a_not_supported_error_means_no_hard_links() {
        let temp = Temp::new();
        let kind = |_: &Path, _: &Path| Err(io::Error::from(io::ErrorKind::Unsupported));
        assert!(!probe_with(&temp.0, kind).unwrap());
        for code in UNSUPPORTED {
            let raw = |_: &Path, _: &Path| Err(io::Error::from_raw_os_error(code));
            assert!(!probe_with(&temp.0, raw).unwrap(), "code {code}");
        }
        assert!(names(&temp.0).is_empty(), "the probe's files are removed");
    }

    #[test]
    fn any_other_error_is_returned() {
        let temp = Temp::new();
        for kind in [
            io::ErrorKind::PermissionDenied,
            io::ErrorKind::AlreadyExists,
        ] {
            let other = |_: &Path, _: &Path| Err(io::Error::from(kind));
            let err = probe_with(&temp.0, other).unwrap_err();
            assert_eq!(err.kind(), kind);
        }
        assert!(names(&temp.0).is_empty(), "the probe's files are removed");
    }

    #[test]
    fn a_folder_that_may_not_be_written_is_said_in_plain_words() {
        for kind in [
            io::ErrorKind::PermissionDenied,
            io::ErrorKind::ReadOnlyFilesystem,
        ] {
            let said = not_writable(Path::new("/notes"), kind.into()).to_string();
            assert!(
                said.starts_with("KastenFlow may not write in /notes."),
                "{said}"
            );
        }
        let other = not_writable(Path::new("/notes"), io::ErrorKind::StorageFull.into());
        assert!(matches!(other, Error::Io(_)));
    }

    #[test]
    fn a_missing_folder_is_an_error_not_a_no() {
        let temp = Temp::new();
        assert!(hard_links_work(&temp.0.join("not-there")).is_err());
    }

    #[test]
    fn open_refuses_a_drive_without_hard_links_and_changes_nothing() {
        let temp = Temp::new();
        let vault = temp.0.join("vault");
        copy_dir(
            &Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/dev-vault"),
            &vault,
        );
        let before = snapshot(&vault);
        let _off = NoLinks::on();
        let err = Kasten::open(&vault).unwrap_err();
        assert_eq!(err.to_string(), NO_HARD_LINKS);
        assert!(matches!(err, Error::Invalid(_)));
        assert_eq!(snapshot(&vault), before);
    }

    #[test]
    fn open_refuses_a_vault_that_has_no_kasten_folder_yet_and_leaves_none() {
        let temp = Temp::new();
        let vault = temp.0.join("vault");
        fs::create_dir_all(vault.join("inbox")).unwrap();
        fs::write(vault.join("inbox/a.md"), "# A\n").unwrap();
        let before = snapshot(&vault);
        let _off = NoLinks::on();
        let err = Kasten::open(&vault).unwrap_err();
        assert_eq!(err.to_string(), NO_HARD_LINKS);
        assert_eq!(snapshot(&vault), before);
    }

    #[test]
    fn init_refuses_a_drive_without_hard_links_and_changes_nothing() {
        let temp = Temp::new();
        let vault = temp.0.join("vault");
        fs::create_dir_all(&vault).unwrap();
        fs::write(vault.join("keep.md"), "# Keep\n").unwrap();
        let before = snapshot(&vault);
        let _off = NoLinks::on();
        let err = Kasten::init(&vault, "Test").unwrap_err();
        assert_eq!(err.to_string(), NO_HARD_LINKS);
        assert!(matches!(err, Error::Invalid(_)));
        assert_eq!(snapshot(&vault), before);
    }

    #[test]
    fn init_and_open_work_where_hard_links_work() {
        let temp = Temp::new();
        let vault = temp.0.join("vault");
        Kasten::init(&vault, "Test").unwrap();
        Kasten::open(&vault).unwrap();
        let left: Vec<_> = names(&vault.join(".kasten"))
            .into_iter()
            .filter(|n| crate::atomic::is_temp_name(n))
            .collect();
        assert!(left.is_empty(), "no probe file stays: {left:?}");
    }
}
