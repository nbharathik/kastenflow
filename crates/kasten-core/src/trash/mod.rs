//! The trash: what `trash_note` moved to `.trash/<time>/<path>`, notes,
//! boards, decks, files of `assets/` and whole projects, listed and put back. Each trashing gets
//! a folder of its own, so a page and the sub-pages that went with it, or a
//! project and all of its folder, stay together: the list shows the page,
//! and putting it back brings them all. Nothing here deletes anything.

mod contents;
mod follow;
mod merge;
mod moving_in;
pub(crate) mod naming;
mod project;
mod restore;
mod source;
mod together;
mod veiled;

pub use contents::ProjectContents;
pub(crate) use merge::{Taken, merge_into};
pub(crate) use moving_in::{
    free_stamp, trash_all, trash_animation, trash_assets, trash_collection, trash_pdf,
    trash_smart_file, trash_with_folders,
};
pub(crate) use restore::{bring_back, bring_back_asset, remove_empty, restore_pdf, tidy};
pub(crate) use source::trash_source_file;
pub(crate) use together::Together;
pub(crate) use veiled::Veiled;

use std::fs;
use std::path::Path;

use serde::Serialize;

use crate::board::Canvas;
use crate::error::{Error, Result};
use crate::note::{NoteMeta, meta_for};
use crate::studio::folder_of_page;
use crate::vault::Vault;

pub use restore::{
    restore_animation, restore_board, restore_collection, restore_deck, restore_diagram,
    restore_note, restore_note_with_sub_pages, restore_smart_file,
};

/// What the trash holds: notes, boards, decks and diagrams (the source, and
/// the picture that goes with it). Saved collections (`views/*.yaml`) go to
/// it too, by their own path check, not by the ending alone: no other
/// `.yaml` file can be trashed.
const KINDS: [&str; 6] = [
    ".md",
    ".canvas",
    ".deck",
    crate::diagrams::EXT,
    crate::diagrams::SIDECAR_EXT,
    crate::animation::EXT,
];

/// Whether `original` is where a file of `assets/` is kept: a picture or any
/// other file, not a sidecar or something else in a hidden folder.
pub(crate) fn is_asset(original: &str) -> bool {
    original.starts_with("assets/")
        && original
            .split('/')
            .all(|part| !part.is_empty() && !part.starts_with('.'))
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trashed {
    /// Where the note is now, relative to the vault: `.trash/<time>/<path>`.
    pub trashed: String,
    /// Where it was.
    pub original: String,
    pub title: String,
    /// The trash folder's time stamp, such as `20260924T080000Z`.
    pub when: String,
    /// How many sub-pages went to the trash with it; they come back with it.
    pub inside: usize,
    /// For a project, all that went with its page and comes back with it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project: Option<ProjectContents>,
}

/// Where a path in the trash was before: `.trash/<time>/<path>` is `<path>`.
pub(crate) fn original_of(trashed: &str) -> &str {
    trashed
        .strip_prefix(".trash/")
        .and_then(|rest| rest.split_once('/'))
        .map_or(trashed, |(_, original)| original)
}

/// Where the file or folder that was at `original` is in the trash folder
/// `when`.
fn in_stamp(when: &str, original: &str) -> String {
    format!(".trash/{when}/{original}")
}

/// The files below `dir` that the trash lists. A folder that cannot be read
/// hides nothing but itself.
fn walk(dir: &Path, rel: &str, out: &mut Vec<String>) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = format!("{rel}/{name}");
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            // A smart page's folder is not a list of pages: it comes and goes with its page.
            if !crate::companions::in_folder(&format!("{path}/x")) {
                walk(&entry.path(), &path, out);
            }
        } else if kind.is_file()
            && (KINDS
                .iter()
                .any(|ext| crate::note_name::ends_in(&name, ext))
                || crate::collections::is_path(path.trim_start_matches('/'))
                || is_asset(path.trim_start_matches('/'))
                || is_pdf(path.trim_start_matches('/')))
        {
            out.push(path.trim_start_matches('/').to_owned());
        }
    }
}

