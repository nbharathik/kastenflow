//! Whom the app's own schemes answer. Any web view can send them a request, a
//! page of the open web in the browser tab too, so each scheme asks here who
//! did before it looks anything up.

use super::{MAIN, PRESENTER};
use crate::{diagrams, smart, vault_files};

/// Whether `scheme` answers the web view named `label`: the vault's files go
/// to the windows that show them, a smart page's folder and the diagram
/// editor to the window whose frames hold them.
pub fn serves(label: &str, scheme: &str) -> bool {
    match scheme {
        vault_files::SCHEME => {
            matches!(label, MAIN | PRESENTER) || crate::page_window::is_page_window(label)
        }
        smart::protocol::SCHEME | diagrams::protocol::SCHEME => label == MAIN,
        _ => false,
    }
}
