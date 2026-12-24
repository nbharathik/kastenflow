//! Writing a plan, inside the engine's lock. Files are created new, and a
//! journal day already here gets the imported day added under a heading. Only
//! what an earlier import of the same folder wrote, and nobody touched since,
//! is written anew. The paths written go into the import's one commit; an
//! import that fails or is stopped part way is put back, so it can be tried
//! again.

use std::fs;

use super::again::ledger_text;
use super::plan::{Plan, Written};
use super::watch::{ImportStage, Watch};
use crate::error::{Error, Result};
use crate::frontmatter::{set_key, set_key_raw, split, yaml_list};
use crate::note::content_hash;
use crate::rollback::Rollback;
use crate::sources::{Sidecar, sidecar_of};
use crate::time::Instant;
use crate::vault::Vault;

fn stale() -> Error {
    Error::Invalid("The vault changed while the import was being prepared; import again".to_owned())
}

/// The file for any vault path the plan holds, checked as note paths are.
fn file_of(vault: &Vault, path: &str) -> Result<std::path::PathBuf> {
    let ext = path.rsplit_once('.').map_or("", |(_, e)| e);
    vault.file_of(path, &[&format!(".{ext}"), ""])
}

pub(crate) fn write(
    vault: &Vault,
    plan: &Plan,
    now: Instant,
    watch: &Watch,
) -> Result<Vec<String>> {
    let root = vault.root();
    let head = plan.head.as_ref().ok_or_else(stale)?;
    let new = plan
        .notes
        .iter()
        .chain(&plan.boards)
        .filter(|w| w.over.is_none())
        .map(|w| w.path.as_str())
        .chain(plan.copies.iter().map(|c| c.path.as_str()))
        .chain(
            plan.pdfs
                .iter()
                .filter(|p| !p.reuse)
                .map(|p| p.path.as_str()),
        );
    if root.join(&head.folder).exists() == plan.project_page.is_some() {
        return Err(stale());
    }
    for path in new {
        if root.join(path).exists() {
            return Err(stale());
        }
    }
    let mut done = Rollback::default();
    let written = write_all(vault, plan, now, watch, &mut done);
    if written.is_err() {
        done.put_back();
    }
    written
}

/// Writes one of the plan's texts: a new file, or one an import wrote before
/// that is still as it left it.
fn write_text(vault: &Vault, w: &Written, done: &mut Rollback) -> Result<()> {
    let file = file_of(vault, &w.path)?;
    match &w.over {
        None => done.create(&file, w.text.as_bytes())?,
        Some(hash) => {
            let before = untouched(&file, hash)?;
            done.write(&file, w.text.as_bytes(), Some(before))?;
        }
    }
    Ok(())
}

/// What `file` holds, when it is what `hash` says.
fn untouched(file: &std::path::Path, hash: &str) -> Result<Vec<u8>> {
    let before = fs::read(file).map_err(|_| stale())?;
    if content_hash(&String::from_utf8_lossy(&before)) == hash {
        Ok(before)
    } else {
        Err(stale())
    }
}

fn write_all(
    vault: &Vault,
    plan: &Plan,
    now: Instant,
    watch: &Watch,
    done: &mut Rollback,
) -> Result<Vec<String>> {
    let head = plan.head.as_ref().ok_or_else(stale)?;
    let total = plan.notes.len()
        + plan.boards.len()
        + plan.copies.len()
        + plan.pdfs.len()
        + plan.days.len();
    let mut count = 0;
    let mut step = || {
        count += 1;
        watch.step(ImportStage::Writing, count - 1, total)
    };
    let mut paths = Vec::new();
    for w in plan.project_page.iter().chain(&plan.report) {
        write_text(vault, w, done)?;
        paths.push(w.path.clone());
    }
    for w in plan.notes.iter().chain(&plan.boards) {
        step()?;
        write_text(vault, w, done)?;
        paths.push(w.path.clone());
    }
    for w in &plan.tags {
        let file = file_of(vault, &w.path)?;
        if !file.exists() {
            done.create(&file, w.text.as_bytes())?;
            paths.push(w.path.clone());
        }
    }
    for c in &plan.copies {
        step()?;
        done.create(&file_of(vault, &c.path)?, &c.from.read()?)?;
        paths.push(c.path.clone());
    }
    for pdf in plan.pdfs.iter().filter(|p| !p.reuse) {
        step()?;
        done.create(&file_of(vault, &pdf.path)?, &pdf.from.read()?)?;
        let car = sidecar_of(&pdf.path)?;
        done.create(
            &file_of(vault, &car)?,
            Sidecar::new(&pdf.title).to_text().as_bytes(),
        )?;
        paths.extend([pdf.path.clone(), car]);
    }
    for day in &plan.days {
        step()?;
        let path = crate::journal_path::journal_path(None, &day.date)?;
        let file = vault.path_of(&path)?;
        if let Some(hash) = &day.over {
            let before = untouched(&file, hash)?;
            done.write(&file, day.text.as_bytes(), Some(before))?;
        } else if day.exists {
            let before = fs::read(&file)?;
            let current = vault.read(&path)?;
            let text = added(&current.text, &current.meta.tags, day, &head.project, now);
            done.write(&file, text.as_bytes(), Some(before))?;
        } else {
            done.create(&file, day.text.as_bytes())
                .map_err(|err| match err.kind() {
                    std::io::ErrorKind::AlreadyExists => stale(),
                    _ => err.into(),
                })?;
        }
        paths.push(path);
    }
    let ledger = vault.root().join(&head.ledger);
    let text = ledger_text(plan);
    if head.ledger_there {
        let before = fs::read(&ledger).map_err(|_| stale())?;
        done.write(&ledger, text.as_bytes(), Some(before))?;
    } else {
        done.create(&ledger, text.as_bytes())?;
    }
    paths.push(head.ledger.clone());
    watch.step(ImportStage::Saving, total, total)?;
    Ok(paths)
}

/// A day already here, with the imported day's text added under a heading
/// and its tags joined to the day's.
fn added(
    text: &str,
    tags: &[String],
    day: &super::plan::Day,
    project: &str,
    now: Instant,
) -> String {
    let eol = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let parts = split(text);
    let mut prefix = parts.prefix.to_owned();
    let mut all: Vec<String> = tags.to_vec();
    for tag in &day.tags {
        if !all.iter().any(|t| t.to_lowercase() == tag.to_lowercase()) {
            all.push(tag.clone());
        }
    }
    if all.len() > tags.len() {
        prefix = set_key_raw(&prefix, "tags", Some(&yaml_list(&all)), eol);
    }
    prefix = set_key(&prefix, "updated", Some(&now.rfc3339()), eol);
    let mut body = parts.body.to_owned();
    if !body.is_empty() && !body.ends_with('\n') {
        body.push_str(eol);
    }
    if !body.trim().is_empty() {
        body.push_str(eol);
    }
    body.push_str(&format!("## From {project}{eol}{eol}"));
    body.push_str(&day.text.replace("\r\n", "\n").replace('\n', eol));
    format!("{prefix}{body}")
}
