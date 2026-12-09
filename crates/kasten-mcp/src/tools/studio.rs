//! The `studio` tool: one tool with a `kind`, to keep the tool list short. A Studio is a project of
//! kind `studio` whose page an agent writes whole (`app/` files and a manifest) and the app runs in
//! a sandbox. Reads change nothing. Every change is an agent op, so the project page's lock keeps an
//! agent out, Review holds the change for the person, a file changed since it was read is never
//! written over, nothing is deleted, and Undo takes a session's work back. The tool works whether or
//! not the app is open; running the page needs the app and a person's "Allow to run".

use kasten_core::agent::{AgentOp, Session};
use kasten_core::studio::{self, StudioManifest};
use kasten_core::{Error, Kasten, NoteFile, Result};
use serde_json::{Value, json};

use super::lookup::Writes;
use super::smart_errors::recent_by_id;
use super::studio_help::HELP;
use super::studio_lint::lint;
use super::write::agent_in;
use crate::params_studio::{StudioArgs, StudioFileArg, StudioKind};

/// The most files one `write` makes.
const MOST_FILES: usize = 40;

fn invalid(message: impl Into<String>) -> Error {
    Error::Invalid(message.into())
}

fn text_of(value: &Option<String>) -> Option<&str> {
    value.as_deref().map(str::trim).filter(|v| !v.is_empty())
}

/// The Studio `reference` names (its folder, title or project page path): its folder and its page;
/// why not when it is not one.
fn studio_of(k: &Kasten, reference: Option<&str>) -> Result<(String, NoteFile)> {
    let reference = reference
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .ok_or_else(|| {
            invalid("project is needed: the Studio's folder, title or project page path")
        })?;
    let folder = if let Some(folder) = studio::folder_of_page(reference) {
        folder.to_owned()
    } else if k.is_studio(reference) {
        reference.to_owned()
    } else {
        let path = k.resolve(reference)?;
        studio::folder_of_page(&path)
            .map(str::to_owned)
            .ok_or_else(|| invalid(format!("“{reference}” is not a project page")))?
    };
    let page = k.require_studio(&folder)?;
    Ok((folder, page))
}

/// A file name as the Studio's folders keep it.
fn rel_of(file: &str) -> String {
    file.trim().trim_start_matches("./").to_owned()
}

pub(crate) fn studio(k: &Kasten, s: &Session, writes: Writes, a: StudioArgs) -> Result<Value> {
    match a.kind {
        StudioKind::Help => Ok(json!({ "help": HELP })),
        StudioKind::Create => {
            let title = text_of(&a.title)
                .ok_or_else(|| invalid("create needs a title"))?
                .to_owned();
            let op = AgentOp::StudioCreate {
                title,
                starter: text_of(&a.starter).map(str::to_owned),
                reason: a.reason,
            };
            agent_in(k, s, writes, |_| Ok(op))
        }
        StudioKind::Files => files(k, &a),
        StudioKind::Read => read(k, &a),
        StudioKind::Write => write(k, s, writes, a),
        StudioKind::Manifest => manifest(k, &a),
        StudioKind::Lint => {
            let (folder, page) = studio_of(k, a.project.as_deref())?;
            let findings = lint(k, &folder)?;
            let errors = findings.iter().filter(|f| f["severity"] == "error").count();
            Ok(json!({
                "project": page.meta.path,
                "ok": errors == 0,
                "errors": errors,
                "findings": findings,
            }))
        }
    }
}

fn files(k: &Kasten, a: &StudioArgs) -> Result<Value> {
    let (folder, page) = studio_of(k, a.project.as_deref())?;
    let listing = k.studio_listing(&folder)?;
    let files: Vec<Value> = listing
        .files
        .iter()
        .map(|f| {
            let mut entry = json!({ "path": f.path, "size": f.size });
            if let Ok(bytes) = k.studio_file(&folder, &f.path) {
                entry["hash"] = json!(bytes.hash);
            }
            entry
        })
        .collect();
    let errors = recent_by_id(k, &studio::owner_id(&folder));
    let mut out = json!({
        "project": page.meta.path,
        "folder": folder,
        "title": page.meta.title,
        "locked": page.meta.locked,
        "totalBytes": listing.total_bytes,
        "files": files,
        "manifest": listing.manifest,
        "problems": listing.problems,
        "errors": errors,
    });
    if errors.is_empty() {
        out["errorsNote"] = json!(
            "No errors reported. The app records them while the Studio is open and allowed to run; ask the user to open it, then read this again"
        );
    }
    Ok(out)
}

