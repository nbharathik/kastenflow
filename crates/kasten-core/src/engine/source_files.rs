//! A PDF's file, renamed, put in the trash and brought back, always with its
//! highlights file. After a rename everything that names the PDF follows
//! (engine/source_links.rs). Each is one commit, all of it or nothing.

use std::fs;

use serde::Serialize;

use super::bibliography::person_only;
use super::source_links::{at, relink_boards, relink_decks, relink_figures, relink_notes};
use super::sources::{check_source, read_sidecar, stem, unreadable, walk_pdfs};
use super::trashing::or_put_back;
use super::{Change, Kasten};
use crate::bib::MANAGED;
use crate::companions::HIGHLIGHTS;
use crate::error::{Error, Result};
use crate::history::Actor;
use crate::ops::folder_of;
use crate::rollback::Rollback;
use crate::slug::slugify;
use crate::sources::{Moved, Sidecar, sidecar_of};
use crate::time::Instant;
use crate::vault::Vault;

/// The longest title a PDF is given, in characters.
const MAX_TITLE: usize = 300;

/// What renaming a PDF did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceRenamed {
    /// Where the PDF is now.
    pub path: String,
    pub title: String,
    /// The pages whose links and paths follow it now.
    pub relinked: Vec<String>,
    /// The commit, which undo takes back; None when nothing changed, and when
    /// History does not hold the PDF and so could not bring it back.
    pub commit: Option<String>,
}

/// The PDF's file extension as written, `.pdf` or `.PDF`.
pub(super) fn extension(source: &str) -> &str {
    &source[source.len() - ".pdf".len()..]
}

/// `a/b` of `a/b.pdf`.
fn without_extension(source: &str) -> &str {
    &source[..source.len() - ".pdf".len()]
}

/// Whether nothing stands at a PDF's `path` or would share its highlights
/// file: no PDF in either spelling, no highlights file, no note of that name.
fn is_free(vault: &Vault, path: &str) -> bool {
    let base = without_extension(path);
    [".pdf", ".PDF", HIGHLIGHTS, ".md"]
        .iter()
        .all(|ext| fs::symlink_metadata(vault.root().join(format!("{base}{ext}"))).is_err())
}

fn free_name(vault: &Vault, dir: &str, name: &str, ext: &str) -> String {
    (1..)
        .map(|n| match n {
            1 => format!("{dir}/{name}{ext}"),
            n => format!("{dir}/{name}-{n}{ext}"),
        })
        .find(|path| is_free(vault, path))
        .unwrap_or_default()
}

