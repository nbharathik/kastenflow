//! A named version: an empty commit that says, in its trailers, what a file is called as it stands.
//! History only grows, so a name is a commit of its own, never an amend.

use super::{Actor, History};
use crate::error::Result;

/// The trailer that holds the label.
pub(super) const VERSION: &str = "Kasten-Version";
/// The trailer that says which file the label is for.
pub(super) const VERSION_OF: &str = "Kasten-Version-Of";
/// The longest label, in characters.
pub const LABEL_MAX: usize = 120;

/// A label as one short line: every run of white space (a line break too) becomes one space, and what
/// is past `LABEL_MAX` characters is cut, so a label can never pass for a trailer or a second line.
pub fn clean_label(label: &str) -> String {
    let one_line = label.split_whitespace().collect::<Vec<_>>().join(" ");
    let cut: String = one_line.chars().take(LABEL_MAX).collect();
    cut.trim_end().to_owned()
}

impl History {
    /// Records that `actor` named `path` as it stands `label`: a commit that changes no file.
    pub(crate) fn version_marker(
        &self,
        label: &str,
        actor: &Actor,
        path: &str,
    ) -> Result<Option<String>> {
        self.commit_marker(
            &format!("version: {label}"),
            actor,
            "name_version",
            &[(VERSION, label.to_owned()), (VERSION_OF, path.to_owned())],
        )
    }
}