fn read(k: &Kasten, a: &StudioArgs) -> Result<Value> {
    let (folder, page) = studio_of(k, a.project.as_deref())?;
    let rel = rel_of(text_of(&a.path).ok_or_else(|| invalid("read needs a path"))?);
    let file = k.studio_file(&folder, &rel).map_err(|err| match err {
        Error::NotFound(_) => invalid(format!(
            "There is no file {rel} in the Studio “{}”. files lists them",
            page.meta.title
        )),
        other => other,
    })?;
    let mut out = json!({
        "project": page.meta.path,
        "path": rel,
        "hash": file.hash,
        "locked": page.meta.locked,
    });
    match file.text() {
        Some(text) => out["text"] = json!(text),
        None => out["note"] = json!("This file is not text (a picture): a person adds those"),
    }
    Ok(out)
}

fn write(k: &Kasten, s: &Session, writes: Writes, a: StudioArgs) -> Result<Value> {
    let (_, page) = studio_of(k, a.project.as_deref())?;
    let mut list: Vec<StudioFileArg> = a.files.clone().unwrap_or_default();
    if let (Some(path), Some(content)) = (text_of(&a.path), a.content.clone()) {
        list.insert(
            0,
            StudioFileArg {
                path: path.to_owned(),
                content,
                base_hash: a.base_hash.clone(),
            },
        );
    }
    if list.is_empty() {
        return Err(invalid(
            "write needs path and content, or files (each with path, content and base_hash for a file that is there)",
        ));
    }
    if list.len() > MOST_FILES {
        return Err(invalid(format!(
            "write takes at most {MOST_FILES} files at once"
        )));
    }
    let op_for = |file: StudioFileArg| AgentOp::StudioWrite {
        page: page.meta.path.clone(),
        path: rel_of(&file.path),
        content: file.content,
        base: file
            .base_hash
            .map(|h| h.trim().to_owned())
            .unwrap_or_default(),
        reason: a.reason.clone(),
    };
    // One file: its own answer, so a caller sees exactly what one write said.
    if list.len() == 1 {
        let file = list.remove(0);
        let rel = rel_of(&file.path);
        let op = op_for(file);
        let mut out = agent_in(k, s, writes, |_| Ok(op))?;
        out["file"] = json!(rel);
        return Ok(out);
    }
    // Several: each is its own change, made in order; the first that is refused stops the rest.
    let mut results = Vec::new();
    let mut stopped = false;
    for file in list {
        let rel = rel_of(&file.path);
        let op = op_for(file);
        match agent_in(k, s, writes, |_| Ok(op)) {
            Ok(mut out) => {
                out["file"] = json!(rel);
                results.push(out);
            }
            Err(err) => {
                results.push(json!({ "file": rel, "error": err.to_string() }));
                stopped = true;
                break;
            }
        }
    }
    Ok(json!({ "results": results, "stopped": stopped }))
}

fn manifest(k: &Kasten, a: &StudioArgs) -> Result<Value> {
    let text = match text_of(&a.content) {
        Some(text) => text.to_owned(),
        None => {
            let (folder, _) = studio_of(k, a.project.as_deref())?;
            let file = k.studio_file(&folder, studio::MANIFEST_FILE)?;
            file.text()
                .map(str::to_owned)
                .ok_or_else(|| invalid("manifest.json is not text"))?
        }
    };
    let (problems, parsed) = match StudioManifest::parse(&text) {
        Ok(manifest) => (manifest.validate(), Some(manifest)),
        Err(err) => (vec![err.to_string()], None),
    };
    Ok(json!({ "ok": problems.is_empty(), "problems": problems, "manifest": parsed }))
}
