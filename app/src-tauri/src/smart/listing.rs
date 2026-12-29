//! The smart pages of the vault, for "Show an existing smart page" in a
//! page's menu. The list of notes does not say which are smart, so this looks:
//! only a page with a code folder beside it is read, as the rest cannot be one.

use kasten_core::Kasten;
use serde::Serialize;
use tauri::State;

use super::page;
use crate::commands::notes::OpenVault;

/// The most pages listed: a menu is searched, not scrolled.
const MOST: usize = 200;

/// A smart page there is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmartPageInfo {
    pub path: String,
    pub title: String,
}

/// The path of every page with a code folder beside it.
pub fn every(kasten: &Kasten) -> Vec<String> {
    let root = kasten.root();
    let notes = kasten.list().unwrap_or_default();
    notes
        .into_iter()
        .map(|note| note.path)
        .filter(|path| {
            kasten_core::smart::sidecar_dir(path).is_some_and(|dir| root.join(dir).is_dir())
        })
        .collect()
}

/// The smart pages, the last changed first.
pub fn pages(kasten: &Kasten) -> Result<Vec<SmartPageInfo>, String> {
    let mut notes = kasten.list().map_err(|e| e.to_string())?;
    notes.sort_by_key(|note| std::cmp::Reverse(note.modified));
    let root = kasten.root();
    Ok(notes
        .into_iter()
        .filter(|note| {
            kasten_core::smart::sidecar_dir(&note.path).is_some_and(|dir| root.join(dir).is_dir())
        })
        .filter(|note| {
            kasten
                .read(&note.path)
                .is_ok_and(|file| page::is_smart(&file.text))
        })
        .take(MOST)
        .map(|note| SmartPageInfo {
            path: note.path,
            title: note.title,
        })
        .collect())
}

/// The smart pages of the open vault, the last changed first.
#[tauri::command(async)]
pub fn smart_pages(state: State<'_, OpenVault>) -> Result<Vec<SmartPageInfo>, String> {
    pages(&*state.require()?)
}

#[cfg(test)]
mod tests {
    use kasten_core::Instant;

    use super::pages;
    use crate::chat::tests::vault;
    use crate::smart::author::make;

    #[test]
    fn lists_the_smart_pages_and_no_other() {
        let v = vault();
        let before = pages(&v.kasten).unwrap();
        let made = make(&v.kasten, "tracker", None, None, Instant::now()).unwrap();
        let now = pages(&v.kasten).unwrap();
        assert_eq!(now.len(), before.len() + 1);
        assert!(
            now.iter()
                .any(|p| p.path == made.page && p.title == made.title)
        );
    }
}
