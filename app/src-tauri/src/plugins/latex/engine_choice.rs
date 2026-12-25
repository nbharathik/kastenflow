//! Whether a document may build here with an engine that does not keep it in
//! its folder. LuaLaTeX's Lua code opens files by itself, past TeX's own limits
//! (`openin_any`, `openout_any`), and the switch that would stop it (`--safer`)
//! stops fonts from loading. Tectonic opens whatever path a document names, for
//! reading and for writing. Anyone may have written a document that came with a
//! vault, a sync or an import, and so may an agent: with these two it is built
//! only once the person said so for it on this computer. One the person makes
//! in the app is theirs. What was allowed is kept outside the vault, so it
//! never comes along with a document.

use std::path::Path;

use serde::{Deserialize, Serialize};

use super::engines::{Engine, Resolved};
use super::service::BuildError;
use crate::chat::store::disk::write_atomic;

/// The file with what was allowed, in the app's own folder.
pub const FILE: &str = "latex-allowed.json";
/// The oldest choices go when there are more.
const MOST: usize = 500;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Chosen {
    vault: String,
    folder: String,
    engine: String,
}

fn read(file: &Path) -> Vec<Chosen> {
    std::fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn this(root: &Path, folder: &str, engine: Engine) -> Chosen {
    Chosen {
        vault: root.to_string_lossy().into_owned(),
        folder: folder.to_owned(),
        engine: engine.id().to_owned(),
    }
}

/// Notes that the person lets the document in `folder` build with `engine`.
pub fn allow(file: &Path, root: &Path, folder: &str, engine: Engine) -> Result<(), String> {
    let (mut all, new) = (read(file), this(root, folder, engine));
    if all.contains(&new) {
        return Ok(());
    }
    all.push(new);
    let extra = all.len().saturating_sub(MOST);
    all.drain(..extra);
    let bytes = serde_json::to_vec(&all).map_err(|e| e.to_string())?;
    write_atomic(file, &bytes).map_err(|e| format!("Your choice could not be kept: {e}"))
}

/// The engine as it was found, unless it reaches outside the document's folder
/// and was not allowed here. `other` says whether pdfLaTeX could build it too.
pub fn checked(
    engine: Resolved,
    file: &Path,
    root: &Path,
    folder: &str,
    other: bool,
) -> Result<Resolved, BuildError> {
    let (name, next) = match engine.engine {
        Engine::LatexmkLua => ("LuaLaTeX", "allow-lua"),
        Engine::Tectonic if other => ("Tectonic", "allow-tectonic"),
        Engine::Tectonic => ("Tectonic", "allow-tectonic-only"),
        _ => return Ok(engine),
    };
    if read(file).contains(&this(root, folder, engine.engine)) {
        return Ok(engine);
    }
    Err(BuildError {
        kind: "no-engine",
        message: format!(
            "This document builds with {name}. A document built with it can read and change files anywhere on this computer, so allow it only for a document you trust."
        ),
        next: Some(next),
    })
}
