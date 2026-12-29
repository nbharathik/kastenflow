//! Where the browser tab keeps its cookies, history and cache: a place of its
//! own, so that clearing it never touches what KastenFlow keeps for itself. On
//! Windows and Linux that is a folder. On macOS a web view keeps its data in a
//! named store instead, from macOS 14 on. Before that there is only the store
//! the app's own window uses, with its settings in it, so there the browser's
//! data is not cleared: it would take those settings along.

use std::path::PathBuf;

use tauri::webview::WebviewBuilder;
use tauri::{AppHandle, Manager, Wry};

/// The name of the tab's store on macOS: any 16 bytes, but always these, or the
/// person would be signed out of every site.
const STORE: [u8; 16] = [
    0x32, 0x9a, 0x4f, 0x15, 0xac, 0x85, 0x47, 0x11, 0xad, 0x56, 0xf6, 0x0a, 0xf7, 0x11, 0x7d, 0x90,
];

/// The first macOS with named stores.
const NAMED_STORES: u32 = 14;

/// The folder the tab's data is in, where a folder is what holds it.
pub fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|dir| dir.join("browser"))
        .map_err(|e| format!("There is no place to keep the browser's data: {e}"))
}

/// Gives a tab's web view the tab's own place, whichever kind this system has.
pub fn keep_apart(builder: WebviewBuilder<Wry>, folder: PathBuf) -> WebviewBuilder<Wry> {
    builder.data_directory(folder).data_store_identifier(STORE)
}

/// Whether the tab's data can be cleared without the app's own.
pub fn is_apart() -> bool {
    !cfg!(target_os = "macos")
        || std::fs::read_to_string("/System/Library/CoreServices/SystemVersion.plist")
            .is_ok_and(|note| macos_version(&note).is_some_and(|v| v >= NAMED_STORES))
}

/// The first number of the version in macOS's own note about itself.
fn macos_version(note: &str) -> Option<u32> {
    let (_, after) = note.split_once("<key>ProductVersion</key>")?;
    let (_, value) = after.split_once("<string>")?;
    value.split(['.', '<']).next()?.trim().parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_version_is_read_from_macos_s_own_note() {
        let note = |version: &str| {
            format!(
                "<plist version=\"1.0\"><dict>\n\t<key>ProductName</key>\n\t<string>macOS</string>\n\t\
                 <key>ProductVersion</key>\n\t<string>{version}</string>\n</dict></plist>"
            )
        };
        assert_eq!(macos_version(&note("12.7.6")), Some(12));
        assert_eq!(macos_version(&note("26")), Some(26));
        assert_eq!(macos_version(&note("")), None);
        assert_eq!(macos_version("<plist/>"), None);
    }
}
