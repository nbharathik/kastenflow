//! A copy of the vault for an agent to work in: a repository of its own with
//! the vault's history, no address to send anything to and no hooks. What the
//! agent did there is read from the copy's files alone. Its `.git` is the
//! agent's to change, so nothing in it is asked.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::Path;

use git2::build::CheckoutBuilder;
use git2::{ErrorCode, ObjectType, Oid, Repository, RepositoryInitOptions, Tree};

use super::{Actor, History, full_message, keep_line_endings, local_only, signature};
use crate::error::Result;

/// The file that says a folder is a copy the app made, and may take away.
const MARKER: &str = ".git/kastenflow-copy";

/// What stands in a copy of the vault.
#[derive(Debug, Default)]
pub(crate) struct CopySeen {
    /// Each file by path, with the id its bytes have in history.
    pub files: BTreeMap<String, String>,
    /// What cannot be taken over: links, files that cannot be read, and names
    /// that are no text. What is below one of them is not known.
    pub odd: Vec<String>,
}

impl CopySeen {
    /// Whether nothing can be said about `path`.
    pub(crate) fn unknown(&self, path: &str) -> bool {
        self.odd.iter().any(|odd| {
            path.strip_prefix(odd.as_str())
                .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
        })
    }
}

/// Whether the folder is a copy made by `copy_to`.
pub(crate) fn is_copy(folder: &Path) -> bool {
    let plain = |path: &Path, dir: bool| {
        fs::symlink_metadata(path).is_ok_and(|m| if dir { m.is_dir() } else { m.is_file() })
    };
    plain(&folder.join(".git"), true) && plain(&folder.join(MARKER), false)
}

/// Whether a file of the copy is left out of what the agent did: what belongs
/// to one computer, and the copy's own trash.
fn passed_over(path: &str) -> bool {
    local_only(path) || matches!(path, ".kasten/cache" | ".trash") || path.starts_with(".trash/")
}

