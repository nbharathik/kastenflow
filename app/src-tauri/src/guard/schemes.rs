//! Whom the app's own schemes answer. Any web view can send them a request, a
//! page of the open web in the browser tab too, so each scheme asks here who
//! did before it looks anything up.

use super::{MAIN, PRESENTER};
use crate::{diagrams, smart, vault_files};

/// Whether `scheme` answers the web view named `label`: the vault's files go
/// to the windows that show them, the diagram editor to the window whose
/// frames hold it, and the closed frames to the main window and, for the
/// animations of a deck alone (`smart::protocol::handler`), the presenter's.
pub fn serves(label: &str, scheme: &str) -> bool {
    match scheme {
        vault_files::SCHEME => {
            matches!(label, MAIN | PRESENTER) || crate::page_window::is_page_window(label)
        }
        smart::protocol::SCHEME => matches!(label, MAIN | PRESENTER),
        diagrams::protocol::SCHEME => label == MAIN,
        _ => false,
    }
}