fn name_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

/// Whether `original` is a PDF of `sources/`. Any other PDF is only listed
/// with the project it went with.
fn is_pdf(original: &str) -> bool {
    crate::sources::sidecar_of(original).is_ok()
}

/// The highlights file that went to the trash with the PDF at `pdf`, when it
/// is there and can be read.
fn pdf_marks(pdf: &Path) -> Option<crate::sources::Sidecar> {
    let marks = pdf.with_extension(&crate::companions::HIGHLIGHTS[1..]);
    crate::sources::Sidecar::parse(&fs::read_to_string(marks).ok()?).ok()
}

/// What to show of a trashed PDF, which is no text itself: the passages
/// marked in it, with their comments, as quotations.
fn marks_text(pdf: &Path) -> String {
    let highlights = pdf_marks(pdf).map_or_else(Vec::new, |marks| marks.highlights());
    let quotes: Vec<String> = crate::sources::passages(&highlights)
        .into_iter()
        .map(|passage| {
            let h = passage.highlight;
            let quote = format!("> {}", crate::sources::one_line(&h.text));
            h.comment
                .map_or(quote.clone(), |said| format!("{quote}\n\n{said}"))
        })
        .collect();
    if quotes.is_empty() {
        return "A PDF without highlights.\n".to_owned();
    }
    format!("{}\n", quotes.join("\n\n"))
}

/// A trashed file's title: a note's, a board's, a deck's, a diagram's, a
/// collection's name, or the file name.
fn title_of(stamp_dir: &Path, original: &str, meta: Option<&NoteMeta>) -> String {
    if let Some(meta) = meta {
        return meta.title.clone();
    }
    if original.ends_with(crate::diagrams::EXT) || original.ends_with(crate::diagrams::SIDECAR_EXT)
    {
        return crate::diagrams::title_of(original);
    }
    let name = name_of(original);
    let kept = KINDS
        .iter()
        .any(|ext| crate::note_name::ends_in(original, ext));
    if is_asset(original) && !kept {
        return name.to_owned();
    }
    if is_pdf(original) {
        return pdf_marks(&stamp_dir.join(original))
            .and_then(|marks| marks.title().map(str::to_owned))
            .unwrap_or_else(|| name_of(original)[..name_of(original).len() - 4].to_owned());
    }
    let text = fs::read_to_string(stamp_dir.join(original)).unwrap_or_default();
    if crate::collections::is_path(original) {
        return crate::collections::name_of(original, &text);
    }
    if crate::animation::is_path(original)
        && let Ok(file) = crate::animation::read(&text)
    {
        return file.title().to_owned();
    }
    if original.ends_with(".deck") {
        return crate::deck::head_of(&text)
            .ok()
            .and_then(|head| head.title)
            .filter(|title| !title.trim().is_empty())
            .unwrap_or_else(|| name.trim_end_matches(".deck").to_owned());
    }
    Canvas::parse(&text)
        .ok()
        .and_then(|c| c.title().map(str::to_owned))
        .unwrap_or_else(|| name.trim_end_matches(".canvas").to_owned())
}

/// A trashed note's metadata, by its original path. One that cannot be read
/// has the metadata of an empty one, so it is still listed.
fn meta_in(stamp_dir: &Path, original: &str) -> NoteMeta {
    let text = crate::note_text::read(&stamp_dir.join(original)).unwrap_or_default();
    meta_for(original, &text, 0)
}

/// Every note in the trash folder `when`, by its original path.
fn notes_of(vault: &Vault, when: &str) -> Result<Vec<NoteMeta>> {
    let stamp_dir = vault.root().join(".trash").join(when);
    let mut files = Vec::new();
    walk(&stamp_dir, "", &mut files);
    Ok(files
        .iter()
        .filter(|original| crate::note_name::is_note(original))
        .map(|original| meta_in(&stamp_dir, original))
        .collect())
}

