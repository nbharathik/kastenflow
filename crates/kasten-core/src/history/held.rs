//! What History holds and what it is told to leave out, for an op that moves
//! a folder as a whole: a file History never had must not get into it because
//! it moved, or a private file would go to the backup with the next push.

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use git2::{StatusOptions, StatusShow};

use super::History;
use super::folder::{add_lines, local_only};
use crate::error::Result;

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

    /// What the ignore lists leave out of the folder `dir` (a vault path):
    /// each such file, or a folder (its path ending in `/`) when all of it is.
    pub(crate) fn left_out_of(&self, dir: &str) -> Result<Vec<String>> {
        let mut out = Vec::new();
        let repo = self.repo();
        let mut waiting = vec![format!("{dir}/")];
        while let Some(path) = waiting.pop() {
            if repo.is_path_ignored(&path)? {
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
    pub(crate) fn ignored(&self) -> Result<BTreeSet<String>> {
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
    /// are now. A rule for the name goes wherever a file goes; one for the
    /// folder it was in does not, so a line for the new place is added to the
    /// repository's own ignore list, which stays on this computer as the files do.
    pub(crate) fn keep_out(&self, paths: &[String]) -> Result<()> {
        let mut lines = Vec::new();
        {
            let repo = self.repo();
            for path in paths {
                if !repo.is_path_ignored(path)? {
                    lines.push(ignore_line(path));
                }
            }
        }
        add_lines(
            &self.root.join(".git/info/exclude"),
            lines.iter().map(String::as_str),
        )?;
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