/// Whether `stem` is the name `slug` gives, or that with a number.
fn follows(stem: &str, slug: &str) -> bool {
    stem == slug
        || stem
            .strip_prefix(slug)
            .and_then(|rest| rest.strip_prefix('-'))
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

/// The PDF's path under its new title; the one it has when that fits or the
/// title has no letters or digits.
fn renamed_path(vault: &Vault, source: &str, title: &str) -> String {
    let slug = slugify(title);
    if follows(stem(source), &slug) || !title.chars().any(char::is_alphanumeric) {
        return source.to_owned();
    }
    let wanted = format!("{}/{slug}{}", folder_of(source), extension(source));
    // On a disk that ignores case, a name that differs only in case is the
    // file itself and not another one in the way.
    let same = |a: &str, b: &str| {
        let real = |path: &str| fs::canonicalize(vault.root().join(path)).ok();
        real(a).is_some() && real(a) == real(b)
    };
    if same(source, &wanted) {
        return wanted;
    }
    free_name(vault, folder_of(source), &slug, extension(source))
}

/// The files of `source`: the PDF, and its highlights file if it has one.
fn files_of(vault: &Vault, source: &str) -> Result<Vec<String>> {
    let marks = sidecar_of(source)?;
    let there = vault.file_of(&marks, &[HIGHLIGHTS])?.is_file();
    Ok(std::iter::once(source.to_owned())
        .chain(there.then_some(marks))
        .collect())
}

impl Kasten {
    /// Gives the PDF at `source` the title `title`, and its file and its
    /// highlights file the name that follows from it. What names the PDF in
    /// the vault follows. If any step fails, all is put back.
    pub fn rename_source(
        &self,
        actor: &Actor,
        source: &str,
        title: &str,
        now: Instant,
    ) -> Result<SourceRenamed> {
        person_only(actor, "Renaming a PDF")?;
        let title = title.trim();
        if title.is_empty()
            || title.chars().count() > MAX_TITLE
            || title.chars().any(char::is_control)
        {
            return Err(Error::Invalid(format!(
                "A title needs some text on one line, at most {MAX_TITLE} characters"
            )));
        }
        check_source(&self.vault, source)?;
        self.commit_waiting()?;
        let mut unnamed = Vec::new();
        let (renamed, commit) =
            self.apply_committing(actor, "rename_source", false, now.millis, &[], |vault| {
                check_source(vault, source)?;
                let car = read_sidecar(vault, source)
                    .map_err(|err| Error::Invalid(unreadable(source, &err)))?;
                let mut car = car.unwrap_or_else(|| Sidecar::new(stem(source)));
                let old = car.title().unwrap_or_else(|| stem(source)).to_owned();
                let mut value = SourceRenamed {
                    path: source.to_owned(),
                    title: title.to_owned(),
                    relinked: Vec::new(),
                    commit: None,
                };
                if old == title {
                    return Ok(Change {
                        message: String::new(),
                        paths: vec![],
                        value,
                    });
                }
                car.set_title(title);
                value.path = renamed_path(vault, source, title);
                let mut done = Rollback::default();
                let paths = match self.rename_steps(vault, source, &car, &mut value, &mut done) {
                    Ok(paths) => paths,
                    Err(err) => {
                        done.put_back();
                        return Err(err);
                    }
                };
                // A PDF that History never had stays out of it.
                let held = self.in_history(vec![source.to_owned()])?.1.is_empty();
                let (paths, out) = paths
                    .into_iter()
                    .partition(|p| held || (*p != source && *p != value.path));
                unnamed = out;
                Ok(Change {
                    message: format!("rename: {old} → {title}"),
                    paths,
                    value,
                })
            })?;
        self.moved_unnamed(&unnamed);
        Ok(SourceRenamed {
            commit: commit.filter(|_| unnamed.is_empty()),
            ..renamed
        })
    }

    /// The steps of a rename, each noted in `done`; every path they touched.
    fn rename_steps(
        &self,
        vault: &Vault,
        source: &str,
        car: &Sidecar,
        value: &mut SourceRenamed,
        done: &mut Rollback,
    ) -> Result<Vec<String>> {
        let marks = sidecar_of(source)?;
        let file = vault.file_of(&marks, &[HIGHLIGHTS])?;
        let before = fs::read(&file).ok();
        at(&marks, done.write(&file, car.to_text().as_bytes(), before))?;
        let mut paths = vec![marks.clone()];
        let to = value.path.clone();
        if to == source {
            return Ok(paths);
        }
        let mut pdfs = Vec::new();
        walk_pdfs(&vault.root().join("sources"), "sources", &mut pdfs)?;
        let pdfs: Vec<String> = pdfs.into_iter().map(|(path, _)| path).collect();

        let marks_to = sidecar_of(&to)?;
        // Before the file is there: History must not find it without a rule.
        if !self.in_history(vec![source.to_owned()])?.1.is_empty() {
            self.keep_out(std::slice::from_ref(&to), done)?;
        }
        for (from, to) in [(source, &to), (marks.as_str(), &marks_to)] {
            at(
                from,
                done.rename(&vault.tracked_file(from)?, &vault.tracked_file(to)?),
            )?;
        }
        paths.extend([source.to_owned(), to.clone(), marks_to]);

        let name = |path: &str| path.rsplit('/').next().unwrap_or(path).to_lowercase();
        let unique = pdfs.iter().filter(|p| name(p) == name(source)).count() == 1;
        let moved = Moved::new(source, &to, unique);
        value.relinked = relink_notes(vault, source, &moved, done)?;
        paths.extend(value.relinked.iter().cloned());
        paths.extend(relink_boards(vault, source, &to, &moved, done)?);
        paths.extend(relink_decks(vault, &moved, done)?);
        paths.extend(relink_figures(vault, source, &to, done)?);
        if self.relink_reference(vault, source, &to, &pdfs, (&moved, unique), done)? {
            paths.push(MANAGED.to_owned());
        }
        Ok(paths)
    }

    /// Moves the PDF at `source` and its highlights file to the trash;
    /// returns where the PDF went. Its cards, and the links to it, stay.
    pub fn trash_source(&self, actor: &Actor, source: &str, now: Instant) -> Result<String> {
        person_only(actor, "Moving a PDF to the trash")?;
        self.commit_waiting()?;
        let mut unnamed = Vec::new();
        let trashed = self.apply(actor, "trash_source", false, now.millis, |vault| {
            check_source(vault, source)?;
            // One whose highlights file cannot be read goes all the same.
            let title = read_sidecar(vault, source)
                .ok()
                .flatten()
                .and_then(|car| car.title().map(str::to_owned))
                .unwrap_or_else(|| stem(source).to_owned());
            let files = files_of(vault, source)?;
            let others = self.in_history(files.clone())?.1;
            let before = |stamp: &str, done: &mut Rollback| {
                let there: Vec<String> = others.iter().map(|p| format!("{stamp}/{p}")).collect();
                self.keep_out(&there, done)
            };
            let mut done = Rollback::default();
            let went = crate::trash::trash_pdf(vault, &files, now, &before, &mut done);
            let stamp = or_put_back(went, done)?;
            let moves: Vec<_> = files
                .into_iter()
                .map(|from| (from.clone(), format!("{stamp}/{from}")))
                .collect();
            let value = moves[0].1.clone();
            let (out, named): (Vec<_>, Vec<_>) = moves
                .into_iter()
                .partition(|(from, _)| others.contains(from));
            unnamed = both_ends(out);
            Ok(Change {
                message: format!("trash: {title}"),
                paths: both_ends(named),
                value,
            })
        })?;
        self.moved_unnamed(&unnamed);
        Ok(trashed)
    }

    /// Puts a trashed PDF back with its highlights file, beside its old place
    /// under a free name when that is taken; returns its path.
    pub fn restore_source(&self, actor: &Actor, trashed: &str) -> Result<String> {
        person_only(actor, "Putting a PDF back")?;
        self.commit_waiting()?;
        let now = Instant::now().millis;
        let mut unnamed = Vec::new();
        let path = self.apply(actor, "restore_source", false, now, |vault| {
            let free = |original: &str| {
                let marks = vault.file_of(&sidecar_of(original)?, &[HIGHLIGHTS])?;
                let there = vault.root().join(original).exists() || marks.exists();
                Ok(if there {
                    let (dir, ext) = (folder_of(original), extension(original));
                    free_name(vault, dir, stem(original), ext)
                } else {
                    original.to_owned()
                })
            };
            let before = |moves: &[(String, String)], done: &mut Rollback| {
                let out = self.moves_in_history(moves.to_vec())?.1;
                let back: Vec<String> = out.into_iter().map(|(_, to)| to).collect();
                self.keep_out(&back, done)
            };
            let mut done = Rollback::default();
            let restored = crate::trash::restore_pdf(vault, trashed, free, &before, &mut done)
                .and_then(|moves| Ok((moves[0].1.clone(), self.moves_in_history(moves)?)));
            let (value, (named, out)) = or_put_back(restored, done)?;
            crate::trash::tidy(vault, trashed);
            let title = read_sidecar(vault, &value)
                .ok()
                .flatten()
                .and_then(|car| car.title().map(str::to_owned))
                .unwrap_or_else(|| stem(&value).to_owned());
            unnamed = both_ends(out);
            Ok(Change {
                message: format!("restore: {title}"),
                paths: both_ends(named),
                value,
            })
        })?;
        self.moved_unnamed(&unnamed);
        Ok(path)
    }
}

fn both_ends(moves: Vec<(String, String)>) -> Vec<String> {
    moves
        .into_iter()
        .flat_map(|(from, to)| [from, to])
        .collect()
}