/// The text of a note, board or deck in the trash, to look at before it comes
/// back; for a PDF, what was marked in it. Only a file inside `.trash/`, of the
/// kinds the trash holds.
pub fn read_trashed(vault: &Vault, trashed: &str) -> Result<String> {
    let inside = trashed
        .strip_prefix(".trash/")
        .and_then(|rest| rest.split_once('/'))
        .is_some_and(|(stamp, rel)| {
            !stamp.is_empty()
                && (KINDS.iter().any(|ext| crate::note_name::ends_in(rel, ext))
                    || crate::collections::is_path(rel)
                    || is_pdf(rel))
        });
    if !inside {
        return Err(Error::InvalidPath(trashed.to_owned()));
    }
    let path = vault.tracked_file(trashed)?;
    if !path.is_file() {
        return Err(Error::NotFound(trashed.to_owned()));
    }
    if is_pdf(original_of(trashed)) {
        return Ok(marks_text(&path));
    }
    Ok(crate::note_text::read(&path)?)
}

/// Every note, board, deck and project in the trash, most recently trashed
/// first. A sub-page that went with its parent is not listed apart: it is
/// counted in its parent's `inside`. Neither is anything in the folder of a
/// project that went whole: the project's own row counts it.
pub fn list_trash(vault: &Vault) -> Result<Vec<Trashed>> {
    let root = vault.root().join(".trash");
    if !root.is_dir() {
        return Ok(vec![]);
    }
    let mut out = Vec::new();
    for stamp in fs::read_dir(&root)?.flatten() {
        if stamp.file_type().is_ok_and(|kind| kind.is_dir()) {
            let when = stamp.file_name().to_string_lossy().into_owned();
            if fs::read_dir(stamp.path()).is_err() {
                vault.note_unread(format!(".trash/{when}"));
                continue;
            }
            list_stamp(vault, &stamp.path(), &when, &mut out)?;
        }
    }
    out.sort_by(|a, b| {
        b.when
            .cmp(&a.when)
            .then_with(|| a.original.cmp(&b.original))
    });
    Ok(out)
}

/// The rows of one trash folder, `.trash/<when>`.
fn list_stamp(vault: &Vault, dir: &Path, when: &str, out: &mut Vec<Trashed>) -> Result<()> {
    let mut paths = Vec::new();
    walk(dir, "", &mut paths);
    let files: Vec<(String, Option<NoteMeta>)> = paths
        .into_iter()
        .map(|original| {
            let meta = crate::note_name::is_note(&original).then(|| meta_in(dir, &original));
            (original, meta)
        })
        .collect();
    let together = Together::new(
        files
            .iter()
            .map(|(original, meta)| (original.as_str(), meta.as_ref()))
            .collect(),
    );
    for (i, with) in together.shown() {
        let (original, meta) = &files[i];
        // A diagram's picture goes and comes back with its source: it is
        // not a thing of its own while the source is in the same folder.
        if original.strip_suffix(".svg").is_some_and(|source| {
            source.ends_with(crate::diagrams::EXT) && files.iter().any(|(o, _)| o == source)
        }) {
            continue;
        }
        let project = folder_of_page(original).map(|name| {
            let folder = in_stamp(when, &format!("projects/{name}"));
            let mut paths = crate::companions::members(vault, &folder);
            // The pages that were filed elsewhere.
            paths.extend(
                with.iter()
                    .map(|&i| in_stamp(when, &files[i].0))
                    .filter(|path| !path.starts_with(&format!("{folder}/"))),
            );
            ProjectContents::of(&folder, &paths)
        });
        out.push(Trashed {
            trashed: in_stamp(when, original),
            title: title_of(dir, original, meta.as_ref()),
            original: original.clone(),
            when: when.to_owned(),
            inside: project.map_or(with.len() - 1, |contents| contents.pages),
            project,
        });
    }
    Ok(())
}
