//! A paper packed to hand in: the files its folder and the vault give it, read
//! for `latex::pack`. Nothing is written; the caller makes the archive.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use super::Kasten;
use crate::error::{Error, Result};
use crate::latex::pack::{Content, PackReport, PackSource, pack};
use crate::latex::{LatexDoc, MACROS_FILE, MACROS_NAME, build_dir, is_link};

/// The vault's bibliography, and the name a build has it by.
const VAULT_BIB: &str = "sources/references.bib";
const BIB_NAME: &str = "references.bib";
const MOST_FILES: usize = 5000;
const DEEPEST: usize = 24;
/// The largest file read as text.
const MOST_TEXT: u64 = 8 * 1024 * 1024;

/// A file of the archive: copied from the disk, or written from a text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PaperFile {
    File(PathBuf),
    Text(String),
}

/// A paper ready to be written as an archive, by name.
#[derive(Debug)]
pub struct PaperPack {
    pub files: Vec<(String, PaperFile)>,
    pub report: PackReport,
}

/// The plain files below `dir`, with their sizes; no link is followed and hidden entries stay out.
fn walk(dir: &Path, rel: &str, depth: usize, out: &mut BTreeMap<String, u64>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(name) = name.to_str().filter(|n| !n.starts_with('.')) else {
            continue;
        };
        let Ok(meta) = fs::symlink_metadata(entry.path()) else {
            continue;
        };
        if is_link(&meta) || out.len() >= MOST_FILES {
            continue;
        }
        let below = if rel.is_empty() {
            name.to_owned()
        } else {
            format!("{rel}/{name}")
        };
        if meta.is_dir() && depth < DEEPEST {
            walk(&entry.path(), &below, depth + 1, out);
        } else if meta.is_file() {
            out.insert(below, meta.len());
        }
    }
}

fn text_at(path: &Path) -> Option<String> {
    let meta = fs::symlink_metadata(path).ok()?;
    if is_link(&meta) || !meta.is_file() || meta.len() > MOST_TEXT {
        return None;
    }
    fs::read_to_string(path).ok()
}

/// The names the record of a build (`.fls`) says it read, relative to the document's folder.
fn read_by_build(record: &str, tree: &Path) -> BTreeSet<String> {
    let tree = tree.to_string_lossy().replace('\\', "/");
    record
        .lines()
        .filter_map(|line| line.strip_prefix("INPUT "))
        .map(|name| {
            let name = name.trim().replace('\\', "/");
            let below = name.strip_prefix(&format!("{tree}/")).map(str::to_owned);
            below.unwrap_or(name).trim_start_matches("./").to_owned()
        })
        .collect()
}

impl Kasten {
    /// What the paper in `folder` is made of, to hand in, with what there is to look at first.
    pub fn pack_paper(&self, folder: &str, without_comments: bool) -> Result<PaperPack> {
        let folder = folder.trim_end_matches('/');
        let doc = self
            .latex_docs()?
            .into_iter()
            .find(|d| d.folder == folder)
            .ok_or_else(|| Error::NotFound(folder.to_owned()))?;
        let root = self.vault.root();
        let base = root.join(&doc.folder);
        let mut files = BTreeMap::new();
        walk(&base, "", 0, &mut files);
        // What a build is given besides the folder: the vault's bibliography and the maths commands.
        let given = given(&doc, root, &files);
        for (name, path) in &given {
            files.insert(
                (*name).to_owned(),
                fs::metadata(path).map_or(0, |m| m.len()),
            );
        }
        let place = |name: &str| {
            given
                .iter()
                .find(|(n, _)| *n == name)
                .map_or_else(|| base.join(name), |(_, path)| path.clone())
        };
        let build = root.join(build_dir(&doc.folder));
        let stem = Path::new(&doc.main)
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_default();
        let used = text_at(&build.join("out").join(format!("{stem}.fls")))
            .map(|record| read_by_build(&record, &build.join("tree")))
            .unwrap_or_default();
        let mut made = pack(&PackSource {
            main: &doc.main,
            files: &files,
            text: &|name| text_at(&place(name)),
            used: &used,
            without_comments,
        });
        made.report
            .left_out
            .retain(|name| !given.iter().any(|(n, _)| n == name));
        let files = made
            .files
            .into_iter()
            .map(|(name, content)| {
                let packed = match content {
                    Content::AsItIs => PaperFile::File(place(&name)),
                    Content::Text(text) => PaperFile::Text(text),
                };
                (name, packed)
            })
            .collect();
        Ok(PaperPack {
            files,
            report: made.report,
        })
    }
}

/// The files a build lays beside the document, where the folder has none of its own.
fn given(
    doc: &LatexDoc,
    root: &Path,
    files: &BTreeMap<String, u64>,
) -> Vec<(&'static str, PathBuf)> {
    let mut out = Vec::new();
    let mut add = |name: &'static str, path: &str| {
        let path = root.join(path);
        let plain = fs::symlink_metadata(&path).is_ok_and(|m| !is_link(&m) && m.is_file());
        if plain {
            out.push((name, path));
        }
    };
    if doc.bibliography == "vault" {
        add(BIB_NAME, VAULT_BIB);
    }
    if !files.contains_key(MACROS_NAME) {
        add(MACROS_NAME, MACROS_FILE);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_record_of_a_build_names_files_below_the_document() {
        let record = "PWD /v/tree\nINPUT /usr/share/article.cls\nINPUT ./main.tex\nINPUT /v/tree/figs/a.pdf\nOUTPUT main.pdf\n";
        let read = read_by_build(record, Path::new("/v/tree"));
        assert!(read.contains("main.tex") && read.contains("figs/a.pdf"));
        assert!(!read.contains("main.pdf"));
    }
}
