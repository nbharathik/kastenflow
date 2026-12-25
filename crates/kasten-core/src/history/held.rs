//! What History holds and what it is told to leave out, for an op that moves
//! a folder as a whole: a file History never had must not get into it because
//! it moved, or a private file would go to the backup with the next push.

use std::collections::{BTreeSet, HashSet};
use std::fs;
use std::path::Path;

use git2::{Index, Repository, StatusOptions, StatusShow};

use super::History;
use super::folder::{LOCAL_FILES, add_lines, local_only};
use super::merging::trashed_from;
use crate::error::Result;
use crate::rollback::Rollback;

/// A vault path as one line of an ignore list, for that file or folder alone.
fn ignore_line(path: &str) -> String {
    let mut line = String::from("/");
    for c in path.chars() {
        if matches!(c, '\\' | '*' | '?' | '[') {
            line.push('\\');
        }
        line.push(c);
    }
    // A space at the end is only read when it is marked.
    if line.ends_with(' ') {
        line.insert(line.len() - 1, '\\');
    }
    line
}

impl History {
    /// `paths` in two: the ones History has, and the others.
    pub(crate) fn held(&self, paths: Vec<String>) -> Result<(Vec<String>, Vec<String>)> {
        let repo = self.repo();
        let index = Self::fresh_index(&repo)?;
        Ok(paths
            .into_iter()
            .partition(|path| index.get_path(Path::new(path), 0).is_some()))
    }

    /// Whether the person's own ignore list keeps the file at `path` out: it
    /// names the file, or where one in the trash came from, and history never
    /// had it. One that history has goes on being kept, as git does it.
    pub(super) fn kept_out(repo: &Repository, index: &Index, path: &str) -> bool {
        let from = trashed_from(path).unwrap_or(path);
        !from.starts_with(".kasten/")
            && [path, from]
                .iter()
                .all(|at| index.get_path(Path::new(at), 0).is_none())
            && repo.is_path_ignored(from).unwrap_or(false)
    }

    /// Those of the notes at `paths` that the ignore lists keep out of history,
    /// for the person to know that no version and no backup has them.
    pub(crate) fn notes_kept_out(&self, paths: HashSet<String>) -> Result<Vec<String>> {
        if !self.has_own_rules() && !self.has_rules_beside(&paths) {
            return Ok(Vec::new());
        }
        let repo = self.repo();
        let index = Self::fresh_index(&repo)?;
        let mut out: Vec<String> = paths
            .into_iter()
            .filter(|path| Self::kept_out(&repo, &index, path))
            .collect();
        out.sort();
        Ok(out)
    }

    /// Whether an ignore list has a line that KastenFlow did not put there.
    fn has_own_rules(&self) -> bool {
        [".gitignore", ".git/info/exclude"].iter().any(|list| {
            fs::read_to_string(self.root.join(list)).is_ok_and(|text| {
                text.lines().map(str::trim).any(|line| {
                    !line.is_empty()
                        && !line.starts_with('#')
                        && !LOCAL_FILES.lines().any(|own| own.trim() == line)
                })
            })
        })
    }

    /// Whether a folder with one of the notes at `paths` in it brings an ignore
    /// list along, as a cloned project does.
    fn has_rules_beside(&self, paths: &HashSet<String>) -> bool {
        let folders: HashSet<&Path> = paths
            .iter()
            .flat_map(|path| Path::new(path).ancestors().skip(1))
            .filter(|folder| !folder.as_os_str().is_empty())
            .collect();
        folders
            .into_iter()
            .any(|folder| self.root.join(folder).join(".gitignore").is_file())
    }

    /// Which of the files at `paths` the ignore lists leave out.
    pub(crate) fn ignored(&self, paths: &[String]) -> Result<Vec<String>> {
        let repo = self.repo();
        let mut out = Vec::new();
        for path in paths {
            if repo.is_path_ignored(path)? {
                out.push(path.clone());
            }
        }
        Ok(out)
    }

    /// What the ignore lists leave out of the folder `dir` (a vault path):
    /// each such file, or a folder (its path ending in `/`) when all of it is.
    /// For a folder in the trash, which `was` elsewhere before, a list that
    /// leaves out the trash itself says nothing about the project: then only
    /// what is left out where it was counts.
    pub(crate) fn left_out_of(&self, dir: &str, was: Option<&str>) -> Result<Vec<String>> {
        let mut out = Vec::new();
        let repo = self.repo();
        let trash_is_out = was.is_some() && repo.is_path_ignored(format!("{dir}/"))?;
        let mut waiting = vec![format!("{dir}/")];
        while let Some(path) = waiting.pop() {
            let left_out_before = match was {
                Some(was) => repo.is_path_ignored(format!("{was}{}", &path[dir.len()..]))?,
                None => false,
            };
            if left_out_before || (!trash_is_out && repo.is_path_ignored(&path)?) {
                out.push(path);
                continue;
            }
            let Some(folder) = path.strip_suffix('/') else {
                continue;
            };
            for entry in fs::read_dir(self.root.join(folder))? {
                let entry = entry?;
                let name = entry.file_name().to_string_lossy().into_owned();
                let end = if entry.file_type()?.is_dir() { "/" } else { "" };
                waiting.push(format!("{path}{name}{end}"));
            }
        }
        out.sort();
        Ok(out)
    }

    /// Every file the ignore lists leave out of the whole vault. KastenFlow's
    /// own files for this computer are not named: they are nobody's work.
    pub(crate) fn left_out_everywhere(&self) -> Result<BTreeSet<String>> {
        let repo = self.repo();
        let mut options = StatusOptions::new();
        options
            .show(StatusShow::Workdir)
            .include_untracked(false)
            .include_ignored(true)
            .recurse_ignored_dirs(true)
            .exclude_submodules(true);
        Ok(repo
            .statuses(Some(&mut options))?
            .iter()
            .filter(|entry| entry.status().is_ignored())
            .map(|entry| String::from_utf8_lossy(entry.path_bytes()).into_owned())
            .filter(|path| !local_only(path))
            .collect())
    }

    /// Keeps `paths` (as `left_out_of` names them) out of History where they
    /// are about to go: the next look at the vault, also one after the program
    /// stopped half way, must not find them there without a rule. A rule for
    /// the name goes wherever a file goes; one for the folder it was in does
    /// not, so a line for the new place is added to the repository's own ignore
    /// list, which stays on this computer as the files do. Noted in `done`.
    pub(crate) fn keep_out(&self, paths: &[String], done: &mut Rollback) -> Result<()> {
        let mut lines = Vec::new();
        {
            let repo = self.repo();
            for path in paths {
                if !repo.is_path_ignored(path)? {
                    lines.push(ignore_line(path));
                }
            }
        }
        if lines.is_empty() {
            return Ok(());
        }
        let list = self.root.join(".git/info/exclude");
        let before = crate::in_use::read_if_there(&list)?;
        add_lines(&list, lines.iter().map(String::as_str))?;
        match before {
            Some(before) => done.replaced(&list, before),
            None => done.made(&list),
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_is_written_so_that_it_only_means_itself() {
        assert_eq!(ignore_line("a/b.md"), "/a/b.md");
        assert_eq!(ignore_line("a/[b]*?.md"), "/a/\\[b]\\*\\?.md");
        assert_eq!(ignore_line("a/!b/"), "/a/!b/");
        assert_eq!(ignore_line("a/b "), "/a/b\\ ");
    }
}
