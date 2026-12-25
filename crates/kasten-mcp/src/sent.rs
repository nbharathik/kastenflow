//! The programs of animations that agents of this computer wrote. A program
//! nobody here has seen must not run by itself, and a file in a vault cannot
//! say who wrote it: it may have come with a synced or an imported folder. So
//! the list is kept beside the app's settings, outside every vault, as the
//! record of the MCP tokens is, readable by its owner alone.
//!
//! It lets the app draw what an agent wrote while the app was closed, and look
//! at it again for an agent. It never lets a program start on a page by
//! itself: that waits for a person's click on Play.

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock};

use kasten_core::{Kasten, animation};
use serde::{Deserialize, Serialize};

use crate::token::{private_file, write_private_bytes};

const FILE: &str = "agent-animations.json";
/// The most programs remembered for a vault; the oldest go first.
const MOST: usize = 500;
/// How often a program that is still not drawn is handed out: one that does
/// not run is not started again for ever.
const MOST_TRIES: u8 = 3;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Sent {
    path: String,
    /// `animation::code_hash` of the program.
    code: String,
    /// The app has not drawn it yet.
    #[serde(default)]
    draw: bool,
    #[serde(default)]
    tries: u8,
}

type All = BTreeMap<String, Vec<Sent>>;

static FOLDER: OnceLock<PathBuf> = OnceLock::new();
static ONE: Mutex<()> = Mutex::new(());

/// Keeps the list in `folder` instead of the app's settings: for tests.
#[doc(hidden)]
pub fn keep_in(folder: PathBuf) {
    let _ = FOLDER.set(folder);
}

fn record() -> Option<PathBuf> {
    let folder = FOLDER
        .get()
        .cloned()
        .or_else(kasten_core::app_settings_dir)?;
    let folder = kasten_core::local_paths::resolve_root(&folder).ok()?;
    Some(folder.join(FILE))
}

fn alone() -> MutexGuard<'static, ()> {
    ONE.lock().unwrap_or_else(|p| p.into_inner())
}

fn vault_of(root: &Path) -> String {
    let root = root.canonicalize().unwrap_or_else(|_| root.to_owned());
    root.to_string_lossy().into_owned()
}

/// A list that is missing, unreadable or open to others is an empty one.
fn load(record: &Path) -> All {
    if !private_file(record) {
        return All::new();
    }
    std::fs::read(record)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}

fn save(record: &Path, all: &All) -> io::Result<()> {
    if let Some(folder) = record.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let text = serde_json::to_vec_pretty(all).map_err(io::Error::other)?;
    write_private_bytes(record, &text)
}

/// Notes a program an agent wrote at `path`; with `draw`, the app draws it
/// when it opens next. Not being able to note it costs a click on Play, not
/// the change.
pub fn note(kasten: &Kasten, path: &str, code_hash: &str, draw: bool) {
    let _alone = alone();
    let Some(record) = record() else { return };
    let mut all = load(&record);
    all.retain(|folder, _| Path::new(folder).is_dir());
    let mine = all.entry(vault_of(kasten.root())).or_default();
    mine.retain(|sent| sent.path != path || sent.code != code_hash);
    mine.push(Sent {
        path: path.to_owned(),
        code: code_hash.to_owned(),
        draw,
        tries: 0,
    });
    let over = mine.len().saturating_sub(MOST);
    mine.drain(..over);
    // Said above: the change stands without it.
    let _ = save(&record, &all);
}

/// Whether an agent of this computer wrote this program in this vault.
pub fn wrote_here(root: &Path, code_hash: &str) -> bool {
    let _alone = alone();
    let all = record().map(|record| load(&record)).unwrap_or_default();
    let mine = all.get(&vault_of(root)).into_iter().flatten();
    mine.into_iter().any(|sent| sent.code == code_hash)
}

/// The animations agents wrote here that wait to be drawn: those whose file
/// still holds exactly that program and is not drawn. One that was drawn, or
/// that holds another program now, is not waited for any more; one that is not
/// in the vault yet waits for the person to accept it.
pub fn to_draw(kasten: &Kasten) -> Vec<String> {
    let _alone = alone();
    let Some(record) = record() else {
        return Vec::new();
    };
    let mut all = load(&record);
    let Some(mine) = all.get_mut(&vault_of(kasten.root())) else {
        return Vec::new();
    };
    let before = mine.clone();
    let mut out = Vec::new();
    for sent in mine.iter_mut().filter(|sent| sent.draw) {
        let Ok(doc) = kasten.animation(&sent.path) else {
            continue;
        };
        let drawn = animation::read(&doc.text).is_ok_and(|file| file.is_drawn());
        if drawn || doc.code_hash != sent.code || sent.tries >= MOST_TRIES {
            sent.draw = false;
            continue;
        }
        sent.tries += 1;
        out.push(sent.path.clone());
    }
    if *mine != before && save(&record, &all).is_err() {
        // Without a count of the tries a program that never ends could be started each time.
        return Vec::new();
    }
    out
}
