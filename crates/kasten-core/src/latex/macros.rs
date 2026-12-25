//! The person's own maths commands (`\newcommand` lines), once for the whole
//! vault: one plain file that pages and slides give to the formula drawer, and
//! that a LaTeX build finds beside the document. What a line means is decided
//! where formulas are drawn; here it is only text.

use serde::Serialize;

/// Where the commands are kept.
pub const MACROS_FILE: &str = "templates/macros.tex";
/// The name a LaTeX document takes them by, beside its root file.
pub const MACROS_NAME: &str = "kasten-macros.tex";
/// More than a person writes by hand, and little enough to read for every formula.
pub const MAX_MACROS_BYTES: usize = 65_536;

/// The commands as they are on disk; both are empty while there is no file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MathMacros {
    pub text: String,
    /// What a save is written against.
    pub hash: String,
}

/// What a save did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum MathMacrosSaved {
    Saved {
        file: MathMacros,
    },
    /// The file changed since it was read, so nothing was written; `file` is what it says now.
    Changed {
        file: MathMacros,
    },
}