/// Puts the files below `from` in `to` as hard links, which take no room, or
/// as copies where the drive has no links. Git never writes into a file here:
/// it only adds and removes them.
fn link_files(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let target = to.join(entry.file_name());
        if kind.is_dir() {
            link_files(&entry.path(), &target)?;
        } else if kind.is_file()
            && !entry.file_name().to_string_lossy().starts_with("tmp_")
            && fs::hard_link(entry.path(), &target).is_err()
        {
            fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

/// Copies a file of the repository, if it is there.
fn copy_if_there(from: &Path, to: &Path) -> io::Result<()> {
    if let Some(bytes) = crate::atomic::read_if_there(from)? {
        if let Some(dir) = to.parent() {
            fs::create_dir_all(dir)?;
        }
        fs::write(to, bytes)?;
    }
    Ok(())
}

/// Gives each file of `own` its bytes in the copy's newest commit, or takes it out.
fn set_own(repo: &Repository, folder: &Path, own: &[(&str, Option<Vec<u8>>)]) -> Result<()> {
    let mut index = repo.index()?;
    for (path, bytes) in own {
        match bytes {
            Some(bytes) => {
                crate::atomic::write_atomic(&folder.join(path), bytes)?;
                index.add_path(Path::new(path))?;
            }
            None => {
                fs::remove_file(folder.join(path))?;
                index.remove_path(Path::new(path))?;
            }
        }
    }
    index.write()?;
    let tree = repo.find_tree(index.write_tree()?)?;
    let head = repo.head()?.peel_to_commit()?;
    let by = signature(repo, &Actor::Human)?;
    let message = full_message(
        "copy: settings for the agent's copy",
        &Actor::Human,
        "copy",
        &[],
    );
    repo.commit(Some("HEAD"), &by, &by, &message, &tree, &[&head])?;
    Ok(())
}

impl History {
    /// Makes a copy of the vault as its newest commit has it in `folder`,
    /// which is empty or not there. `own` gives files other bytes in the copy
    /// (None: the copy goes without the file). The caller holds the write lock.
    pub(crate) fn copy_to(&self, folder: &Path, own: &[(&str, Option<Vec<u8>>)]) -> Result<()> {
        let source = self.repo();
        let head = source.head()?.peel_to_commit()?.id();
        let branch = if source.head_detached()? {
            "main".to_owned()
        } else {
            source.head()?.shorthand().unwrap_or("main").to_owned()
        };
        let mut options = RepositoryInitOptions::new();
        // Without the computer's template, which may bring hooks.
        options.external_template(false).initial_head(&branch);
        let repo = Repository::init_opts(folder, &options)?;
        fs::write(
            folder.join(MARKER),
            "A copy of a vault that KastenFlow made for an agent. KastenFlow removes it.\n",
        )?;
        keep_line_endings(&repo)?;
        // A link in the vault could lead an agent back into it: here it is a
        // small file that says where it led.
        repo.config()?
            .open_level(git2::ConfigLevel::Local)?
            .set_bool("core.symlinks", false)?;
        link_files(&source.path().join("objects"), &repo.path().join("objects"))?;
        for file in ["shallow", "info/exclude"] {
            copy_if_there(&source.path().join(file), &repo.path().join(file))?;
        }
        drop(repo);
        // Opened anew: it has all the objects now, and reads its settings again.
        let repo = super::open_here(folder)?;
        repo.reference(&format!("refs/heads/{branch}"), head, true, "copy")?;
        let mut checkout = CheckoutBuilder::new();
        // Byte for byte what history holds, whatever the attributes say.
        checkout.force().disable_filters(true);
        repo.checkout_head(Some(&mut checkout))?;
        if !own.is_empty() {
            set_own(&repo, folder, own)?;
        }
        Ok(())
    }

    /// The files of the commit `rev` with the ids of their bytes, without what
    /// is left out of a copy's changes. A link is a file here, as in the copy.
    pub(crate) fn file_ids(&self, rev: &str) -> Result<BTreeMap<String, String>> {
        let repo = self.repo();
        let tree = repo.revparse_single(rev)?.peel_to_commit()?.tree()?;
        let mut out = BTreeMap::new();
        list(&repo, &tree, "", &mut out)?;
        Ok(out)
    }

    /// The bytes with this id.
    pub(crate) fn bytes_of(&self, id: &str) -> Result<Vec<u8>> {
        Ok(self
            .repo()
            .find_blob(Oid::from_str(id)?)?
            .content()
            .to_vec())
    }

    /// The files in the copy at `folder` now. The vault's own ignore lists say
    /// what is no part of it (the agent can write the copy's), except for the
    /// files in `before`, which history has. No link is followed.
    pub(crate) fn seen_in(
        &self,
        folder: &Path,
        before: &BTreeMap<String, String>,
    ) -> Result<CopySeen> {
        let repo = self.repo();
        let mut seen = CopySeen::default();
        look_below(&repo, folder, "", before, &mut seen)?;
        // The files history has in a folder that is ignored as a whole.
        let copy = crate::vault::Vault::open(folder)?;
        for path in before.keys() {
            if !seen.files.contains_key(path)
                && !seen.unknown(path)
                && repo.is_path_ignored(path).unwrap_or(false)
                && let Ok(file) = copy.tracked_file(path)
                && fs::symlink_metadata(&file).is_ok_and(|meta| meta.is_file())
            {
                note_file(&file, path.clone(), &mut seen);
            }
        }
        Ok(seen)
    }
}

fn list(
    repo: &Repository,
    tree: &Tree<'_>,
    prefix: &str,
    out: &mut BTreeMap<String, String>,
) -> Result<()> {
    for entry in tree {
        // A name that is no text has no path here, and is left alone.
        let Ok(name) = std::str::from_utf8(entry.name_bytes()) else {
            continue;
        };
        let path = format!("{prefix}{name}");
        if passed_over(&path) {
            continue;
        }
        match entry.kind() {
            Some(ObjectType::Tree) => {
                let below = repo.find_tree(entry.id())?;
                list(repo, &below, &format!("{path}/"), out)?;
            }
            Some(ObjectType::Blob) => {
                out.insert(path, entry.id().to_string());
            }
            _ => {}
        }
    }
    Ok(())
}

fn note_file(file: &Path, path: String, seen: &mut CopySeen) {
    match Oid::hash_file(ObjectType::Blob, file) {
        Ok(id) => {
            seen.files.insert(path, id.to_string());
        }
        // Gone since it was listed is gone; anything else is there and not known.
        Err(err) if err.code() == ErrorCode::NotFound => {}
        Err(_) => seen.odd.push(path),
    }
}

fn look_below(
    repo: &Repository,
    root: &Path,
    dir: &str,
    before: &BTreeMap<String, String>,
    seen: &mut CopySeen,
) -> Result<()> {
    let entries = match fs::read_dir(root.join(dir)) {
        Ok(entries) => entries,
        // The copy itself has to be read; a folder in it that cannot be is told.
        Err(err) if dir.is_empty() => return Err(err.into()),
        Err(_) => {
            seen.odd.push(dir.to_owned());
            return Ok(());
        }
    };
    let within = |name: &str| match dir {
        "" => name.to_owned(),
        dir => format!("{dir}/{name}"),
    };
    for entry in entries {
        let entry = entry?;
        let name = match entry.file_name().into_string() {
            Ok(name) => name,
            Err(name) => {
                seen.odd.push(within(&name.to_string_lossy()));
                continue;
            }
        };
        let path = within(&name);
        if name.eq_ignore_ascii_case(".git") || passed_over(&path) {
            continue;
        }
        let kind = entry.file_type()?;
        let asked = if kind.is_dir() {
            format!("{path}/")
        } else {
            path.clone()
        };
        if !before.contains_key(&path) && repo.is_path_ignored(&asked).unwrap_or(false) {
            continue;
        }
        if kind.is_dir() {
            look_below(repo, root, &path, before, seen)?;
        } else if kind.is_file() {
            note_file(&entry.path(), path, seen);
        } else {
            seen.odd.push(path);
        }
    }
    Ok(())
}
