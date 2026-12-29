//! Writing a backup's newest entry into a new, empty folder. Git's own way
//! writes nothing at all when one path is a name it refuses, and then no
//! computer could restore that backup: such a file is passed over instead.

use std::fs;
use std::path::Path;

use git2::build::CheckoutBuilder;
use git2::{ObjectType, Repository, TreeWalkMode, TreeWalkResult};

use super::cannot_be_here;
use super::merging::without_git_folders;
use crate::atomic::write_atomic;
use crate::error::Result;
use crate::vault::Vault;

/// Writes the files of the newest entry into `root`, which is new and empty:
/// nothing there to keep. The files of a `.git` folder below the vault's own
/// are left out; one with a name this system does not have stays in history.
pub(super) fn write_out(repo: &Repository, root: &Path) -> Result<()> {
    let whole = repo.head()?.peel_to_tree()?;
    let id = whole.id();
    let tree = without_git_folders(repo, whole)?;
    let mut files = Vec::new();
    tree.walk(TreeWalkMode::PreOrder, |folder, entry| {
        if entry.kind() == Some(ObjectType::Blob) {
            let name = String::from_utf8_lossy(entry.name_bytes()).into_owned();
            files.push((format!("{folder}{name}"), entry.id()));
        }
        TreeWalkResult::Ok
    })?;
    if tree.id() == id && !files.iter().any(|(path, _)| cannot_be_here(path)) {
        repo.checkout_head(Some(CheckoutBuilder::new().force()))?;
        return Ok(());
    }
    let vault = Vault::open(root)?;
    for (path, blob) in files.iter().filter(|(path, _)| !cannot_be_here(path)) {
        let file = vault.committed_file(path)?;
        if let Some(folder) = file.parent() {
            fs::create_dir_all(folder)?;
        }
        write_atomic(&file, repo.find_blob(*blob)?.content())?;
    }
    let mut index = repo.index()?;
    index.read_tree(&tree)?;
    index.write()?;
    Ok(())
}
