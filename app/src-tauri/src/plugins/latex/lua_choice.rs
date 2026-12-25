//! Whether a document may build with LuaLaTeX here. Its Lua code opens files by
//! itself: TeX's own limits (`openin_any`, `openout_any`) do not reach it, and
//! the switch that would (`--safer`) stops fonts from loading. So a document
//! whose settings file names it, which anyone may have written, is built only
//! once the person chose LuaLaTeX for it on this computer. What was chosen is
//! kept outside the vault, so it never comes along with a document.

use std::path::Path;

use serde::{Deserialize, Serialize};

use super::engines::{Engine, Resolved};
use super::service::BuildError;
use crate::chat::store::disk::write_atomic;

/// The file with the choices, in the app's own folder.
pub const FILE: &str = "latex-lua.json";
/// The oldest choices go when there are more.
const MOST: usize = 500;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Chosen {
    vault: String,
    folder: String,
}

fn read(file: &Path) -> Vec<Chosen> {
    std::fs::read(file)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn this(root: &Path, folder: &str) -> Chosen {
    Chosen {
        vault: root.to_string_lossy().into_owned(),
        folder: folder.to_owned(),
    }
}

/// Notes that the person chose LuaLaTeX for the document in `folder`.
pub fn allow(file: &Path, root: &Path, folder: &str) -> Result<(), String> {
    let (mut all, new) = (read(file), this(root, folder));
    if all.contains(&new) {
        return Ok(());
    }
    all.push(new);
    let extra = all.len().saturating_sub(MOST);
    all.drain(..extra);
    let bytes = serde_json::to_vec(&all).map_err(|e| e.to_string())?;
    write_atomic(file, &bytes).map_err(|e| format!("Your choice could not be kept: {e}"))
}

/// The engine as it was found, unless it is LuaLaTeX and was not chosen here.
pub fn checked(
    engine: Resolved,
    file: &Path,
    root: &Path,
    folder: &str,
) -> Result<Resolved, BuildError> {
    if engine.engine != Engine::LatexmkLua || read(file).contains(&this(root, folder)) {
        return Ok(engine);
    }
    Err(BuildError {
        kind: "no-engine",
        message: "This document asks for LuaLaTeX. A document built with it can read and change files anywhere on this computer, so use it only for a document you trust.".to_owned(),
        next: Some("allow-lua"),
    })
}
