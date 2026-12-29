//! A private copy of `fixtures/dev-vault` per test, so ops never touch the
//! fixtures themselves.

use std::fs;
use std::path::{Path, PathBuf};

use kasten_core::{Instant, Vault, ulid_at};

pub struct TempVault {
    pub vault: Vault,
    dir: PathBuf,
}

impl Drop for TempVault {
    fn drop(&mut self) {
        // Only the test's own copy under the system temp folder.
        let _ = fs::remove_dir_all(&self.dir);
    }
}

/// What the app makes in a vault while it runs, never part of a test's copy:
/// a dev app open on the fixture puts them back, and a copy that took them
/// would start from that app's index and bridge files.
const GENERATED: [&str; 2] = [".kasten/cache", ".kasten/write.lock"];

/// The fixture vault itself: read, never written.
pub fn fixture() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/dev-vault")
}

/// Copies the vault at `from` to `to`, leaving out what the app generates.
pub fn copy_vault(from: &Path, to: &Path) {
    copy_dir(from, to, from);
}

fn copy_dir(from: &Path, to: &Path, root: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let path = entry.path();
        if generated(root, &path) {
            continue;
        }
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_dir(&path, &target, root);
        } else {
            fs::copy(&path, &target).unwrap();
        }
    }
}

/// Whether `path` is one of the generated paths at the vault's root.
fn generated(root: &Path, path: &Path) -> bool {
    path.strip_prefix(root).is_ok_and(|rel| {
        let rel = rel.to_string_lossy().replace('\\', "/");
        GENERATED.contains(&rel.as_str())
    })
}

/// A fresh copy of the dev vault.
pub fn dev_vault() -> TempVault {
    fixture_copy(&fixture())
}

/// A copy of the folder at `from`, as a vault.
pub fn fixture_copy(from: &Path) -> TempVault {
    let dir = std::env::temp_dir().join(format!("kasten-test-{}", ulid_at(Instant::now().millis)));
    copy_vault(from, &dir);
    // macOS reaches its temporary folder through a link (/var is /private/var), and the index
    // refuses a path through a link. The engine resolves the folder it opens; so does the copy.
    #[cfg(unix)]
    let dir = kasten_core::local_paths::resolve_root(&dir).unwrap();
    TempVault {
        vault: Vault::open(&dir).unwrap(),
        dir,
    }
}

/// A fixed moment, so written timestamps are predictable.
pub const NOW: Instant = Instant {
    millis: 1_790_236_800_000,
};

/// Closes a folder to reading, as a folder of another account's is. False
/// when that keeps nobody out here: root may read everything, and Windows
/// has no such mark.
pub fn close_folder(dir: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(dir, fs::Permissions::from_mode(0o000)).unwrap();
        if fs::read_dir(dir).is_err() {
            return true;
        }
        open_folder(dir);
    }
    let _ = dir;
    false
}

pub fn open_folder(dir: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(dir, fs::Permissions::from_mode(0o755)).unwrap();
    }
    let _ = dir;
}
