//! Where history lives: a plain `.git` folder inside the vault whose files
//! all stay there, and which never takes in the files that belong to this
//! computer alone.

use std::path::Path;

use git2::Repository;

use crate::error::{Error, Result};

/// The ignore lines for the files that belong to this computer.
pub(super) const LOCAL_FILES: &str =
    ".kasten/cache/\n.kasten/write.lock\n.kasten-*.tmp\n/.git-damaged-*\n";

/// Kasten's files that belong to this computer, never to history: the
/// cache (the index, with every note's text, and the MCP token), the
/// write lock, a history that was set aside, and a temporary file a write
/// stopped half way left. A repository inside the vault keeps its own files
/// too, so what another computer sends for one is never taken in.
pub(crate) fn local_only(path: &str) -> bool {
    path.starts_with(".kasten/cache/")
        || path == ".kasten/write.lock"
        || path.starts_with(super::aside::ASIDE)
        || path
            .rsplit('/')
            .next()
            .is_some_and(crate::atomic::is_temp_name)
        || in_git_folder(path)
}

/// Whether a folder on the way to `path` is one git keeps its own files in,
/// under any name a system reads as `.git`: with other letters, dots or
/// spaces behind it, its short name on Windows, or letters that are not seen.
pub(crate) fn in_git_folder(path: &str) -> bool {
    path.split(['/', '\\']).any(|part| {
        let plain: String = part
            .chars()
            .filter(|c| {
                !matches!(c, '\u{200c}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{206a}'..='\u{206f}' | '\u{feff}')
            })
            .collect();
        let name = plain.split(':').next().unwrap_or("");
        let name = name.trim_end_matches(['.', ' ']);
        name.eq_ignore_ascii_case(".git") || name.eq_ignore_ascii_case("git~1")
    })
}

/// Whether this system can have no file at `path`: outside Windows a name may
/// hold a `:` ("Screenshot 10:30.png"). Such a file stays in history as the
/// other computer sent it, and is not in the folder here.
pub(crate) fn cannot_be_here(path: &str) -> bool {
    cfg!(windows)
        && (path.contains(['\\', ':']) || path.split('/').any(crate::vault::aliases_on_windows))
}

/// Whether a folder on the way to `path`, or `path` itself, is a link in the
/// vault at `root`: what is behind it is another place, never written.
pub(crate) fn behind_link(root: &Path, path: &str) -> bool {
    let mut at = root.to_owned();
    path.split('/').any(|part| {
        at.push(part);
        std::fs::symlink_metadata(&at).is_ok_and(|meta| meta.is_symlink())
    })
}

/// Whether the vault has a `.git` of its own. It must be a plain folder: a
/// link, or a file naming a repository elsewhere, would take Kasten's
/// commits, and its clean-up of stale locks, into that repository.
pub(super) fn has_git_folder(root: &Path) -> Result<bool> {
    // Git also writes metadata below .git (for example info/exclude).
    // A plain top-level folder alone does not contain those writes.
    let resolved = crate::local_paths::resolve_root(root)?;
    crate::local_paths::check_git(&resolved.join(".git"))?;
    let refuse = |what: &str| {
        Err(Error::Invalid(format!(
            ".git in this vault is {what}. KastenFlow keeps history only in a plain .git folder inside the vault"
        )))
    };
    match std::fs::symlink_metadata(root.join(".git")) {
        Ok(meta) if meta.is_dir() => Ok(true),
        Ok(meta) if meta.file_type().is_symlink() => refuse("a link to somewhere else"),
        Ok(_) => refuse("a file that names a repository somewhere else"),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(err) => Err(err.into()),
    }
}

/// Refuses a repository that works with files outside the vault: its
/// config can name another working folder (`core.worktree`), and a
/// `commondir` file another repository to commit into.
pub(super) fn stays_inside(repo: &Repository, root: &Path) -> Result<()> {
    let same = |a: &Path, b: &Path| match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    };
    let git = root.join(".git");
    if repo.workdir().is_some_and(|dir| same(dir, root))
        && same(repo.path(), &git)
        && same(repo.commondir(), &git)
    {
        return Ok(());
    }
    Err(Error::Invalid(
        ".git in this vault works with files or a repository somewhere else. KastenFlow keeps history only in a plain .git folder inside the vault".into(),
    ))
}

/// Adds the local files to the vault's `.gitignore`, in a repository
/// Kasten starts.
pub(super) fn ignore_local(root: &Path) -> std::io::Result<()> {
    add_lines(&root.join(".gitignore"), LOCAL_FILES.lines())
}

/// Adds the local files to the repository's own ignore list, which stays
/// on this computer, for a repository another tool made: its `.gitignore`
/// is the vault's, and left alone.
pub(super) fn exclude_local(root: &Path) -> std::io::Result<()> {
    add_lines(&root.join(".git/info/exclude"), LOCAL_FILES.lines())
}

/// Adds the ignore lines `file` lacks, keeping what it holds byte for byte,
/// also when it is no UTF-8 text (Windows tools write other encodings). One
/// that cannot be read is an error, not an empty file.
pub(super) fn add_lines<'a>(
    file: &Path,
    lines: impl Iterator<Item = &'a str>,
) -> std::io::Result<()> {
    let mut held = crate::in_use::read_if_there(file)?.unwrap_or_default();
    let existing = String::from_utf8_lossy(&held);
    let missing: String = lines
        .filter(|l| !existing.lines().any(|e| e.trim() == *l))
        .map(|l| format!("{l}\n"))
        .collect();
    if missing.is_empty() {
        return Ok(());
    }
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)?;
    }
    if !held.is_empty() && !held.ends_with(b"\n") {
        held.push(b'\n');
    }
    held.extend_from_slice(missing.as_bytes());
    crate::atomic::write_atomic(file, &held)
}
